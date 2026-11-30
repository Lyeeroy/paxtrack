# 0018 — Infinite scroll with active-category pagination

- Date: 2026-11-30
- Status: accepted — supersedes the deliberate pull in [0009](./0009-deliberate-bottom-pull-pagination.md) and the lockstep fetch in [0010](./0010-balanced-browse-pagination.md); keeps their page slots, per-page dedupe, cross-page TMDB repeats, 5-page default cap and Load-more fallback

## Context

[0009] replaced an early auto-load sentinel with a deliberate upward pull so the list would not grow while the user was reading. In practice that made "more" a second gesture after the scroll had already come to rest at the end. [0010] then made one pull fetch the same page for all five Browse categories, warming four feeds the user had not opened and issuing five requests for one visible page.

The product goal is still the shortest path to content: scrolling to the end is already a deliberate action, so it should be the trigger. Fetching should follow the category on screen, not every category in the tab.

## Decision

- `InfiniteScroll` places an `IntersectionObserver` sentinel at the end of Search results, the active Browse list and filtered Discover. It uses a 240 px bottom `rootMargin` and the **viewport** as root rather than the tab's scroller: the tabs are one horizontal pager, so a page parked off to the side must not fetch in the background. The observer is torn down while a load is in flight and re-arms when it finishes, so a short list keeps filling until the sentinel leaves view.
- Search keeps its sequence guard, `loadingMoreRef` in-flight lock and accumulated per-query cache. Browse keeps page slots keyed by number, one in-flight promise per `category:page`, per-page dedupe and TMDB repeats across pages.
- **Browse loads only the visible category's next page.** Switching pills never fetches the other four; page 1 is still warmed for all five on entry so a pill tap shows cached rows immediately. Default categories stay capped at 5 pages / 100 titles; Search results and filtered Discover follow TMDB's own total.
- `PullUpToLoad` is now `PullDownToOpen` and handles only the downward gesture that opens the Detail info sheet and the Search filter drawer. Pagination has no gesture any more.
- The `sm` "Load more" control remains as the tap/keyboard fallback and a retry path; phones see a polite "Loading more…" status instead of a pull indicator.

## Consequences

- Reaching the end loads the next page without a second gesture or a wait for the scroll to settle. The list can grow while the user lingers at the bottom — that is the intended trade now.
- One request per loaded page instead of five. Switching categories may fetch that category's page 2 when its end is reached; the other categories stay at the pages actually loaded.
- The sentinel re-observes after every completed load. A failing request is therefore retried if the sentinel is still in view; the in-flight locks stop overlapping requests.
- Off-screen tab pages no longer load data on their own, and the portalled chevron is only for sheet opening.
- [0009] and [0010] remain as history; their "do not restore the sentinel" and "lockstep fetch" rules are no longer in force.
