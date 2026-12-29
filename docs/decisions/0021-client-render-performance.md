# 0021 — Client render performance: identity caches, active tabs, lazy shells

- Date: 2026-12-28
- Status: accepted

## Context

Paxtr is phone-first and stays mounted, so the main interaction cost is not a
page load but work repeated on every render and store commit:

- `Library` called `statsFor` several times per item (sort, split, row render),
  `History` rebuilt every label from episode data, and `buildWatchStats` /
  `buildUpcoming` / `buildHistory` did repeated date parsing and `Intl`
  formatting. Date labels also formatted against a changing "today" per call.
- All five mounted tabs subscribed to the store, so any watch toggle or
  background metadata refresh recomputed every mounted view, including inert
  ones. `saveTitle` always replaced `Item`/`EpData` identities and emitted even
  when a refresh returned identical data, throwing away all caches.
- Heavy drawer-page work (`byId(items)`, custom-link state/template expansion,
  watch-stats aggregation) ran as soon as the closed drawer component rendered,
  before the user opened it.
- Splitting tabs/Detail into lazy chunks initially froze first open for ~300 ms.
  React 19's `Suspense` fallback retry throttle delays the next render attempt
  by ~300 ms after a fallback commits, even when the module resolved
  immediately.

## Decision

1. **Pure helpers cache by immutable identity and thread one `today`.**
   - `statsFor(item, data, today)` caches one result per `Item` identity keyed
     by `EpData` identity + day; `flatEps` caches the flattened episode list per
     `EpData` identity; `buildHistory` caches formatted episode labels per
     `EpData` identity.
   - `localDay` avoids per-event `Date`/padding allocation where possible, and
     `localDayInWindow` reuses the previous day bounds for time-sorted history.
   - Shared `dayEpoch` / `parseLocalDate` live in `src/lib/episodes.ts` and are
     reused by `history-stats.ts`, `upcoming.ts` and `History.tsx`. `relDay`
     uses static `Intl.DateTimeFormat` instances, UTC day arithmetic and a
     per-day label cache.
   - `buildWatchStats` aggregates lifetime, range, media-kind and title data in
     one pass; `History`/`Library`/`Detail` compute one `today = todayStr()` per
     render and pass it to rows (memoized `EpRow`/`Card`).
2. **Only live tabs subscribe; Detail pauses tab notifications.**
   - `useStoreWhen(active)` subscribes to the store only for the visible tab and
     its immediate swipe neighbors. Hidden tabs keep their last snapshot and
     read the latest one from `getSnapshot()` the moment they become active.
   - While `Detail` is open, `App` pauses tab notifications through
     `setTabSubscriptionsPaused(true)` and flushes pending listeners on close.
     Toggling episodes in `Detail` therefore updates `Detail` and `App`
     without recomputing inert tabs; closing `Detail` catches them up once.
   - Maintenance helpers: `saveTitle` compares episode lists and metadata by
     value. An unchanged refresh keeps the existing `Item`/`EpData` identities,
     bumps only `refreshedAt` in place (persisted to IndexedDB) and does not
     emit. The newly-aired status check still runs before the no-op return.
3. **Lazy modules without `Suspense`.**
   - `App.tsx` uses `lazyWithPreload`: a small `useSyncExternalStore` wrapper
     that renders the cached component synchronously once its chunk resolves,
     with no `Suspense` boundary. It preloads on mount/nav/Detail open and warms
     all five lazy chunks during idle after the library paints; tabs still
     pre-mount their swipe neighbors 150 ms after settling.
   - Drawer shells stay mounted while closed so the first open keeps Base UI's
     normal 450 ms roll-up entrance animation (mounting the drawer only on open
     starts it already open and skips the transition). `PagedDrawer` mounts
     only the active page synchronously and warms the rest after the entrance
     transition. Expensive work that is only needed while a drawer is open
     lives inside the drawer: `WatchStatsPanel` renders under `DrawerContent`,
     and `LinksPanel` (custom-link state/context/templates) and
     `SimilarPage`'s `byId(items)` compute inside their lazily mounted pages.
4. **Regression coverage.** Pure functions and store behavior have colocated
   `node:test` files (`episodes`, `history`, `history-stats`, `store-status`,
   `upcoming`, ...), runnable through the already-installed jiti loader.

## Consequences

Synthetic scaling benchmark (600 items, 480 TV shows, 28,331 episodes, 18,089
watched events, Node 26):

| Workload | Before mean | After mean | Speedup |
| --- | ---: | ---: | ---: |
| `statsFor` all watching (warm) | 0.48 ms | 0.04 ms | ~12× |
| Library derive pipeline | 1.71 ms | 0.79 ms | ~2.2× |
| `buildHistory` | 21.76 ms | 11.96 ms | ~1.8× |
| `buildWatchStats` 30d | 10.30 ms | 7.04 ms | ~1.5× |
| `buildWatchStats` 7d | 8.88 ms | 6.32 ms | ~1.4× |
| `buildWatchStats` all | 19.59 ms | 6.50 ms | ~3.0× |
| `buildWatchStats` all TV | 16.70 ms | 5.83 ms | ~2.9× |
| `buildUpcoming` | 2.09 ms | 0.65 ms | ~3.2× |

Run-to-run variance is roughly ±10–15%. `statsFor` cold cloned-item scans are
at parity across runs (0.68 → 0.66 ms for 374 items; ~0.7–0.9 ms) because they
fill the cache; real renders reuse item identities so the warm cache dominates.
`seasonStatsFor` is effectively unchanged.

Edge CDP mobile emulation (390×844, seeded 18 items, blocked network, warmed
tabs), baseline vs final:

- Toggle episode in Detail: 78.7 → 60.4 ms click-to-rAF, mutation 11.7 → 3.2 ms.
- First open of a warmed tab/Detail after removing the Suspense throttle:
  History content 11.9 ms, Settings content 12.9 ms, first Detail insert 20.4 ms,
  second Detail insert 7.7 ms (before the custom loader, first opens waited
  ~305–315 ms).
- Cold start DCL/load ~25–26/53–55 ms (baseline 32/63 ms) with no first-paint
  regression; idle warming adds ~39 KB transfer / 64 KB decoded JS so all five
  lazy chunks are cached for instant first use and offline availability.
- Remaining Detail/Stats open time is dominated by browser layout/paint and
  Base UI's Drawer portal/focus work: CPU profiling shows ~13 ms in Detail's
  app chunk and ~30 ms in Base UI's shared drawer chunk plus ~60 ms
  program/layout during stats open. Further gains there would mean replacing
  Base UI's drawer behavior, not tuning app code.
- Per-row `Intl.DateTimeFormat`/`Date` formatting in History measured ~0.1 ms
  for 60 rows in Node; it was left uncached rather than adding another map.
  Only caches with a benchmarked win were added.
- Tab subscription verification (Edge CDP, mobile emulation): while Detail is
  open, Library and the Airing neighbor stay stale; closing Detail flushes both
  in one commit. A hidden mounted History tab stays stale until it becomes
  active, then catches up in the same render. A native touch swipe
  Library → Airing lands with fresh Airing content; watch stats filter/range
  transitions and reset on reopen still pass.

Tradeoffs to preserve:

- Identity caches require replacing `Item`/`EpData` objects on watched or
  episode changes; only `refreshedAt` is mutated in place (ignored by caches).
- Inactive tabs may hold an older snapshot while hidden, but render the latest
  snapshot in the same pass they become active because activation changes
  `active` and `useSyncExternalStore` reads `getSnapshot()`.
- Lazy warming costs idle network/memory and adds chunk overhead; keep chunks
  warmed during idle so first navigation and offline use stay instant.
- Do not switch back to `React.lazy`/`Suspense` or `next/dynamic` without first
  verifying the first-open retry throttle does not return.
