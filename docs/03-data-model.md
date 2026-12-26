# 03 — Data model and storage keys

All domain types live in `src/lib/types.ts`. There is no ORM and no database client in the browser other than the small IndexedDB wrapper.

## Core types

### `Item` — one tracked title

Defined in `src/lib/types.ts`.

| Field | Type | Meaning |
| --- | --- | --- |
| `id` | `string` | `${type}-${tmdbId}`, e.g. `tv-1396`. Primary key everywhere. |
| `tmdbId` | `number` | TMDB id. |
| `type` | `"tv" \| "movie"` | Drives almost every branch in the UI. |
| `title`, `poster` | `string`, `string \| null` | Cached TMDB display data. Poster is a path, not a URL. |
| `backdrop` | `string \| null \| undefined` | Optional TMDB backdrop path (never a URL), stored right after `poster`. `undefined` = never fetched (legacy rows), `null` = fetched and TMDB has none; renderers treat both as absent. |
| `anime` | `boolean` | Genre/language heuristic from TMDB; only used for the label and search. |
| `status` | `Status` | `watching` / `planned` / `completed` / `dropped`. |
| `folderId` | `string \| undefined` | Optional library folder id (`Folder.id`); omitted means the default Library. |
| `watched` | `Record<string, number>` | Map of episode key → watched timestamp in ms. Movies use the key `"m"`; TV uses `"1x5"` (`season x episode`). Presence = watched. |
| `releaseDate` | `string \| null` | `YYYY-MM-DD`, used for movies and "ongoing?" checks. |
| `tvStatus` | `string` | Raw TMDB status. `Returning Series` / `In Production` / `Planned` count as ongoing. |
| `addedAt`, `updatedAt` | `number` | Epoch ms. `updatedAt` is the last-write-wins token. |
| `refreshedAt` | `number` | Epoch ms of last metadata refresh. |
| `deleted` | `boolean` | Soft-delete tombstone. Filtered from the UI but kept in storage/sync. |
| `preview` | `boolean` | Opened from search only. Not persisted until the first real change; discarded when the detail view closes. |

### Other types

- `EpData` — `{ id, seasons: { n, eps: { e, name, air }[] }[] }`. Stored separately from `Item` because a full episode list is large and rarely changes. `air` is `YYYY-MM-DD` or `null` (TBA).
- `SearchResult` — lightweight TMDB search/browse row (`tmdbId`, `type`, `title`, `year`, `poster`, optional `backdrop`, `anime`, optional `genres`). `toSearchResult()` maps TMDB's `backdrop_path` to `backdrop` (`null` when TMDB has none) and maps the first two `genre_ids` to display labels via `GENRES` for the editorial row's genre line.
- `TitlePayload` — the full metadata response used by `saveTitle()`. Its optional `overview`, `genres`, `voteAverage` and `runtime` fields are descriptive extras for the info sheet: they are injected into an in-memory cache by `refresh.ts` (`cachedInfo` / `loadInfo`) and are **not** copied onto `Item`, so they are never persisted or synced. The TMDB title route returns them for both movies and TV (TV runtime is the episode runtime). It also carries the canonical `backdrop` path (same optional semantics as `Item.backdrop`) so `saveTitle()` can persist it.
- `Backup` — `{ version: 1, exportedAt, items, eps, folders? }`.
- `Folder` — `{ id, name }`. Optional user-created library folders stored in `localStorage["tracker:folders"]`.
- `Ep` (derived, `episodes.ts`) — flattened episode with `key` (`${s}x${e}`) plus `s`, `e`, `name`, `air`. `flatEps()` memoizes per `EpData` object with a `WeakMap`.
- `Stats` (derived, `episodes.ts`) — `watched`, `aired`, `total`, `progress`, `next`, `lastWatched`, `upcoming`, `backlog`. Computed from the item + episode data + today; never stored.

## IndexedDB — database `tracker`, version 1

Opened in `src/lib/idb.ts`. Three object stores, all keyed by `id`:

| Store | Value | Written by |
| --- | --- | --- |
| `items` | `Item` (including tombstones) | `store.ts` via `idbPut` / `idbPutMany` / `idbPutIfNewer` |
| `eps` | `EpData` | `store.ts` (`saveTitle`, `importBackup`) |
| `kv` | `{ id, v }` | `kvSet` — currently only `notified` (notification dedupe ids) |

Important behaviours:

- The store is schemaless: adding an optional `Item` field such as `backdrop` needs **no IndexedDB version bump** (the database stays version 1), and since `tracked_items.data` is `jsonb`, **no Supabase schema change** either.
- `idbPutIfNewer()` reads and writes inside **one transaction**, so a cloud pull cannot overwrite a local edit that lands while it is being applied.
- All write helpers register their promise in `pendingWrites`; `idbFlush()` waits for them. This is used before clearing stores on an account switch.
- `navigator.storage.persist()` is requested at boot so the browser is less likely to evict the library.

## localStorage keys

| Key | Meaning |
| --- | --- |
| `tracker:owner` | User id whose library this browser currently holds. |
| `tracker:pushed:<uid>` | Millisecond cursor: local item edits up to this time have been uploaded. |
| `tracker:since:<uid>` | Microsecond `server_ts` cursor: remote item rows up to this point have been pulled. |
| `tracker:settings-pushed:<uid>` | JSON map of `{ folders, custom_links, settings }` → last synced `updated_at` (ms). |
| `tracker:settings-since:<uid>` | Microsecond `server_ts` cursor: remote `user_settings` rows up to this point have been pulled. |
| `tracker:synced-at:<uid>` | Last successful sync time, displayed in Settings. |
| `tracker:sync-codec` | Highest cloud payload codec version this browser has pulled (`"2"`). On upgrade from an older value, the item pull cursor is cleared once for a full re-read so compact rows skipped by old clients are not missed. |
| `tracker:prefs-updated` | JSON map of local edit timestamps (`updated_at` ms) for `folders`, `custom_links`, and `settings` (`src/lib/prefs-sync.ts`). |
| `tracker:notif` | `"1"` when release notifications are enabled by the user (synced via `settings.notif`, still gated locally by browser `Notification.permission`). |
| `tracker:customLinks` | JSON array of `CustomLink` entries (`{ id, template, name? }`, migrating legacy `string[]` templates) shown in the info drawer's Links page (synced via `custom_links`; not part of JSON file backups). Fresh browsers seed `DEFAULT_CUSTOM_LINKS` (editable/removable IMDb `https://www.imdb.com/title/{imdbid}/`, TMDB `https://www.themoviedb.org/{media}/{tmdbid}`, and Google `https://www.google.com/search?q={name( )}` templates). Each is expanded on use so `{season}`/`{episode}`, `{media(tvVal:movieVal)}`, and `{name(sep)}` follow current library progress and media type, automatically stripping `{season}`/`{episode}` segments, params, and hash-route params for movies (see `src/lib/links.ts`). |
| `tracker:customLinksV2` | `"1"` once default IMDb/TMDB custom links have been seeded or migrated for the current storage, preventing deleted defaults from re-appearing across reloads. |
| `tracker:customLinksV3` | `"1"` once the default Google search custom link has been seeded or migrated for the current storage. |
| `tracker:discover-filter-history` | Recent and starred Discover filter sets (`src/lib/filter-history.ts`). |
| `tracker:watch-region` | Last selected ISO 3166-1 alpha-2 watch region for Discover streaming filters (synced via `settings.watchRegion`). |
| `tracker:provider-names` | Cached TMDB watch provider id → name lookup so filter history labels stay readable across sessions. |
| `tracker:folders` | JSON array of user-created library `Folder` entries (`src/lib/folders.ts`), synced via `folders` and included in backups. |
| `tracker:active-folder` | Selected Library folder id (`Folder.id`) persisted locally (`src/lib/folders.ts`) so Library reopens the last active folder on load (cleared on folder removal or `resetFolders()`). |
| `tracker:library-prefs` | JSON `{ sort, episodeDisplay }` for Library sort order (`smart` / `recent` / `added` / `title`) and card episode label (`next` / `last`), managed by `src/lib/library-prefs.ts` (synced via `settings`). |
| legacy: `tracker:key`, `tracker:last`, `tracker:pushed`, `tracker:synced-at` | Removed at `startAutoSync()`; from the old custom sync-key backend. |

Note the **unit mismatch**: `updatedAt`/`pushed`/`synced-at` are epoch **milliseconds** from JavaScript; `server_ts`/`since` are epoch **microseconds** from Postgres (`extract(epoch from clock_timestamp()) * 1000000`). Never compare them directly.

## Supabase — `public.tracked_items` & `public.user_settings`

Defined in `supabase/schema.sql` (idempotent; safe to re-run).

### `public.tracked_items`

| Column | Type | Notes |
| --- | --- | --- |
| `user_id` | `uuid` FK → `auth.users` | Part of primary key; set from `auth.uid()` via RLS. |
| `item_id` | `text` | The `Item.id`. |
| `data` | `jsonb` | Compact v2 payload from `src/lib/sync-codec.ts`, including encoded `watched`. Legacy rows containing the full `Item` JSON still decode. |
| `updated_at` | `bigint` | Client's `Item.updatedAt` (ms). Conflict-resolution token. Also the source of the decoded `updatedAt` (v2 omits it). |
| `server_ts` | `bigint` | Server-assigned microseconds, set by a trigger on every insert/update. Pull cursor. |
| `deleted` | `boolean` | Mirrors the `Item.deleted` tombstone. |

- Primary key `(user_id, item_id)`; index `(user_id, server_ts)` for incremental pulls.
- **Payload codec** (`src/lib/sync-codec.ts`, ADR [0020](./decisions/0020-compact-sync-payload.md)): v2 is a positional JSON array — `[version, title, poster, backdrop, anime, status, folderId, watched, releaseDate, lastAirDate, tvStatus, addedAt, refreshedAt?]`. `id`/`type`/`tmdbId` come from `item_id`; `updatedAt` comes from the `updated_at` column. Status and common `tvStatus` values are single letters, TMDB dates are packed as UTC day numbers, and numeric times are base36. `watched` is a compact string: TV seasons hold episode ranges (`1:1-22@ts,23@ts;2:1-24`) where a repeated timestamp is omitted, and movies are `m<ts>`. Tombstones are only `[2, 0, addedAt]` — remote metadata is intentionally dropped and `addItem()` restores display fields from the search result when re-adding one. Returned `Item` objects keep the same shape, so IndexedDB, backups and UI are unaffected.
- Legacy full-Item rows are accepted transparently and re-saved compact on their next local edit. A browser upgrading from an older client re-pulls all rows once (`tracker:sync-codec`) because old clients could not read compact rows.
- Trigger `tracked_items_server_ts` refreshes `server_ts` on every write so other devices can see the row.
- Trigger `tracked_items_lww` returns `null` when `new.updated_at <= old.updated_at`, i.e. a stale upsert is silently ignored instead of overwriting a newer edit.

### `public.user_settings`

| Column | Type | Notes |
| --- | --- | --- |
| `user_id` | `uuid` FK → `auth.users` | Part of primary key; set from `auth.uid()` via RLS. |
| `key` | `text` | Synced domain key: `"folders"`, `"custom_links"`, or `"settings"`. |
| `data` | `jsonb` | Normalized domain JSON (`Folder[]`, `CustomLink[]`, or `{ sort, episodeDisplay, watchRegion, notif }`). |
| `updated_at` | `bigint` | Client domain timestamp (ms). Independent per-key LWW conflict token. |
| `server_ts` | `bigint` | Server-assigned microseconds, set by `user_settings_server_ts` trigger. |

- Primary key `(user_id, key)`; index `(user_id, server_ts)` for incremental pulls.
- Trigger `user_settings_lww` silently drops stale updates where `new.updated_at <= old.updated_at`.
- RLS policies on both tables restrict select/insert/update/delete to `(select auth.uid()) = user_id` for `authenticated`; `anon` has no privileges at all. The script ends with `notify pgrst, 'reload schema'` to avoid PGRST205 after running.

## Backup format

`createBackup()` produces the `Backup` shape above with pretty-printed JSON. `parseBackup()` accepts current and older `{ items }`-only files, validates every field, rejects files over 10 MB, and deduplicates ids newest-wins. `parseItem()` preserves `backdrop` when it is a string or `null` (and leaves it absent otherwise), so an older backup without the field still restores as "never fetched". Merge decisions are made in `planBackupMerge()` / `importBackup()` using watched counts, not timestamps (see [02-architecture.md](./02-architecture.md#backup-importexport)).
