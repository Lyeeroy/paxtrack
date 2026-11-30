# 0008 — Browse uses native scroll-snap, not a JS pager

- Date: 2026-11-25
- Status: accepted for its native-scroll history — the Browse carousel is superseded by [0017](./0017-browse-category-pills.md); the `pan-x pan-y` rule still governs the main tabs, drawer and Browse's pill strip

> Status note (2026-11-30): [0017](./0017-browse-category-pills.md) replaced the Browse carousel with pills and one full-width list. Everything below that describes a Browse track, columns, dots or edge-chaining is kept as history and is **obsolete as a description of Browse today**. What still stands is the lesson the browser owns horizontal flings (never hand-roll JS momentum) and the rule that `<main>` must allow `pan-x` for any descendant horizontal scroller — now the main tabs, the info drawer and Browse's horizontally scrollable pill strip.

## Context

The Search tab's Browse carousel needed iOS-like momentum (that carousel is obsolete, see [0017](./0017-browse-category-pills.md)): the track must keep the finger's speed after release and then stop on one column. Native horizontal scrolling appeared unavailable because `App.tsx` set `touch-action: pan-y` on `<main>` for the screen-level tab swipe, and `touch-action` is **intersected** from the touched element up to the first scroll container — a descendant cannot re-enable a direction an ancestor disallows.

That conclusion was correct but led to the wrong fix. Roughly twenty attempts simulated the pager in `Browse.tsx` with pointer events: pointer capture, velocity windows, projection caps, CSS-ease durations, a cubic-Hermite glide, interruption commits, residual momentum, and finally a two-phase exponential-fling-plus-spring. Each fixed one symptom and broke another: fast flicks dulled on release, rapid repeated flicks re-targeted a stale page, or the animation started late. The root problem was the layer, not the constants — the browser owns momentum on the compositor and JS reimplements it on the main thread.

Research confirmed the native model:

- Native scrollers coast with platform friction, then snap with a curve that takes the live velocity; changing the fling friction is what produces an "uncanny valley" feel ([csswg-drafts #8549](https://github.com/w3c/csswg-drafts/issues/8549)).
- The one-column rule is a **limit on where the fling may snap**, not a steeper curve: iOS `.viewAligned(limitBehavior: .alwaysByOne)`, Android `PagerDefaults.flingBehavior(pagerSnapDistance = atMost(1))`. CSS equivalent: `scroll-snap-stop: always` ([MDN](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/scroll-snap-stop)), which stops the scroll at the first snap point even on a fast flick.
- `touch-action` intersection is documented in [MDN](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/touch-action); `<main>` must allow `pan-x` for a horizontal scroller inside it to work at all.

## Decision

**The browser owns the Browse gesture. Do not reintroduce a JS pager.**

- `App.tsx` keeps `<main>` at `touchAction: "pan-x pan-y"` (not `pan-y`). Reverse this and native horizontal panning in the main tab pager and drawer stops working; Browse's content no longer pans and only its pill strip scrolls horizontally ([0017](./0017-browse-category-pills.md)).
- At the time, `Browse.tsx` was a plain scroll container: `overflow-x-auto`, `snap-x snap-mandatory`, `no-scrollbar` and `touch-action: pan-x pan-y`. Every column had `scroll-snap-align: start` and `scroll-snap-stop: always`; that combination was the one-column cap. Its `overscroll-x` was `contain` here; [0015](./0015-full-width-tab-pager.md) changed it to `auto` so a pan reaching the last column chained into the tab pager. **Superseded by [0017](./0017-browse-category-pills.md).**
- At the time, a leading `w-4` spacer with `scroll-pl-4` reproduced the original left inset and a trailing `w-[18%]` spacer let the last column align to the scrollport start; `GAP` had to stay in sync with the column's `mr-2.5`. (The trailing spacer was removed in [0015](./0015-full-width-tab-pager.md): it left blank drag space at the last column.) **Superseded by [0017](./0017-browse-category-pills.md).**
- JS was limited to what the browser cannot express: `onScroll` derived the active page for the dots, dot taps called `scrollTo({ behavior: "smooth" })` (instant under `prefers-reduced-motion`). A >70 px edge flick originally delegated to the adjacent tab through `onOverscroll`; [0015](./0015-full-width-tab-pager.md) removed it in favour of native chaining into the tab pager. All of this Browse behaviour is **superseded by [0017](./0017-browse-category-pills.md)**.
- `scroll-snap-stop: always` can also trap a **programmatic** multi-column dot jump at the first snap point. The old dot handlers relaxed it to `normal` for the duration of that scroll and restored it on `scrollend` (with a timeout fallback) — a Browse-era detail, superseded by [0017](./0017-browse-category-pills.md); the main-tab nav jumps keep the same pattern.
- Poster rows do not shift or tilt with position — the earlier `--px` parallax was removed; it added motion without value.

## Consequences

- Momentum, flick speed and interruption handling come from the OS and feel native on cheap phones; there is no main-thread rAF loop and no velocity estimation. This now applies to the main tab pager and the drawer; Browse's category content has no horizontal pager at all — only its pill selector scrolls ([0017](./0017-browse-category-pills.md)).
- `touch-action: pan-x pan-y` on `<main>` means other tabs' `overflow-x-auto` rows (Library/Detail chips) also become natively scrollable. That is desirable, but the tab pager still works because there is no horizontally scrollable ancestor on those tabs for the browser to latch onto; `data-swipe` keeps swipe rows out of the pager.
- **Obsolete:** edge tab switching at the first/last Browse column used a small JS touch handler because native rubber-banding could not delegate navigation. Browse has no edge and no tab-change handler now; a horizontal drag starting on a Browse row belongs to the main tab pager ([0017](./0017-browse-category-pills.md)).
- Any future change that adds `pointermove`-driven transforms, pointer capture or a custom fling to a pager is a regression — it undoes the decision this ADR records. Verify changes on a real phone: one page per flick and natural coast on the main tabs, vertical page scrolling, and one-tap category switching where only the Browse pill strip scrolls horizontally and the category content stays a single full-width list.
- See [05-gotchas.md](../05-gotchas.md) and [06-ui-design.md](../06-ui-design.md) for the constraints and UX spec.
