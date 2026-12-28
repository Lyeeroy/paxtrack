# Architecture decision records

Short, dated records of decisions that are already embodied in the code. Each explains **why**, so a future AI does not "fix" the design by reversing it.

When you make a new architectural choice, add `NNNN-short-title.md` (next number, zero-padded to four digits), link it here, and use this shape:

```markdown
# NNNN — Title

- Date: YYYY-MM-DD
- Status: accepted | superseded by ADR-NNNN

## Context
What problem existed.

## Decision
What was chosen.

## Consequences
What it enables and what it costs.
```

Write about *why*, not *what* — the code already says what. Update the status to `superseded` and link the new ADR rather than deleting an old one.

## Index

- [0001 — Local-first IndexedDB cache](./0001-local-first-indexeddb.md) — the library lives in the browser first, not in a server.
- [0002 — Last-write-wins, pull-before-push sync](./0002-last-write-wins-sync.md) — how two devices converge without a central arbiter.
- [0003 — Username auth mode as the default](./0003-username-auth-mode.md) — no email required, derived non-deliverable address.
- [0004 — Previews and soft-delete tombstones](./0004-previews-and-tombstones.md) — why deleted items stay in the map and search results are not persisted on open.
- [0005 — Phone-first, gesture-driven, instant navigation](./0005-phone-first-gesture-navigation.md) — why interaction cost outranks extra features and desktop conventions.
- [0006 — Info bottom sheet on the detail view](./0006-info-bottom-sheet.md) — why this one modal pattern is allowed, and the constraints it keeps.
- [0007 — Sheet interaction contract](./0007-sheet-interaction-contract.md) — the original hand-written sheet's dismissal, detents, drag, focus and motion rules; implementation details superseded by [0013](./0013-drawer-replaces-sheet.md).
- [0008 — Browse uses native scroll-snap, not a JS pager](./0008-native-scroll-snap-pager.md) — the JS-fling history and `<main>`'s `pan-x` rule; the Browse carousel itself is superseded by [0017](./0017-browse-category-pills.md), the rule still governs the main tabs, drawer and Browse's scrollable pill strip.
- [0009 — Deliberate bottom-pull pagination](./0009-deliberate-bottom-pull-pagination.md) — historical: why auto-load was once removed and how the pull worked; both rules superseded by [0018](./0018-infinite-scroll-and-active-category-pagination.md).
- [0010 — Balanced Browse pagination](./0010-balanced-browse-pagination.md) — historical: lockstep fetch and equal-length reveal, both superseded by [0017](./0017-browse-category-pills.md) and [0018](./0018-infinite-scroll-and-active-category-pagination.md); page dedupe and repeats still stand.
- [0011 — Pull down opens the detail info sheet](./0011-pull-down-opens-detail-sheet.md) — reusing the pull gesture inverted, with the indicator layered between detail and sheet.
- [0012 — Filtered Discover keeps its own cache lane](./0012-filtered-discover.md) — server-side filters, a per-filter page cache and an unlimited lane; the "carousel → list" wording is moot now that every category is a list ([0017](./0017-browse-category-pills.md)).
- [0013 — shadcn Drawer replaces the in-house Sheet](./0013-drawer-replaces-sheet.md) — why the modal now delegates gestures, snap points and focus to Base UI.
- [0014 — Discover filter history in localStorage](./0014-local-discover-filter-history.md) — the Discover drawer's History button, auto-recorded filter sets and starred entries.
- [0015 — Full-width native pager for the main tabs](./0015-full-width-tab-pager.md) — the main tabs are one native snap pager with per-page scrollers, nav jumps and lazy mounting; its Browse edge-chaining comparisons are superseded by [0017](./0017-browse-category-pills.md).
- [0016 — shadcn-first UI, with an explicit gesture layer](./0016-shadcn-first-ui.md) — shadcn owns controls; SwipeRow, the native tab pager, the down-pull for sheets, NavCapsule and icons stay browser-owned.
- [0017 — Browse category pills, not a carousel](./0017-browse-category-pills.md) — a one-row horizontally scrollable pill selector and a single full-width list replace the 82 % content carousel, its dots and equal-length reveal; its lockstep fetch is superseded by [0018](./0018-infinite-scroll-and-active-category-pagination.md), and its Browse-row drag passthrough by [0019](./0019-editorial-search-browse-rows.md).
- [0018 — Infinite scroll with active-category pagination](./0018-infinite-scroll-and-active-category-pagination.md) — the end of the list loads the next page; Browse fetches only the category on screen.
- [0019 — Editorial search/browse rows with swipe action trays](./0019-editorial-search-browse-rows.md) — the shared `MediaRow` is an editorial card whose right swipe reveals the four status tiles and whose left swipe reveals Remove; row drags replace the old `+` roll-to-status.
- [0020 — Compact versioned cloud payload](./0020-compact-sync-payload.md) — positional v2 codec for `tracked_items.data`: compact watched ranges, minimal tombstones, legacy decode.
- [0021 — Client render performance](./0021-client-render-performance.md) — identity caches, active-only tab subscriptions, lazy modules without Suspense, and lazy drawer children.
