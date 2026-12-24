# 0019 — Editorial search/browse rows with swipe action trays

- Date: 2026-12-19
- Status: accepted (supersedes the Browse-row drag passthrough consequence of [0017](./0017-browse-category-pills.md))

## Context

Search results and Browse categories used a single shared `MediaRow` with a trailing circular `+`. Tapping it rolled the 64 px row over to four status chips (Watching / Planned / Done / Dropped); tapping the active status armed a two-tap removal. That interaction hid the four statuses behind an extra tap, had no swipe path, and read as a utility list while Library and Upcoming had moved to editorial artwork cards with blurred pills and direct gestures.

The supplied "Alt 5A — Editorial Rows" mockup pairs editorial search rows (46×66 poster card, title + "In library" pill, type/year meta, genre line) with a persistent swipe-and-stay action tray: swipe right to reveal four 58×70 status buttons, swipe left to reveal a 70 px Remove tray, and tap the card to open Detail.

Search responses also lacked genre labels: `toSearchResult()` dropped TMDB's `genre_ids`, and `SearchResult` had no `genres` field. Season counts are not in TMDB list payloads, so the meta line can carry type and year without extra per-row network requests.

## Decision

- **Rework the shared `MediaRow` into the editorial card** and keep it as the one row shared by Search results, Browse categories/filtered Discover, and `InfoDrawer`'s Similar page. The card is `rounded-2xl bg-surface` (bordered `border border-line bg-raised/60` for `InfoDrawer`'s `surface="drawer"` variant) with a 46×66 poster (`rounded-lg ring-1 ring-white/10`), title `text-[14px] font-semibold` plus a trailing `In library` pill (`bg-accent/15 text-accent`), a `Type · Year` meta line, and up to two genre labels from `GENRES` (populated by `toSearchResult()` from TMDB `genre_ids`).
- **Add a shared `SwipeReveal` primitive in `ui.tsx`** alongside `SwipeRow`: a drag translates the card straight to the DOM and leaves the tray open instead of committing and resetting. Left tray = four 58×70 status tiles (total 256 px), right tray = one 58×70 Remove tile (total 70 px) and only for titles already in the library. Only one row tray is open at a time; opening another closes the previous one. `touch-action: pan-y` comes from `.swipe-y` and the root keeps `data-swipe`.
- **Status tiles mirror the old semantics with clearer feedback**: tapping another status adds or moves the title and collapses the tray; tapping the active status arms "Remove?" for 3 s and a second tap removes. The Remove tile uses the same two-tap confirmation. Toasts and haptics match the other library actions.
- **Tap the card** to open Detail (or create a preview for untracked results); while a tray is open, tapping the card closes the tray instead of navigating. `InfoDrawer` passes `surface="drawer"` so Similar rows render the card without a `SwipeReveal`, leaving horizontal drags to the drawer's native pager.
- **Swipe rows own horizontal drags.** A horizontal drag starting on a Search/Browse row moves its tray and never pans the main tab pager; horizontal drags outside rows (headers, spacing, the Browse pill strip) still go to the pager. This deliberately supersedes the "a horizontal drag starting on a Browse row belongs to the main tab pager" consequence of [0017](./0017-browse-category-pills.md) — pills remain the only way to change category.

## Consequences

- Adding, moving, or removing a title is reachable in one swipe + tap without opening Detail, and every action still has the Detail tap fallback. The old `+` roll-to-status interaction is removed; don't reintroduce it alongside the tray.
- The meta line shows `Type · Year` (no season count) because TMDB search/browse payloads don't include it; adding it would require a detail request per row.
- Swiping the tab pager now requires starting the drag outside a row (or on a non-swipe element such as Library caught-up / Upcoming soon rows, headers, or the pill strip). This is the cost of giving every result row a tray.
- `SwipeReveal` and `SwipeRow` write transforms directly to the DOM during the drag; both share locking and threshold helpers from `src/lib/swipe.ts`. Keep new tray math there and tested.
