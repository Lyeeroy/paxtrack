import { flatEps, formatEpKey, localDayInWindow, type LocalDayWindow } from "./episodes";
import { matchesTypeFilter } from "./library-filter";
import type { EpData, Item, MediaType, TypeFilter } from "./types";

export const HISTORY_BATCH_WINDOW_MS = 90_000;

// Formatted episode labels per EpData; survives rebuilds until the episode list
// itself is replaced (saveTitle keeps the previous object when unchanged).
const labelCaches = new WeakMap<EpData, Map<string, string>>();
function episodeLabel(data: EpData | undefined, key: string): string {
  if (!data) return formatEpKey(key);
  let labels = labelCaches.get(data);
  if (!labels) {
    labels = new Map();
    for (const ep of flatEps(data)) {
      const epLabel = formatEpKey(ep.key);
      labels.set(ep.key, ep.name ? `${epLabel} · ${ep.name}` : epLabel);
    }
    labelCaches.set(data, labels);
  }
  return labels.get(key) ?? formatEpKey(key);
}

export interface HistoryWatchedKey {
  key: string;
  ts: number;
}

export interface HistoryEntry {
  uid: string;
  id: string;
  title: string;
  poster: string | null;
  type: MediaType;
  anime: boolean;
  ts: number;
  day: string;
  label: string;
  count: number;
  keys: HistoryWatchedKey[];
}

export interface HistorySummary {
  entries: HistoryEntry[];
  total: number;
  week: number;
}

interface RawWatch {
  it: Item;
  key: string;
  ts: number;
}

function parseEpKey(key: string): { s: number; e: number } | null {
  const sep = key.indexOf("x");
  if (sep <= 0) return null;
  const s = Number(key.slice(0, sep));
  const e = Number(key.slice(sep + 1));
  if (!Number.isFinite(s) || !Number.isFinite(e)) return null;
  return { s, e };
}

export function formatBatchLabel(keys: readonly HistoryWatchedKey[]): string {
  const parsed = keys
    .map((k) => ({ key: k.key, parsed: parseEpKey(k.key) }))
    .filter((entry): entry is { key: string; parsed: { s: number; e: number } } => entry.parsed !== null);

  if (parsed.length !== keys.length || parsed.length < 2) {
    return `${keys.length} episodes`;
  }

  parsed.sort((a, b) => a.parsed.s - b.parsed.s || a.parsed.e - b.parsed.e);
  const first = parsed[0].parsed;
  const last = parsed[parsed.length - 1].parsed;
  const sameSeason = first.s === last.s;
  const contiguousSameSeason =
    sameSeason &&
    parsed.every((entry, idx) => idx === 0 || entry.parsed.e === parsed[idx - 1].parsed.e + 1);

  if (contiguousSameSeason) {
    return `S${first.s} E${first.e}–E${last.e} · ${keys.length} episodes`;
  }
  if (parsed.length === 2) {
    return `${formatEpKey(parsed[0].key)}, ${formatEpKey(parsed[1].key)} · 2 episodes`;
  }
  if (sameSeason) {
    return `S${first.s} E${first.e}–E${last.e} · ${keys.length} episodes`;
  }
  return `${formatEpKey(parsed[0].key)}–${formatEpKey(parsed[parsed.length - 1].key)} · ${keys.length} episodes`;
}

export function buildHistory(
  items: readonly Item[],
  eps: Record<string, EpData>,
  now = Date.now(),
): HistorySummary {
  const raw: RawWatch[] = [];
  const weekAgo = now - 7 * 86_400_000;
  let week = 0;

  for (const it of items) {
    const watched = it.watched;
    for (const key in watched) {
      if (!Object.hasOwn(watched, key)) continue;
      const ts = watched[key];
      raw.push({ it, key, ts });
      if (ts > weekAgo) week++;
    }
  }
  raw.sort((a, b) => b.ts - a.ts);

  const out: HistoryEntry[] = [];
  const dayWindow: LocalDayWindow = { day: "", start: -Infinity, end: -Infinity };

  let prevTs = 0;
  for (const r of raw) {
    const day = localDayInWindow(dayWindow, r.ts);
    const last = out[out.length - 1];
    // Collapse consecutive episode marks for the same title within 90s on the
    // same local calendar day so midnight boundaries stay intact.
    if (
      last &&
      last.id === r.it.id &&
      last.day === day &&
      r.key !== "m" &&
      last.keys[0]?.key !== "m" &&
      prevTs - r.ts < HISTORY_BATCH_WINDOW_MS
    ) {
      last.keys.push({ key: r.key, ts: r.ts });
      last.count = last.keys.length;
      last.label = formatBatchLabel(last.keys);
      prevTs = r.ts;
      continue;
    }

    out.push({
      uid: `${r.it.id}:${r.ts}:${r.key}`,
      id: r.it.id,
      title: r.it.title,
      poster: r.it.poster,
      type: r.it.type,
      anime: r.it.anime,
      ts: r.ts,
      day,
      label: r.key === "m" ? "Movie" : episodeLabel(eps[r.it.id], r.key),
      count: 1,
      keys: [{ key: r.key, ts: r.ts }],
    });
    prevTs = r.ts;
  }

  return { entries: out, total: raw.length, week };
}

export function filterHistoryEntries(
  entries: readonly HistoryEntry[],
  query: string,
  typeFilter: TypeFilter,
): HistoryEntry[] {
  const q = query.trim().toLowerCase();
  if (!q && typeFilter === "all") return entries as HistoryEntry[];
  return entries.filter(
    (entry) =>
      matchesTypeFilter(entry, typeFilter) &&
      (!q ||
        entry.title.toLowerCase().includes(q) ||
        entry.label.toLowerCase().includes(q)),
  );
}

export function countHistoryByDay(entries: readonly HistoryEntry[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const entry of entries) {
    counts.set(entry.day, (counts.get(entry.day) ?? 0) + entry.count);
  }
  return counts;
}
