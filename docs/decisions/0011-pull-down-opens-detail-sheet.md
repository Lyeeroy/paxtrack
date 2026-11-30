# 0011 — Pull down opens the detail info sheet

- Date: 2026-11-26
- Status: accepted

## Context

The detail view already exposes its info sheet through the poster/title buttons. Phone-first navigation should also let a user reach it with a deliberate downward pull when the detail is already at its top. Building a second gesture implementation would duplicate the scroll takeover, damping, indicator, haptics, spring-back, click suppression and reduced-motion handling — the exact "replicant" code the project avoids.

## Decision

- `PullDownToOpen` owns the downward drag. It claims only a mostly vertical, single-finger drag after 6 px of slop while the detail scroll container is at `scrollTop ≈ 0`, then lifts the content at 0.55× finger travel and brightens the 44 px chevron over 100–170 px of travel. Release past the threshold calls `onOpenInfo()`; below it the content springs back over 180 ms. Pagination is no longer a gesture ([0018](./0018-infinite-scroll-and-active-category-pagination.md)).
- The detail passes its scroll container by ref, because the gesture target is the inner content wrapper and the document scroll position never changes here.
- The indicator uses a top variant (`.pull-indicator-top`, `z-42`): above the detail view (`z-40`) and below the sheet (`z-45`). It is centred in the band that the lift opens between the safe-area top and the sticky header, so it stays above the header text instead of covering it. It fades in from 84 px and is opaque by 100 px — exactly when the ring fill begins — so the user sees the fill start instead of a mostly filled ring. Aria labels say “Pull to open details” / “Release to open details”.
- While `infoOpen` is true the pull is disabled and reset, so it cannot double-open or leave a spinner behind the sheet. The sheet keeps its own drag-to-dismiss/detent contract, now provided by shadcn Drawer ([ADR 0013](./0013-drawer-replaces-sheet.md)); the poster/title buttons remain the non-gesture path.

## Consequences

- One gesture engine serves both directions, so motion, haptics, reduced motion and accessibility stay consistent.
- The pull is an accelerator, not a gate: the poster/title tap still opens the sheet, and the sheet's close button dismisses it.
- The gesture is limited to the detail scroll container; scrolling down from the top stays native, and a pull that turns horizontal is handed back to the edge-back/swipe handlers.
- iOS's older navbar rubber-banding can still show during the takeover; this needs a real-device check.
