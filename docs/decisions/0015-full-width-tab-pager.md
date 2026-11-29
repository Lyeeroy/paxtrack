# 0015 — Full-width native pager for the main tabs

- Date: 2026-11-29
- Status: accepted

## Context

The five main tabs used a JS pointer handler in `App.tsx`: on release, a horizontal drag longer than 70 px switched tabs instantly. The page never followed the finger, and every tab shared the document's vertical scroll, so a tall page made all pages tall and switching tabs lost the previous scroll position.

Browse and the info drawer had already replaced their JS pagers with native scroll-snap ([ADR 0008](./0008-native-scroll-snap-pager.md)), and the result was clearly better. The tabs should use the same mechanism. The obstacle was layout, not gesture: a horizontal snap track needs a fixed-height scrollport, while Browse is an 82 %-wide column carousel that sits inside the page's vertical scroll.

## Decision

**The main tabs are one full-width native scroll-snap pager. The browser owns the swipe.**

- `App.tsx` renders an `overflow-x-auto snap-x snap-mandatory` track inside `<main>`, with one `w-full h-full shrink-0 snap-start snap-always` section per tab. `<main>` stays at `touch-action: pan-x pan-y`; the track and every page scroller use the same value.
- Each section contains its own `h-full overflow-y-auto overscroll-y-contain` scroller with bottom padding for the nav capsule. Tabs therefore keep independent scroll positions, short pages do not inherit the tallest page's height, and the track's geometry stays stable.
- Pages mount lazily but are never unmounted. The first visit mounts a page, and `onScroll` mounts the page under the finger plus the one it is heading toward. `selectTab` mounts every page a long smooth jump will pass, so an animated jump never flies past a blank page. Inactive sections are `inert` and `aria-hidden` rather than `display:none`.
- Nav taps call `scrollToPage(index)`, which reuses the Browse/drawer pattern: temporarily relax `scroll-snap-stop` to `normal`, call `scrollTo({ behavior: "smooth" })`, and restore it on `scrollend` with an 800 ms fallback. A `jumping` ref stops `onScroll` from fighting the animation. A second jump cancels the first jump's cleanup so rapid nav taps cannot restore snap-stop mid-animation.
- `onScroll` reports the nearest page (`Math.round(scrollLeft / clientWidth)`) for the nav pill, as Browse does for its dots.
- A swipe that starts with a few pixels of vertical drift can be locked by the browser to the page's vertical scroller before the pager sees it — most visible on Search, whose whole page scrolls. A non-passive touch listener on the pager rescues only gestures that are clearly horizontal **while the pager has not moved at all**: it suspends snap, tracks the finger 1:1, suppresses the follow-up click, and restores native snap through `scrollToPage` on release. Inputs, swipe rows, Browse's columns and the filter chips keep their own horizontal gestures.
- `PullUpToLoad`'s `scrollRef` now applies to `direction="up"` as well as `"down"`. Search and Browse pass their page scroller down so upward pagination reads that scroller instead of `window`.
- The Library filter chips get `overscroll-x-contain` so their horizontal scroll does not chain into the tab pager.
- Browse's trailing `w-[18%]` spacer is removed. It existed so the last column could align to the scrollport start, but it left blank drag space after the last column. Without it the track ends at the last column. The leading `w-4` inset stays.
- Browse's viewport is `overscroll-behavior-x: auto`, **not** `contain`. Both Browse and the tab pager are horizontal scrollers, so a drag that reaches the first/last column chains into the pager with the same native scroll the other tabs use; the pager keeps `overscroll-x-contain` so the chain stops there and never becomes browser back/forward navigation. The old 70 px `onTouchEnd` edge flick is gone — its `scrollTo` fought the chained native scroll, so `Browse.tsx` has no tab-change touch handlers at all.

## Consequences

- Tab swipes follow the finger and coast with platform momentum. `scroll-snap-stop: always` limits a flick to one page, and there is no velocity estimation, rAF loop or fling bookkeeping to maintain. Clean horizontal swipes stay entirely native; the assist is only a fallback for the locked-axis case, with an 18 px horizontal slop before it starts tracking. It has no JS momentum of its own.
- The document no longer scrolls; each page does. Any code that assumed `window.scrollY` or `document.documentElement.scrollHeight` must take the page's `scrollRef`. `PullUpToLoad` is the first such caller; check new scroll logic for the same assumption.
- Keeping pages mounted preserves local state and scroll position and avoids the old ~1 s remount of Search's loaded results and Browse columns. The cost is memory for every visited page; mounting stays lazy so unvisited tabs cost nothing.
- Inactive pages are inert, so their inputs, links and body-portaled pull indicators cannot be interacted with while off-screen. `PullUpToLoad`'s IntersectionObserver hides its portal when its page leaves the viewport.
- `SwipeRow`'s `touch-action: pan-y` still keeps a row drag from panning the pager. Plain rows, headers and empty space let the pager pan.
- Because the pager is itself a horizontal scroller, a drag that starts inside Browse moves Browse's columns first and then chains into the pager at the edge — the tab page follows the finger exactly as it does everywhere else. Nothing in Browse writes `scrollLeft` or calls `scrollTo` for a tab change, so there is no second animation fighting the native one. The last column ends flush with the scrollport instead of aligning to its start.
