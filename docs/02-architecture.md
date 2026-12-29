# 02 — Architecture and data flow

## Layering

```text
  UI (src/components/*, all client components)
        │  reads via hooks, calls exported functions
        ▼
  External-store modules (src/lib/*)
  store.ts     auth.ts     sync.ts     toast.ts     notify.ts     folders.ts     links.ts     library-prefs.ts
        │  useSyncExternalStore + module-level state + listener sets
        ▼
  Persistence / IO
  idb.ts (IndexedDB)   localStorage cursors   supabase/client.ts   fetch(/api/…)
        │
        ▼
  Server (src/app/... routes, src/proxy.ts, supabase/schema.sql)
```

Rule of thumb: **components never touch IndexedDB, Supabase or `fetch` directly.** They call functions from `src/lib/` and subscribe with a `useX()` hook. `Search.tsx` is a small exception — it owns its own transient query cache and fetches `/api/tmdb/search`; `Browse.tsx` likewise caches its five paginated category feeds from `/api/tmdb/browse` as page slots (5-page cap for the defaults, one in-flight request per category:page; only the active category's committed pages are revealed and further pages are fetched for that category alone; filtered Discover has a separate, uncapped slot per filter set). Both still write through `addItem()` / `createPreview()` (via `onOpen` for Browse).

## The in-memory store (`src/lib/store.ts`)

- Module-level `Map<string, Item>` for items, a plain object for `eps` (`Record<string, EpData>`), and an immutable `snap` rebuilt by `emit()`.
- `useStore()` is a thin `useSyncExternalStore` wrapper; server snapshot is the same object. Tab pages use `useStoreWhen(active)` instead (see below).
- `getSnapshot()` exists for imperative, non-React readers (`refresh.ts`, `notify.ts`, `App.tsx`).
- Two listener sets: `listeners` (re-render on any state change) and `changeListeners` (**local user edits only**, used to schedule cloud sync). Remote applies deliberately do not fire `changeListeners`.
- Tab views subscribe through `useStoreWhen(active)`: only the visible tab and its immediate swipe neighbors stay live; hidden tabs keep their last snapshot and catch up from `getSnapshot()` when activated. While `Detail` is open, `App` pauses tab notifications via `setTabSubscriptionsPaused(true)` and flushes pending callbacks on close, so edits in Detail never recompute inert tabs.
- `emit()` filters out `deleted` and `preview` items, so the UI only ever sees visible library items. `allItemsRaw()` is the unfiltered version used by sync.

Every mutator funnels through `commit(item, touch = true)`, which:
1. bumps `updatedAt` to `max(Date.now(), old.updatedAt + 1)` so a re-add is never rejected by Supabase's last-write-wins trigger;
2. promotes a `preview` item into a persisted one on its first real change;
3. persists to IndexedDB, emits a render, and (only for local changes) notifies sync.

## Write path (a tap on "watch episode")

```text
Detail/Library.tsx → toggleEpisode() / quickWatch()
  → setWatched() → withAutoStatus() → commit()
  → idbPut("items", …)        (fire-and-forget, tracked in idb.pendingWrites)
  → emit()                    (UI re-render)
  → changeListeners           → sync.ts debounces 2.5 s → syncNow()
```

Status can change automatically: watching a first episode moves `planned → watching`; finishing the last aired episode of a movie or a non-ongoing show moves to `completed`. `saveTitle()` can move a `completed` show back to `watching` when TMDB reports new episodes for a returning series. When a background refresh returns identical episode lists and metadata, `saveTitle()` keeps the existing `Item`/`EpData` identities, bumps only `refreshedAt` in place, writes it to IndexedDB and skips `emit()`, keeping stats/history caches and subscribed tabs warm.

## Sync engine (`src/lib/sync.ts`)

`syncNow()` is serialized: if a sync is already running it sets `again = true` and returns the in-flight promise; the loop runs once more after it finishes. `startAutoSync()` is idempotent and registers triggers once.

Each `runOnce()`:

1. **Preconditions** — configured? online? signed in? Otherwise sets status `unconfigured` / `offline` / `signed-out`.
2. **Claim the cache** — `claimLocalData(userId)` compares `tracker:owner` with the current user id. First sign-in adopts the local library, folders, links, and preferences; a different account calls `resetLocalData()` (bumps `epoch`, flushes in-flight IndexedDB writes, clears stores, resets memory and preference stores) before pulling its own data. This is what prevents one user's data from being uploaded to another account.
3. **Pull items first** — pages through `tracked_items` with `.gt("server_ts", pageCursor)`, ordered ascending, 500 rows at a time, starting at `since − 5_000_000` µs (a small overlap for clock/commit races). Each row is decoded by `decodeCloudItem()` (`src/lib/sync-codec.ts`), which accepts the compact v2 payload and legacy full-`Item` rows, and collected into a `Map<itemId, Item>`. On the first sync after upgrading to the v2 codec, `tracker:sync-codec` clears the `since` cursor once so skipped compact rows cannot be missed.
4. **Re-check the account** after the request; if it changed mid-flight, abort without applying.
5. **Apply remote items** — `applyRemote()` keeps rows whose `updatedAt` is newer than the local copy, writes them to IndexedDB **before** advancing the `since` cursor, then updates memory and emits. A failed write therefore retries instead of silently dropping rows.
6. **Push items** — upload only local items with `updatedAt > pushed` **and** newer than the cloud copy just read, in batches of 500, using `upsert(..., { onConflict: "user_id,item_id" })`. `data` is encoded by `encodeItemForCloud()` (compact v2) rather than sending the full `Item`. The `pushed` cursor is set to `pushStarted - 1` so edits made during the upload are picked up next time.
7. **Sync `user_settings`** — pulls `public.user_settings` rows (`folders`, `custom_links`, `settings`) via `tracker:settings-since:<uid>`, re-verifies the signed-in account, applies valid newer rows locally without firing local-change listeners (via `src/lib/settings-sync.ts` and `src/lib/prefs-sync.ts`), records `tracker:settings-pushed:<uid>`, and upserts only domains whose local edit timestamp is newer than cloud.
8. **Finish** — set `tracker:synced-at:<uid>` and status `idle` with a timestamp. Any error becomes `error` (or `offline`).

Why pull before push: pushing first could overwrite a newer cloud copy with stale local data. The database reinforces this with its own last-write-wins trigger on both `tracked_items` and `user_settings`.

## Auth (`src/lib/auth.ts`, `src/lib/supabase/*`)

- Two modes from `NEXT_PUBLIC_AUTH_MODE`. Username mode derives a private, non-deliverable email (`<username>@users.example.com`) and stores the username in `user_metadata`; email mode uses real addresses and Supabase emails.
- `getBrowserClient()` is created lazily so the app runs with no Supabase env vars. The server client is per-request via `cookies()` from `next/headers`.
- `onAuthChange()` fires only on real sign-in/out events, not token refreshes; that is what triggers sync.
- `/auth/callback` exchanges a PKCE code; `/auth/confirm` verifies a token hash from a custom email template. Both use `safeNext()` to force same-origin relative redirects and `publicOrigin()` to honour Vercel's forwarded host. All redirect responses are `no-store`.
- `src/proxy.ts` (Next.js 16's renamed middleware) refreshes auth cookies on navigation. It never blocks the page on failure — RLS is the security boundary, so the worst case is being signed out.

## Metadata flow (`src/app/api/tmdb/*`)

- `GET /api/tmdb/search?q=…&page=…` proxies `/search/multi` with `page` (or `/trending/all/week` for an empty `q`); maps TMDB results to `SearchResult`, marks anime via `isAnime()` (genre 16 + Japanese language/origin), and returns `page`/`totalPages`. Page is any positive integer and the client pulls until TMDB's `totalPages` is reached — no app-side ceiling.
- `GET /api/tmdb/browse?category=…&type=tv|movie&timeFrame=…&page=…` serves the five Search-landing category feeds (`type` defaults to `tv`): `discover`, `trending` (`/trending/{tv|movie}/{day|week}`), `popular`, `top-rated`, and `in-cinema` (`/movie/now_playing` or `/movie/upcoming` for Movies; `On TV` via `/tv/airing_today` or `/tv/on_the_air` for TV). Returns up to 20 `SearchResult`s plus `page`/`totalPages`; endpoints without `media_type` get an explicit type. Default categories clamp the page to 1–500 and the client caps them at 5 pages; `category=discover` has neither cap. With `category=discover`, optional `type` (`tv`/`movie`), `sort` (`popularity`/`rating`/`newest`), `genre`, `excludeGenre` (TMDB `without_genres`), `providers`/`region`, `language`, `minRating`, `yearFrom` and `yearTo` select `/discover/tv` or `/discover/movie` and its TMDB filters; when `providers` (or another active filter) is set without `type`, `src/lib/mixed-discover.ts` queries both `/discover/tv` and `/discover/movie` and performs a cursor-based 2-way merge ranked strictly by the active sort order (`popularity`, `rating`, or `newest`) across pages instead of alternating `TV`/`Movie`; `src/lib/discover.ts` normalizes and whitelists them on both sides of the request ([ADR 0012](./decisions/0012-filtered-discover.md)).
- `GET /api/tmdb/title?type=&id=` proxies movie or TV details. For TV it fetches each season via `/tv/{id}/season/{n}` in parallel batches of 6 (with `revalidate = 0` to bypass Next.js's 2 MB `fetch` cache limit on large multi-season or long-running shows) and caches the slim projected `TitlePayload` in memory for 1 hour. Both `TitlePayload` and `SearchResult` (via `toSearchResult()`) carry TMDB's canonical `backdrop_path` as `backdrop` — a path, never a URL — so Library rows can render a backdrop; `toSearchResult()` also maps the first two `genre_ids` to display labels (`genres`) via `GENRES` for the editorial Search/Browse row.
- `src/lib/tmdb-server.ts` holds the only code that reads `TMDB_API_KEY` and calls TMDB, with `fetch(..., { next: { revalidate } })` (or `{ cache: "no-store" }` when `revalidate <= 0`). The key never reaches the browser.
- `refresh.ts` refreshes stale items (default 6 h) with a 2-worker queue, deduplicating in-flight requests by `epoch:itemId`. `Detail.tsx` refreshes the opened title when its data is missing or older than 1 h.

## Client rendering and lazy loading

- Pure derivation helpers cache by immutable identity: `statsFor` caches one result per `Item` keyed by `EpData` identity + day, `flatEps` caches the flattened list per `EpData`, and `buildHistory` caches formatted episode labels per `EpData`. `saveTitle` preserves those identities on unchanged refreshes (mutating only `refreshedAt`, which caches ignore). Watch/episode changes must keep replacing objects rather than mutating `watched` or seasons in place.
- Views compute one `today = todayStr()` per render and pass it to `statsFor`/`relDay`/`Card`/`EpRow`; shared `dayEpoch` and `parseLocalDate` (`src/lib/episodes.ts`) replace per-call date parsing, and `relDay` uses static `Intl.DateTimeFormat` instances plus a per-day cache. `buildHistory`, `buildWatchStats` and `buildUpcoming` use single-pass or time-windowed scans.
- The five tabs and `Detail` are code-split in `App.tsx` through `lazyWithPreload` (a tiny cached-module + `useSyncExternalStore` wrapper, deliberately without `Suspense`). Chunks preload on mount/nav/open and warm during idle after `ready`; tabs pre-mount swipe neighbors shortly after settling.
- Drawer shells stay mounted while closed so opening and closing keep the normal 450 ms roll-up transition. Inside `PagedDrawer`, only the active page renders on open and the rest warm after the transition; heavy drawer-only work (`WatchStatsPanel`, `LinksPanel`, `SimilarPage`'s `byId`) lives inside `DrawerContent`/lazily mounted pages so closed drawers do not compute it. See [ADR 0021](./decisions/0021-client-render-performance.md) for measured results and tradeoffs.

## Notifications — two paths, keep them in sync

1. **In-page** — `src/lib/notify.ts`, called from `App.tsx` boot and on visibility/online events. Reads the in-memory snapshot and shows notifications via `navigator.serviceWorker.ready`.
2. **Background** — `public/sw.js` `periodicsync` handler (Chromium, tag `check-releases`, min interval 12 h). It opens IndexedDB itself and re-implements the same "releases in the last two days" logic in plain JS.

Both deduplicate through the `kv` store key `notified` (capped at 600 ids) and use the same `item:key` event ids. **If you change release-detection rules, change both files.**

## Service worker caching (`public/sw.js`)

- `SHELL` (`shell-v5`) caches `/` and other same-origin assets; bump it when icons change.
- `STATIC` caches `/_next/static/*` cache-first; `IMAGES` caches `image.tmdb.org` posters and backdrops in one shared cache-first cache, trimmed to 400 entries.
- `/api/*` is deliberately not cached — data lives in IndexedDB.
- Navigations are network-first with the cached shell as fallback; other same-origin requests are stale-while-revalidate.
- Registered only when `NODE_ENV === "production"`.

## Backup import/export

- `createBackup()` writes `{ version: 1, exportedAt, items, eps }`; `parseBackup()` accepts that plus older `{ items }`-only files, validates fields, caps size at 10 MB and resolves duplicate ids newest-wins.
- `planBackupMerge()` previews add/replace/keep counts. The merge rule is **watched-episode count, not timestamp**: the side with more watched episodes wins, ties go to the backup. Applied items get a fresh `updatedAt` so sync can push them (an old backup timestamp would be rejected by the cloud).
- Episode lists from the backup are applied to restored titles and used to fill missing lists, but never overwrite a local list for a kept title.
