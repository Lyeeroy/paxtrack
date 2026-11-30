# 0016 — shadcn-first UI, with an explicit gesture layer

- Date: 2026-11-29
- Status: accepted

> Note (2026-11-30): Browse is no longer a pager ([0017](./0017-browse-category-pills.md)). Its category pills are plain `<button>`s using the established `h-9 rounded-full px-3.5 text-[13px]` chip recipe — selected `bg-fg font-medium text-black`, unselected `bg-surface text-dim` — in one horizontally scrollable `role="tablist"` strip (`no-scrollbar flex gap-1.5 overflow-x-auto overscroll-x-contain px-4`), not a new shadcn component. shadcn `Skeleton` still supplies the loading rows.

## Context

shadcn/ui was initialized late in the project. The app grew up with an in-house primitive library (`src/components/ui.tsx`), hand-written controls in almost every screen, and only three files using shadcn parts (the two filter drawers and `InfoDrawer`). That split produced inconsistent markup, duplicated button/input/badge styling, and hover-first defaults that do not match the phone-first spec.

Replacing *everything* is not safe. ADR 0005/0015 give the browser ownership of tab paging (Browse is now pills and a full-width list, [0017](./0017-browse-category-pills.md)), `SwipeRow` uses direct DOM transforms with a 72 px threshold and `touch-action: pan-y`, `PullDownToOpen` owns non-passive touch listeners and a portalled chevron, and `Detail` is a `history.pushState` slide-over rather than a modal. None of that has a shadcn equivalent; wrapping it would add foreign pointer handlers, focus traps or scroll containers and break the core interaction.

## Decision

shadcn is now the default for structural and control UI. Generated sources live in `src/components/ui/` and are repo-owned local source; restyling them with the app's tokens is the established pattern from ADR 0013.

- Added `progress`, `empty`, `switch`, `skeleton` and `alert` to the existing `badge`, `button`, `combobox`, `drawer`, `field`, `input-group`, `input`, `label`, `separator`, `slider`, `textarea`, `toggle`, `toggle-group`.
- Raw buttons, inputs, labels, alerts, badge-like spans, skeletons and segmented controls across `CloudSync`, the auth pages, `Settings`, `History`, `Upcoming`, `Library`, `Search`, `Browse`, `InfoDrawer`, `DiscoverFilters` and `Detail` now use shadcn parts. Form fields use `Field`/`FieldGroup`/`FieldLabel`; links-as-buttons use `buttonVariants()` so the auth error page stays a server component.
- The in-house `Progress`, `Empty` and `TypeTag` now compose shadcn `Progress`, `Empty` and `Badge` internally. Their `{ title, hint }` / `{ value, label }` / `{ anime, type }` APIs are unchanged, so all call sites gained shadcn without a rewrite. `Empty` accepts optional `icon` and `className` for compact inline states.
- The generated `progress.tsx` renders its default track only when no children are supplied, so the app's 3 px token-styled track is the one that paints. The generated `switch.tsx` and `skeleton.tsx` defaults were restyled to the AMOLED palette.
- shadcn semantic tokens were already mapped to the palette in `globals.css`; no theme work was needed.

A short, explicit list stays bespoke, and future work must not "shadcn-ify" it without re-plumbing the gesture contract: `SwipeRow`, `Poster`, `ScreenHeader`, `NavCapsule`, `PullDownToOpen`, `InfiniteScroll`, the native scroll-snap tab/drawer pagers and their touch listeners, and the `history`-driven `Detail` slide-over. The nested checkbox in an episode row also stays a plain `<span>` — an interactive Checkbox inside the row button would steal pointer events from `SwipeRow`.

The two remaining gaps were later closed. Toasts now use shadcn's Base UI `Toast` manager: `src/lib/toast.ts` is a thin facade over `toast.add`/`toast.close` that preserves `showToast(msg, undo)` for every call site, and `Toaster` is mounted once in `App.tsx`. The generated toast sources are restyled to the app's pill and 160 ms motion. The 20 `Icon*` exports are now thin lucide wrappers with the same names, `{ className }` API, 1.8 stroke (2.4 for `IconCheck`) and `aria-hidden`, so all 28 call sites and `NavCapsule`'s `NavIcon` type are unchanged. `card` and `separator` now cover the settings sections and form card.

## Consequences

- One component vocabulary for controls; new screens should reach for shadcn parts instead of writing another styled `<button>` or `<input>`.
- Visual parity is maintained through `className` overrides with app tokens. Generated files are local source: re-running `shadcn add <name>` without `--diff` overwrites the restyling (already true for `drawer.tsx`, now also `progress.tsx`, `switch.tsx` and `skeleton.tsx`).
- shadcn Button adds a 1 px `active:` nudge and an accent focus ring; this replaces the old plain outline and is considered acceptable press feedback under ADR 0005.
- Base UI Toast supplies a polite `region` live region plus a `dialog` per toast instead of the old literal `role="status"` pill; with `priority: "low"` announcements remain polite, and swipe-to-dismiss is available as an extra gesture. Its generated source is restyled like the other components, so re-running `shadcn add toast` without `--diff` overwrites that work.
- The app is not purely shadcn: the gesture layer and a few non-component primitives remain intentionally in-house. "Full shadcn" means full consistency of the control layer (including icons and toasts), not replacing browser-owned interaction.
