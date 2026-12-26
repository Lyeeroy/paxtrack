import type { Item, MediaType, Status } from "./types";

/**
 * Compact wire codec for `public.tracked_items.data`.
 *
 * Cloud rows keep the item id (`item_id`) and conflict token (`updated_at`) in
 * their own columns, so the v2 payload is a positional array with only the
 * remaining fields. Watching timestamps are stored as sorted episode ranges
 * with base36 timestamps (repeated timestamps are inherited), tombstones shrink
 * to `[2, 0, addedAt]`, and cached TMDB dates are packed as UTC day numbers.
 *
 * Legacy rows written before v2 are full `Item` objects; the decoder accepts
 * both shapes so existing cloud data keeps working and self-heals on next push.
 * The client-side `Item` / IndexedDB / backup shapes are unchanged.
 */

const VERSION = 2;
const ABSENT = 0;

const STATUS_TO_CODE: Record<Status, string> = {
  watching: "w",
  planned: "p",
  completed: "c",
  dropped: "d",
};
const CODE_TO_STATUS: Record<string, Status> = {
  w: "watching",
  p: "planned",
  c: "completed",
  d: "dropped",
};

const TV_STATUS_TO_CODE: Record<string, string> = {
  "Returning Series": "r",
  Ended: "e",
  Canceled: "c",
  "In Production": "p",
  Planned: "l",
  Pilot: "o",
};
const CODE_TO_TV_STATUS: Record<string, string> = {
  r: "Returning Series",
  e: "Ended",
  c: "Canceled",
  p: "In Production",
  l: "Planned",
  o: "Pilot",
};

// Positional v2 payload:
// [0] version (2)
// [1] title, or 0 for a tombstone
// [2] poster (string | null)
// [3] backdrop (string | null | 0 = never fetched)
// [4] anime (1 | 0)
// [5] status code
// [6] folderId (string | 0)
// [7] watched (encoded string | raw object fallback | 0)
// [8] releaseDate (packed | string | null | 0 = undefined)
// [9] lastAirDate (packed | string | null | 0 = undefined)
// [10] tvStatus (code | raw string | 0 = undefined)
// [11] addedAt (base36)
// [12] refreshedAt (base36, optional)
// Tombstone: [2, 0, addedAt (base36)]

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function isFiniteNumber(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v);
}

function toFiniteNumber(v: unknown): number | undefined {
  if (typeof v === "number") return Number.isFinite(v) ? v : undefined;
  if (typeof v === "string" && v.trim()) {
    const n = Number(v);
    return Number.isFinite(n) ? n : undefined;
  }
  return undefined;
}

function parseItemId(id: string): { type: MediaType; tmdbId: number } | null {
  const m = /^(tv|movie)-(\d+)$/.exec(id);
  if (!m) return null;
  const tmdbId = Number(m[2]);
  if (!Number.isSafeInteger(tmdbId)) return null;
  return { type: m[1] as MediaType, tmdbId };
}

function encodeTime(n: number): string {
  return Number.isFinite(n) ? Math.trunc(n).toString(36) : "0";
}

function decodeTime(v: unknown): number | undefined {
  if (typeof v !== "string" || !/^[0-9a-z]+$/i.test(v)) return undefined;
  const n = parseInt(v, 36);
  return Number.isSafeInteger(n) && n >= 0 ? n : undefined;
}

function encodeDate(v: string | null | undefined): string | number | null {
  if (v === undefined) return ABSENT;
  if (v === null) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  if (!m) return v;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const ms = Date.UTC(y, mo - 1, d);
  const check = new Date(ms);
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d) return v;
  return "d" + Math.floor(ms / 86_400_000).toString(36);
}

function decodeDate(v: unknown): string | null | undefined {
  if (v === ABSENT) return undefined;
  if (v === null) return null;
  if (typeof v !== "string") return undefined;
  if (v.length > 1 && v[0] === "d") {
    const rest = v.slice(1);
    if (/^-?[0-9a-z]+$/i.test(rest)) {
      const day = parseInt(rest, 36);
      if (Number.isSafeInteger(day)) {
        const d = new Date(day * 86_400_000);
        if (!Number.isNaN(d.getTime())) {
          const y = String(d.getUTCFullYear()).padStart(4, "0");
          const mo = String(d.getUTCMonth() + 1).padStart(2, "0");
          const da = String(d.getUTCDate()).padStart(2, "0");
          return `${y}-${mo}-${da}`;
        }
      }
    }
  }
  return v;
}

function fallbackWatched(entries: [string, unknown][]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [key, ts] of entries) {
    if (isFiniteNumber(ts)) out[key] = ts;
  }
  return out;
}

function encodeWatched(item: Item): string | Record<string, number> | 0 {
  const entries = Object.entries(item.watched ?? {});
  if (!entries.length) return ABSENT;

  if (item.type === "movie") {
    if (entries.length !== 1 || entries[0][0] !== "m" || !isFiniteNumber(entries[0][1])) {
      return fallbackWatched(entries);
    }
    return "m" + encodeTime(entries[0][1]);
  }

  const list: { season: number; ep: number; ts: number }[] = [];
  const seen = new Set<string>();
  for (const [key, ts] of entries) {
    const m = /^(\d+)x(\d+)$/.exec(key);
    if (!m || !isFiniteNumber(ts) || !Number.isInteger(ts)) return fallbackWatched(entries);
    const season = Number(m[1]);
    const ep = Number(m[2]);
    if (!Number.isSafeInteger(season) || !Number.isSafeInteger(ep)) return fallbackWatched(entries);
    const canonical = `${season}x${ep}`;
    if (seen.has(canonical)) return fallbackWatched(entries);
    seen.add(canonical);
    list.push({ season, ep, ts });
  }
  list.sort((a, b) => a.season - b.season || a.ep - b.ep);

  const seasons: string[] = [];
  let prevTs: number | null = null;
  let i = 0;
  while (i < list.length) {
    const season = list[i].season;
    const tokens: string[] = [];
    while (i < list.length && list[i].season === season) {
      const start = list[i];
      let j = i;
      while (
        j + 1 < list.length &&
        list[j + 1].season === season &&
        list[j + 1].ep === list[j].ep + 1 &&
        list[j + 1].ts === start.ts
      ) {
        j++;
      }
      const endEp = list[j].ep;
      const range = start.ep === endEp ? String(start.ep) : `${start.ep}-${endEp}`;
      if (prevTs === start.ts) tokens.push(range);
      else {
        tokens.push(`${range}@${encodeTime(start.ts)}`);
        prevTs = start.ts;
      }
      i = j + 1;
    }
    seasons.push(`${season}:${tokens.join(",")}`);
  }
  return seasons.join(";");
}

function decodeWatched(v: unknown, type: MediaType): Record<string, number> {
  const out: Record<string, number> = {};
  if (v === ABSENT || v === null || v === undefined) return out;
  if (isRecord(v)) {
    for (const [key, ts] of Object.entries(v)) {
      if (isFiniteNumber(ts)) out[key] = ts;
    }
    return out;
  }
  if (typeof v !== "string" || !v) return out;

  if (type === "movie") {
    if (v[0] === "m") {
      const ts = decodeTime(v.slice(1));
      if (ts !== undefined) out.m = ts;
    }
    return out;
  }

  let lastTs: number | undefined;
  for (const seasonPart of v.split(";")) {
    if (!seasonPart) continue;
    const colon = seasonPart.indexOf(":");
    if (colon <= 0) continue;
    const season = Number(seasonPart.slice(0, colon));
    if (!Number.isSafeInteger(season) || season < 0) continue;
    for (const token of seasonPart.slice(colon + 1).split(",")) {
      if (!token) continue;
      const at = token.indexOf("@");
      const rangePart = at >= 0 ? token.slice(0, at) : token;
      if (at >= 0) {
        const parsed = decodeTime(token.slice(at + 1));
        if (parsed === undefined) continue;
        lastTs = parsed;
      }
      if (lastTs === undefined) continue;
      const dash = rangePart.indexOf("-");
      const startStr = dash >= 0 ? rangePart.slice(0, dash) : rangePart;
      const endStr = dash >= 0 ? rangePart.slice(dash + 1) : startStr;
      if (!/^\d+$/.test(startStr) || !/^\d+$/.test(endStr)) continue;
      const start = Number(startStr);
      const end = Number(endStr);
      if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || end < start || end - start > 5000) continue;
      for (let ep = start; ep <= end; ep++) out[`${season}x${ep}`] = lastTs;
    }
  }
  return out;
}

/** Encode an Item for storage in `tracked_items.data` (version 2 compact). */
export function encodeItemForCloud(item: Item): unknown {
  if (item.deleted) {
    return [VERSION, 0, encodeTime(isFiniteNumber(item.addedAt) ? item.addedAt : item.updatedAt)];
  }

  const payload: unknown[] = [
    VERSION,
    item.title,
    item.poster ?? null,
    item.backdrop === undefined ? ABSENT : item.backdrop,
    item.anime ? 1 : 0,
    STATUS_TO_CODE[item.status] ?? "p",
    item.folderId || ABSENT,
    encodeWatched(item),
    encodeDate(item.releaseDate),
    encodeDate(item.lastAirDate),
    item.tvStatus === undefined ? ABSENT : (TV_STATUS_TO_CODE[item.tvStatus] ?? item.tvStatus),
    encodeTime(isFiniteNumber(item.addedAt) ? item.addedAt : item.updatedAt),
  ];
  if (item.refreshedAt !== undefined && isFiniteNumber(item.refreshedAt)) {
    payload.push(encodeTime(item.refreshedAt));
  }
  return payload;
}

export interface CloudItemRow {
  item_id?: string | null;
  data: unknown;
  updated_at?: number | string | null;
}

function decodeCompactItem(rowItemId: string | null, rowUpdatedAt: number | undefined, arr: unknown[]): Item | null {
  if (arr.length < 2 || arr[0] !== VERSION || !rowItemId) return null;
  const parsed = parseItemId(rowItemId);
  if (!parsed || rowUpdatedAt === undefined) return null;

  // Tombstone: only id + timestamps matter; metadata is re-fetched if re-added.
  if (arr[1] === ABSENT) {
    const addedAt = decodeTime(arr[2]) ?? rowUpdatedAt;
    return {
      id: rowItemId,
      tmdbId: parsed.tmdbId,
      type: parsed.type,
      title: "",
      poster: null,
      anime: false,
      status: "planned",
      watched: {},
      addedAt,
      updatedAt: rowUpdatedAt,
      deleted: true,
    };
  }

  const title = arr[1];
  if (typeof title !== "string") return null;
  const poster = arr[2];
  if (poster !== null && typeof poster !== "string") return null;
  const backdropRaw = arr[3];
  if (backdropRaw !== ABSENT && backdropRaw !== null && typeof backdropRaw !== "string") return null;
  const backdrop = backdropRaw === ABSENT ? undefined : (backdropRaw as string | null);
  const statusRaw = arr[5];
  const status = typeof statusRaw === "string" ? (CODE_TO_STATUS[statusRaw] ?? "planned") : "planned";
  const folderRaw = arr[6];
  const folderId = typeof folderRaw === "string" && folderRaw ? folderRaw : undefined;
  const watched = decodeWatched(arr[7], parsed.type);
  const releaseDate = decodeDate(arr[8]);
  const lastAirDate = decodeDate(arr[9]);
  const tvStatusRaw = arr[10];
  let tvStatus: string | undefined;
  if (typeof tvStatusRaw === "string" && tvStatusRaw) {
    tvStatus = tvStatusRaw.length === 1 ? (CODE_TO_TV_STATUS[tvStatusRaw] ?? tvStatusRaw) : tvStatusRaw;
  }
  const addedAt = decodeTime(arr[11]) ?? rowUpdatedAt;
  const refreshedAt = decodeTime(arr[12]);

  const item: Item = {
    id: rowItemId,
    tmdbId: parsed.tmdbId,
    type: parsed.type,
    title,
    poster: poster ?? null,
    anime: arr[4] === 1 || arr[4] === true,
    status,
    watched,
    addedAt,
    updatedAt: rowUpdatedAt,
  };
  if (backdrop !== undefined) item.backdrop = backdrop;
  if (folderId !== undefined) item.folderId = folderId;
  if (releaseDate !== undefined) item.releaseDate = releaseDate;
  if (lastAirDate !== undefined) item.lastAirDate = lastAirDate;
  if (tvStatus !== undefined) item.tvStatus = tvStatus;
  if (refreshedAt !== undefined) item.refreshedAt = refreshedAt;
  return item;
}

function decodeLegacyItem(data: Record<string, unknown>, rowItemId: string | null, rowUpdatedAt: number | undefined): Item | null {
  const id = typeof data.id === "string" && data.id ? data.id : rowItemId;
  if (!id) return null;
  const updatedAt = toFiniteNumber(data.updatedAt) ?? rowUpdatedAt;
  if (updatedAt === undefined) return null;
  const item = { ...data, id } as unknown as Item;
  if (!isRecord(data.watched)) item.watched = {};
  if (typeof item.updatedAt !== "number" || !Number.isFinite(item.updatedAt)) item.updatedAt = updatedAt;
  if (typeof item.addedAt !== "number" || !Number.isFinite(item.addedAt)) item.addedAt = updatedAt;
  return item;
}

/** Decode `tracked_items.data` from either the compact v2 shape or legacy full Item JSON. */
export function decodeCloudItem(row: CloudItemRow): Item | null {
  const rowItemId = typeof row.item_id === "string" && row.item_id ? row.item_id : null;
  const rowUpdatedAt = toFiniteNumber(row.updated_at);
  if (Array.isArray(row.data)) return decodeCompactItem(rowItemId, rowUpdatedAt, row.data);
  if (isRecord(row.data)) return decodeLegacyItem(row.data, rowItemId, rowUpdatedAt);
  return null;
}
