# 0017 — Browse category pills, not a carousel

- Date: 2026-11-30
- Status: accepted; the "Browse-row drags reach the tab pager" consequence is superseded by [0019](./0019-editorial-search-browse-rows.md)

## Context

**Superseded design:** Browse was a full-width native scroll-snap carousel: five 82 %-wide columns (Discover, Trending, Popular, Top rated, In cinema), clipped at the right edge as the affordance, with sticky dots for navigation and native edge-chaining into the tab pager ([0008](./0008-native-scroll-snap-pager.md), [0015](./0015-full-width-tab-pager.md)). On a phone, reaching a category required a horizontal drag and knowing that another column was just off-screen; the dots were the only visible index, and they needed their own sticky-position and bottom-padding bookkeeping. What was wrong was **side-swiping the content** to change category, the dots and the shared-length reveal — not the ability to scroll a strip of buttons; the replacement keeps a scrollable pill selector.

Rendering was also gated on `sharedDepth()` from [0010](./0010-balanced-browse-pagination.md): all five columns revealed pages together so their lengths matched, even though only one column was on screen at a time. That was UI work spent on an invariant the user could not see.

## Decision

**Browse categories are taps, not drags. One full-width list replaces the carousel.**

- `Browse.tsx` renders five pill buttons in a `role="tablist"` at the top. The container is `no-scrollbar flex gap-1.5 overflow-x-auto overscroll-x-contain px-4 pb-2 pt-1`: **one horizontally scrollable pill row** (a single-row strip, following the `Library.tsx` chip precedent). The strip is the only horizontal scroller in Browse. Each pill is `h-9 shrink-0 whitespace-nowrap rounded-full px-3.5 text-[13px]`; selected = `bg-fg font-medium text-black`, unselected = `bg-surface text-dim active:bg-raised`, with `active:scale-95`.
- The pills use roving `tabIndex` and ArrowLeft / ArrowRight / Home / End keys. Tapping a pill selects that category and immediately scrolls the page scroller to the top, so a category always opens from its first row. Swiping the strip scrolls the **selector** to reveal off-screen pills; it never changes the category. Category content is never side-swiped — it is a single 100 %-width list and changes only by tapping a pill.
- One `role="tabpanel" id="browse-panel"` holds a **single full-width list**: `ul.space-y-2.px-4` → `li.cv.overflow-hidden.rounded-2xl` → `MediaRow`, under a `px-4` `SectionHeading`. There are no columns, no 82 % width, no snap track, no dots, no leading/trailing spacers and no `data-swipe` viewport (individual rows are `SwipeReveal` swipe containers per [0019](./0019-editorial-search-browse-rows.md)).
- **Fetch follows the visible category** ([0018](./0018-infinite-scroll-and-active-category-pagination.md)): page 1 still warms all five on load, but reaching the end of the active list fetches only that category's next page (or filtered Discover's single lane). The 5-page / 100-title cap, dedupe within a page and cross-page TMDB repeats are kept. **Reveal is per-category too**: the active category renders only its own committed pages via `flattenPages()` with the default cap. There are no equal-length columns to preserve, so `sharedDepth()` is no longer used by Browse.
- Filtered Discover hides the pills and renders one `region` labelled "Discover · filtered" with the same list renderer and its own unlimited cache lane ([0012](./0012-filtered-discover.md)). Resetting filters restores the pills and the previously selected category.
- `App.tsx` deletes Browse's JS edge-delegation and its `settlePage`/`snapRaf` plumbing. The main tabs remain a native full-width snap pager with per-page scrollers, lazy mounting, nav-tap `snapJump`, `scrollend` sync and a `ResizeObserver` ([0015](./0015-full-width-tab-pager.md)).

## Consequences

- Any category is selectable in one tap, and no gesture is needed to switch categories. The pill strip scrolls horizontally when the labels do not all fit; that is the only horizontal scrolling in Browse, and the category content is never side-swiped.
- Reading a category means more vertical scrolling through one full list — the deliberate trade for not having to hunt sideways for it.
- Five parallel requests still warm page 1 for every category, so switching pills shows cached rows immediately. Later pages are fetched one category at a time: scrolling Discover to the end never requests Trending, Popular, Top rated or In cinema.
- Horizontal drags starting on a Browse row now belong to that row's swipe trays ([0019](./0019-editorial-search-browse-rows.md)); drags starting outside a swipe row (headers, spacing, the pill strip) reach the main tab pager normally. There is no carousel to swallow them. `<main>`, the pager and the page scrollers keep `touch-action: pan-x pan-y`.
- Removed with the carousel: **side-swiping the content** to move between Browse categories, drag past a first/last column to change tabs, and sticky dot taps. Scrolling the pill strip is not one of those gestures — it is a selector affordance, and every content change still has a tap path (pills, nav bar, "Load more").
- `sharedDepth()` remains in `src/lib/paged.ts` as a helper, but no Browse code calls it; do not reintroduce equal-length reveal to "fix" a slow category.
