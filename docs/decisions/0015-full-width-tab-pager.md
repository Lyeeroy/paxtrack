# 0015 — Full-width native pager for the main tabs

- Date: 2026-11-29
- Status: accepted — the main-tab pager, nav jumps and lazy mounting stand; the Browse comparisons and edge-chaining are obsolete as of [0017](./0017-browse-category-pills.md)

> Status note (2026-11-30): the main tabs are still one native full-width snap pager with per-page scrollers, `snapJump` on nav taps, `scrollend` sync and a `ResizeObserver`. [0017](./0017-browse-category-pills.md) removed Browse's carousel entirely, so every Browse comparison, dot, spacer and edge-chain below is historical. `Browse.tsx` still has no tab-change touch handlers — now because there is no horizontal Browse **content** viewport to delegate from (only the pill-strip selector scrolls), and `App.tsx` deleted the old edge-delegation and `settlePage`/`snapRaf` plumbing.

## Context

The five main tabs used a JS pointer handler in `App.tsx`: on release, a horizontal drag longer than 70 px switched tabs instantly. The page never followed the finger, and every tab shared the document's vertical scroll, so a tall page made all pages tall and switching tabs lost the previous scroll position.

Browse and the info drawer had already replaced their JS pagers with native scroll-snap ([ADR 0008](./0008-native-scroll-snap-pager.md)), and the result was clearly better. The tabs should use the same mechanism. The obstacle was layout, not gesture: a horizontal snap track needs a fixed-height scrollport, while Browse was an 82 %-wide column carousel sitting inside the page's vertical scroll. **That Browse layout is obsolete** ([0017](./0017-browse-category-pills.md)); the main-tab pager itself is unchanged.

## Decision

**The main tabs are one full-width native scroll-snap pager. The browser owns the swipe.**

- `App.tsx` renders an `overflow-x-auto snap-x snap-mandatory` track inside `<main>`, with one `w-full h-full shrink-0 snap-start snap-always` section per tab. `<main>` stays at `touch-action: pan-x pan-y`; the track and every page scroller use the same value.
- Each section contains its own `h-full overflow-y-auto overscroll-y-contain` scroller with bottom padding for the nav capsule. Tabs therefore keep independent scroll positions, short pages do not inherit the tallest page's height, and the track's geometry stays stable.
- Pages mount lazily but are never unmounted. The first visit mounts a page, and `onScroll` mounts the page under the finger plus the one it is heading toward. `selectTab` mounts every page a long smooth jump will pass, so an animated jump never flies past a blank page. Inactive sections are `inert` and `aria-hidden` rather than `display:none`.
- Nav taps call `scrollToPage(index)`, which uses `snapJump` from `src/lib/snap.ts`: temporarily relax `scroll-snap-stop` to `normal`, call `scrollTo({ behavior: "smooth" })`, and restore it on `scrollend` with a fallback. A `jumping` ref stops `onScroll` from fighting the animation. A second jump cancels the first jump's cleanup so rapid nav taps cannot restore snap-stop mid-animation.
- `onScroll` reports the nearest page (`Math.round(scrollLeft / clientWidth)`) for the nav pill and mounts the page under the finger plus its neighbour. The old "as Browse does for its dots" comparison is obsolete — Browse has no dots ([0017](./0017-browse-category-pills.md)).
- **Superseded:** a narrow non-passive assist once rescued swipes with vertical drift that the browser locked to the page scroller, tracking the finger 1:1 and handing the finish back to native snap. That assist is gone with Browse's edge-delegation plumbing. Swipes that start with vertical drift stay with the page scroller; clean horizontal swipes remain native. Inputs, swipe rows and filter chips keep their own horizontal gestures, and Browse pills switch categories rather than panning.
- `PullUpToLoad`'s `scrollRef` now applies to `direction="up"` as well as `"down"`. Search and Browse pass their page scroller down so upward pagination reads that scroller instead of `window`.
- The Library filter chips get `overscroll-x-contain` so their horizontal scroll does not chain into the tab pager.
- **Obsolete:** Browse's trailing `w-[18%]` spacer was removed so the last column ended flush with the scrollport instead of leaving blank drag space, while the leading `w-4` inset stayed. There is no Browse track or spacer now ([0017](./0017-browse-category-pills.md)); pills sit in one horizontally scrollable `no-scrollbar flex gap-1.5 overflow-x-auto overscroll-x-contain px-4` row. That scroll reveals off-screen selectors only — category content is never side-swiped.
- **Obsolete:** Browse's viewport was `overscroll-behavior-x: auto`, not `contain`, so a drag reaching the first/last column chained into the pager while the pager's `overscroll-x-contain` stopped the chain. The old 70 px `onTouchEnd` edge flick and `onOverscroll` plumbing are gone. `Browse.tsx` still has no tab-change touch handlers, but for a different reason: there is no horizontal content viewport to delegate from (only the pill-strip selector scrolls). A horizontal drag starting on a Browse row now reaches the tab pager normally ([0017](./0017-browse-category-pills.md)).

## Consequences

- Tab swipes follow the finger and coast with platform momentum. `scroll-snap-stop: always` limits a flick to one page, and there is no velocity estimation, rAF loop, fling bookkeeping or takeover assist to maintain. Clean horizontal swipes stay entirely native; `touchstart` only cancels an in-flight nav jump, `scrollend` syncs the settled tab and a `ResizeObserver` keeps `scrollLeft` aligned.
- The document no longer scrolls; each page does. Any code that assumed `window.scrollY` or `document.documentElement.scrollHeight` must take the page's `scrollRef`. `PullUpToLoad` is the first such caller; check new scroll logic for the same assumption.
- Keeping pages mounted preserves local state and scroll position and avoids the old ~1 s remount of Search's loaded results and Browse lists. The cost is memory for every visited page; mounting stays lazy so unvisited tabs cost nothing.
- Inactive pages are inert, so their inputs, links and body-portaled pull indicators cannot be interacted with while off-screen. `PullUpToLoad`'s IntersectionObserver hides its portal when its page leaves the viewport.
- `SwipeRow`'s `touch-action: pan-y` still keeps a row drag from panning the pager. Plain rows, headers and empty space let the pager pan.
- **Obsolete:** a drag that started inside Browse used to move its columns first and chain into the pager at the edge. Browse's category list no longer scrolls horizontally — only the pill strip does, and that scrolls selectors only — so a drag starting on a row belongs to the tab pager from the start; nothing writes `scrollLeft` or calls `scrollTo` for a Browse-to-tab change ([0017](./0017-browse-category-pills.md)). The active category instead opens from the top when its pill is tapped.
