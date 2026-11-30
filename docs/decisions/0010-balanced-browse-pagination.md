# 0010 — Balanced Browse pagination

- Date: 2026-11-26
- Status: superseded by [0017](./0017-browse-category-pills.md) and [0018](./0018-infinite-scroll-and-active-category-pagination.md) — lockstep fetch and equal-length reveal are both historical; per-page dedupe, cross-page repeats and the 5-page cap still stand

> Status note (2026-11-30): only the page-slot mechanics below are current. Equal-length reveal was superseded by [0017](./0017-browse-category-pills.md); lockstep fetch was superseded by [0018](./0018-infinite-scroll-and-active-category-pagination.md), which loads pages for the category on screen only. `sharedDepth()` remains in `src/lib/paged.ts` but is no longer called by Browse.

## Context

After [ADR 0009](./0009-deliberate-bottom-pull-pagination.md), a pull loaded the active column's next page and prefetched the next column. That made the column the user happened to be browsing much longer than the others: Trending could show 100 rows while Discover still showed 20. TMDB returns exactly 20 results per page for every category, so the imbalance was entirely client-side page scheduling, not upstream data.

TMDB also repeats a small number of titles between pages (about 10 of 100 in Trending at the time). Dropping those repeats to dedupe globally shortened some columns by a few rows, which was visible as ragged column ends.

## Decision

- Every pull (and the single "Load more" pill shown from `sm` up) fetches the **same next page for all five categories** in parallel. No category can be advanced on its own.
- **Superseded by [0017](./0017-browse-category-pills.md):** columns used to render only the depth all five had committed (`sharedDepth()` in `src/lib/paged.ts`), with equal skeletons while the shared page was in flight, so a slow response held every column back. Browse now renders just the active category's committed pages via `flattenPages()`; there are no columns to keep equal.
- Deduplication is **per page**, not across pages. A repeated title from TMDB stays visible; matching row counts matter more than hiding an upstream data quirk.
- The cap remains 5 pages / 100 titles per category. At the cap the pull is disabled and the global button is removed. There are no per-category buttons or "No more in {label}" lines.

## Consequences

- **Superseded by [0017](./0017-browse-category-pills.md):** equal-length columns are gone, so there is no invariant to preserve. The rest still stands — a repeated title can appear twice in a list (TMDB data, not a client bug), and rows are keyed by page position (`${index}-${type}-${tmdbId}`) because cross-page repeats make `type-tmdbId` non-unique in the flattened list.
- Each pull issues up to five requests at once instead of one. They are deduped per `category:page`, so repeated pulls or rapid tab switches never double-fetch a page.
- A category with a lower TMDB `totalPages` simply stops fetching; `nextSharedPage()` skips it and the others cap at the same fetched depth.
- Lockstep fetch stays: it warms all five categories so a pill tap shows cached rows immediately. Do not reintroduce per-category loads, and do not globally dedupe across pages — that would drop TMDB repeats and shorten the list. The ragged-columns concern that motivated this ADR is obsolete under [0017](./0017-browse-category-pills.md).
