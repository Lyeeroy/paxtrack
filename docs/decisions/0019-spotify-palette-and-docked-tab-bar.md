# 0019 — Spotify palette, docked tab bar, floating drawer nav

- Date: 2026-12-16
- Status: accepted

## Context

The app's original AMOLED look (pure `#000`, `#4ade80` accent, floating icon-only
nav capsule) read as flat black wireframes in screenshots: hairline row borders,
white selected chips, and no surface hierarchy. A redesign was mandated to reach
an unmistakable Spotify Mobile feel — layered charcoal surfaces, signature green
pills/CTAs, ambient gradients — across every screen and modal, verified with
390×844 screenshot audits scored by an independent UI council (all screens and
modals ≥9/10). Two layout defects also surfaced: horizontal chip rows could clip
the last pill's text at the right edge, and the paged drawers' floating nav
capsule covered scrolling content.

## Decision

- **Palette by token rename.** `@theme` tokens were remapped to Spotify values
  (`bg #121212`, `surface #181818`, `raised #242424`, new `chip #2a2a2a`,
  `fg #fff`, `dim #b3b3b3`, `faint #727272`, `accent #1db954`, `line #262626`)
  and the shadcn semantic tokens mapped onto the same values. Components keep
  consuming token names, so the redesign cascades without touching data or
  gesture wiring. Selected chips/segments are solid `bg-accent` with black
  semibold text; inactive chips are `bg-chip` with white text. All pill chips,
  filter tabs and segmented controls share one typographic treatment —
  `text-xs font-semibold` in both states — while primary CTAs keep bold text.
- **Ambient gradients, narrowly.** A subtle emerald top gradient on tab screens
  and the existing poster-palette wash on Detail (muted toward charcoal) fading
  into `#121212`. No other decorative gradients.
- **Docked main tab bar.** `NavCapsule variant="page"` is now a full-width
  bottom bar with no solid background or hard top border: a smooth fade
  (`bg-gradient-to-t from-black via-black/95 to-transparent pt-6`, safe-area
  padding at the bottom) lets scrolling content dissolve behind the icons,
  Spotify-style. Icon + 10px label pairs; active is white/bold, inactive
  `#b3b3b3`. The Upcoming tab shows the short label "Calendar". Tab scrollers
  carry `pb-28` (+ safe-area) bottom padding so scroll-end content always
  clears the fade zone.
- **Drawer switcher floats over content.** `PagedDrawer`'s `NavCapsule
  variant="tab"` (the sliding solid-green pill) floats over the bottom of the
  drawer like the original capsule: page scrollers run full-height behind it
  (items scroll underneath it) with `+114px` bottom padding so scroll-end
  content always clears the capsule instead of being severed by it.
- **No-clipping chip rows.** Category/season chips are compact (`text-xs`,
  `px-2.5`) so the last named pill ("Top rated", "Season 5") is fully legible at
  390px, and scroll strips end with a spacer so the final pill clears the right
  padding at scroll-end.
- **Ambient surfaces + tactile Undo.** A Spotify-style Up Next mini-bar floats
  above the nav fade (most recently active Watching title in the currently
  open folder, poster + next episode, one-tap green check via `quickWatch`;
  it is a native scroll-snap pager — the same mechanism as the main tabs — so
  dragging slides the next/previous pool item itself into view, with no
  chevron buttons or swipe labels), and can be turned off in Settings →
  Library → Up Next bar (a synced library pref, default on); Detail's sticky
  header gains
  a compact green Watch Next pill once the hero scrolls past (adaptive
  threshold so short pages still trigger it); every button press settles to
  97% via one global CSS rule (swipe rows and slider thumbs excluded); and
  every watched-toggle / add / remove action toasts with Undo — toggles replay
  inversely with status restore, removals restore the exact pre-removal
  snapshot via the store's `restoreItem`.

## Consequences

- We give up the pure-black OLED battery argument and the stricter
  "no gradients" rule in `06-ui-design.md` (updated); every other phone-first
  rule (gestures, 44px-class targets, safe areas, token discipline) is unchanged.
- Future palette tweaks stay one-place changes in `globals.css` `@theme` plus
  the `:root, .dark` shadcn mapping; hard-coded `#121212`/`#1DB954` literals in
  components should remain rare (dock-bar gradient, Detail fade endpoint).
- The floating capsule survives only inside drawers, floating over
  full-height content; keep its scroll-end clearance padding intact so the
  last row can always scroll clear of it.
