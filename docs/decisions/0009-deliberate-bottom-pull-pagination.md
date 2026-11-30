# 0009 — Deliberate bottom-pull pagination

- Date: 2026-11-26
- Status: accepted — Browse page scheduling was superseded by [0010](./0010-balanced-browse-pagination.md) and equal-length reveal by [0017](./0017-browse-category-pills.md); the deliberate-pull gesture and the removal of auto-load still stand

> Status note (2026-11-30): the pull mechanics below are current. The Browse-specific scheduling, sticky dots and per-column controls are historical — [0017](./0017-browse-category-pills.md) replaced the carousel with pills and one full-width list. Browse's ring now centers in the gap between the list's last row and the fixed bottom nav as the page lifts (fade-only, no scale); Search results keep the default spot above the tab bar. An up pull may start while the list is still scrolling; it arms when the drag reaches the bottom and re-anchors there, so no fling needs to settle first. Timings unchanged.

## Context

Search results used an `IntersectionObserver` sentinel 240 px before the bottom to fetch the next page automatically. That made the list grow while the user was still reading, and returning to a cached tab could trigger another page without a deliberate action. Browse had no pagination at all: each of its five columns loaded a single 20-title page, so a column simply ended after roughly one screen.

The product is phone-first. Pagination should feel like a physical continuation of the scroll, and every gesture still needs a tap/keyboard path. A previous pull implementation was reverted; this decision records a fresh design rather than reviving that code.

## Decision

- A shared `PullUpToLoad` component owns a **deliberate upward pull at the document bottom**. The drag arms when it reaches the bottom — it may have started earlier, so a settling fling never has to come to a stop first — then continuing the drag lifts the content at 0.55× finger travel (max 120 px) and fills a 44 px accent ring from 32 px to 100 px. Release past the threshold loads the next page; below it, the page springs back over 180 ms. Haptics fire when the ring is full.
- The gesture uses a **native `touchmove` listener with `passive: false`** because React touch handlers are passive and cannot prevent scrolling. It claims only for a mostly vertical, single-finger drag, after 6 px of slop, and rechecks the bottom on every move. It aborts on horizontal drift, `touchcancel`, tab hide or page hide.
- The indicator is **portaled to `document.body`**; a transformed ancestor would otherwise become its containing block. Do not portal the page content with `position: fixed` — pins over the loading spinner were the reason the old sticky Browse dots stayed in the transformed wrapper. Browse has no sticky chrome now ([0017](./0017-browse-category-pills.md)): the lifted content is just the pill row and one full-width list.
- **Search results** replace the automatic sentinel with the pull. The "Load more" button remains the tap/keyboard fallback.
- **Browse** loads page 1 for all five categories. **As originally written,** a pull loaded the active column's next page and prefetched the next, with skeleton rows while a behind-column caught up — that scheduling was superseded by [0010](./0010-balanced-browse-pagination.md). Today one pull fetches the same next page for all five ([0010]) and the active category reveals only its own committed pages ([0017]). Each default category is capped at **5 pages / 100 titles**; at the cap or TMDB `totalPages` the pull disables and the control disappears. One "Load more" fallback sits below the list from `sm` up; phones are pull-only.
- Pages are stored in **slots keyed by page number** and flattened in order, so late responses cannot append out of order or overwrite a whole feed record. One in-flight promise per `key:page` dedupes concurrent pulls.

## Consequences

- Automatic pagination is gone on purpose. A user can reach the end of a page and stop without new rows appearing; they must pull or tap. This is the intended trade for predictability and less wasted data.
- The pull is an accelerator, not a gate: the Load more controls work with a keyboard, a screen reader and a mouse. On short pages where the search field is still visible, the pull stays disabled and the button is the path, so content never slides under the input.
- The 5-page cap bounds how much can be fetched to four extra pages (80 rows) and keeps the page height, memory and skeleton work predictable. The active list shows skeleton rows while its next page loads rather than a blank list.
- iOS versions before 16 still rubber-band despite `overscroll-behavior: none`; the takeover needs a real-device check there. Desktop/trackpad users use the button.
- Do not restore the old `IntersectionObserver` sentinel or revive the reverted pull code. The interaction contract is documented in `06-ui-design.md` and the traps in `05-gotchas.md`.
