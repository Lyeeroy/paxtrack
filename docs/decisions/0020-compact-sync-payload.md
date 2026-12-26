# 0020 — Compact versioned cloud payload

- Date: 2026-12-26
- Status: accepted

## Context

`public.tracked_items.data` stored the full `Item` JSON for every title. For the
first synced user that meant ~23 KB across 50 rows even though 32 rows were
deleted tombstones and most of the rest was repeated `"1xN": <13-digit ms>`
watched entries. Row ids/type/tmdbId/updatedAt were duplicated between columns
and `data`, `deleted: false` and `anime: false` were written explicitly, and
tombstones kept full titles, posters and dates that can never be shown.

## Decision

Add `src/lib/sync-codec.ts` as the only wire format between the sync engine and
`tracked_items.data`:

- v2 is a positional array; `item_id` supplies `id`/`type`/`tmdbId` and the
  `updated_at` column supplies `updatedAt`.
- `watched` becomes a compact string of sorted episode ranges with base36
  timestamps; repeated consecutive timestamps (bulk marking) are omitted.
- Status and common `tvStatus` strings map to one-letter codes, TMDB dates pack
  as UTC day numbers, numeric times are base36.
- Tombstones shrink to `[2, 0, addedAt]`; display metadata is re-hydrated from
  the search result in `addItem()` if a title is re-added on another device.
- The decoder transparently accepts legacy full-`Item` objects, so existing
  cloud rows need no migration. A browser upgrading clears its item pull cursor
  once (`tracker:sync-codec`) to re-read rows old clients skipped.

Local `Item` objects, IndexedDB, backups and UI stay unchanged; encoding and
decoding happen only at the sync boundary.

## Consequences

- The observed one-user database went from 23,356 to 4,011 bytes (~5.8×);
  tombstones dropped ~20× and watched payloads ~7×.
- Payload layout is now coupled to `Item`; field changes must touch both codec
  directions. Breaking layout changes need a version bump and cursor reset.
- Old clients ignore v2 arrays (`data.id` is missing) rather than corrupting
  them, but they need the updated app to see those rows.
- Cross-device tombstones lose cached metadata by design; re-adding from a
  tombstone goes through `addItem()`/`createPreview()` and recovers it.
