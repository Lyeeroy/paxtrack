import { getSnapshot, getStoreEpoch, saveTitle } from "./store";
import type { CastMember, GalleryImage, Item, SearchResult, TitlePayload, WatchInfo } from "./types";

const inflight = new Map<string, Promise<void>>();

/** Max titles per boot refresh that get a missing backdrop fetched. */
const ART_BACKFILL_LIMIT = 12;

/** Descriptive metadata shown in the info drawer. Session-only; never persisted. */
export interface TitleInfo {
  overview: string | null;
  genres: string[];
  voteAverage: number | null;
  runtime: number | null;
  status: string | null;
  releaseDate: string | null;
  lastAirDate: string | null;
  imdbId: string | null;
  cast: CastMember[];
  watch: WatchInfo | null;
  gallery: GalleryImage[];
  similar: SearchResult[];
}

const infoCache = new Map<string, { info: TitleInfo; at: number }>();
const infoInflight = new Map<string, Promise<void>>();
const INFO_TTL = 24 * 3600_000;

function cacheInfo(id: string, p: TitlePayload) {
  infoCache.set(id, {
    info: {
      overview: p.overview ?? null,
      genres: p.genres ?? [],
      voteAverage: p.voteAverage ?? null,
      runtime: p.runtime ?? null,
      status: p.status ?? null,
      releaseDate: p.releaseDate ?? null,
      lastAirDate: p.lastAirDate ?? null,
      imdbId: p.imdbId ?? null,
      cast: p.cast ?? [],
      watch: p.watch ?? null,
      gallery: p.gallery ?? [],
      similar: p.similar ?? [],
    },
    at: Date.now(),
  });
}

/** Metadata already loaded this session (the detail refresh seeds this cache). */
export function cachedInfo(id: string): TitleInfo | null {
  const c = infoCache.get(id);
  if (!c) return null;
  if (Date.now() - c.at > INFO_TTL) {
    infoCache.delete(id);
    return null;
  }
  return c.info;
}

/**
 * Shared fetch path for the info drawer and the detail refresh: dedupe by
 * cache key, fetch the title once, cache its metadata, and save it into the
 * library when requested. A non-null epoch aborts the save if the local
 * library was replaced while the request was in flight.
 */
function fetchTitle(
  item: Item,
  pending: Map<string, Promise<void>>,
  key: string,
  epoch: number | null,
  save: boolean,
): Promise<void> {
  const existing = pending.get(key);
  if (existing) return existing;
  const p = (async () => {
    try {
      const res = await fetch(`/api/tmdb/title?type=${item.type}&id=${item.tmdbId}`);
      if (!res.ok) return;
      const data = (await res.json()) as TitlePayload;
      // The local library was replaced while this request was in flight.
      if (epoch !== null && getStoreEpoch() !== epoch) return;
      cacheInfo(item.id, data);
      if (save) saveTitle(item.id, data);
    } catch {
      // Keep whatever metadata was already cached; the caller treats this as a no-op.
    } finally {
      pending.delete(key);
    }
  })();
  pending.set(key, p);
  return p;
}

/** Load descriptive metadata on demand; concurrent opens share one request. */
export function loadInfo(item: Item): Promise<TitleInfo | null> {
  const cached = cachedInfo(item.id);
  if (cached) return Promise.resolve(cached);
  const active = inflight.get(`${getStoreEpoch()}:${item.id}`);
  if (active) return active.then(() => cachedInfo(item.id));
  if (typeof navigator !== "undefined" && !navigator.onLine) return Promise.resolve(null);
  return fetchTitle(item, infoInflight, item.id, null, false).then(() => cachedInfo(item.id));
}

export function refreshItem(item: Item): Promise<void> {
  const startedEpoch = getStoreEpoch();
  // Include the epoch so a request from a previous account cannot block the
  // same title from refreshing after an account switch.
  const key = `${startedEpoch}:${item.id}`;
  return fetchTitle(item, inflight, key, startedEpoch, true);
}

/** Refresh metadata for active titles that have gone stale. Cheap no-op while offline. */
export async function refreshStale(maxAge = 6 * 3600_000) {
  if (typeof navigator !== "undefined" && !navigator.onLine) return;
  const startedEpoch = getStoreEpoch();
  const now = Date.now();
  const { items, eps } = getSnapshot();
  const due = items.filter((i) => {
    if (i.status === "dropped") return false;
    const missing = i.type === "tv" && !eps[i.id];
    if (missing) return true;
    if (
      i.status === "completed" &&
      i.tvStatus !== "Returning Series" &&
      i.releaseDate !== undefined &&
      (i.type !== "tv" || i.lastAirDate !== undefined)
    ) {
      return false;
    }
    return !i.refreshedAt || now - i.refreshedAt > maxAge;
  });
  // Backfill artwork for titles saved before `backdrop` existed. Bounded so a
  // large library cannot hammer TMDB at boot; queued after stale refreshes.
  const dueIds = new Set(due.map((i) => i.id));
  const artBackfill = items
    .filter(
      (i) =>
        i.backdrop === undefined &&
        !i.deleted &&
        i.status !== "completed" &&
        i.status !== "dropped" &&
        !dueIds.has(i.id),
    )
    .slice(0, ART_BACKFILL_LIMIT);
  // small concurrency pool: friendly to budget devices & rate limits
  const queue = [...due, ...artBackfill];
  const worker = async () => {
    for (let it = queue.shift(); it; it = queue.shift()) {
      if (getStoreEpoch() !== startedEpoch) return;
      await refreshItem(it);
    }
  };
  await Promise.all([worker(), worker()]);
}
