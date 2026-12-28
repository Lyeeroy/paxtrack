import type { EpData, Item } from "./types";

export interface Ep {
  s: number;
  e: number;
  name: string;
  air: string | null;
  key: string;
}

export function todayStr(d = new Date()): string {
  const m = d.getMonth() + 1;
  const day = d.getDate();
  return `${d.getFullYear()}-${m < 10 ? "0" + m : m}-${day < 10 ? "0" + day : day}`;
}

// Timestamp counterpart of todayStr(): same local calendar day without
// allocating a Date (and padding strings) per watched event in hot loops.
const dayScratch = new Date();
export function localDay(ts: number): string {
  dayScratch.setTime(ts);
  const m = dayScratch.getMonth() + 1;
  const day = dayScratch.getDate();
  return `${dayScratch.getFullYear()}-${m < 10 ? "0" + m : m}-${day < 10 ? "0" + day : day}`;
}

export interface LocalDayWindow {
  day: string;
  start: number;
  end: number;
}

/**
 * Reuses the previous local-day string while `ts` stays inside the same
 * calendar day (sorted event logs, batch marks sharing a timestamp). Only a
 * day change touches Date getters and allocates day bounds.
 */
export function localDayInWindow(window: LocalDayWindow, ts: number): string {
  if (ts >= window.start && ts < window.end) return window.day;
  dayScratch.setTime(ts);
  const y = dayScratch.getFullYear();
  const m = dayScratch.getMonth();
  const d = dayScratch.getDate();
  const mm = m + 1;
  window.day = `${y}-${mm < 10 ? "0" + mm : mm}-${d < 10 ? "0" + d : d}`;
  window.start = new Date(y, m, d).getTime();
  window.end = new Date(y, m, d + 1).getTime();
  return window.day;
}

export function addDays(date: string, n: number): string {
  const y = Number(date.slice(0, 4));
  const m = Number(date.slice(5, 7));
  const d = Number(date.slice(8, 10));
  const dt = new Date(Date.UTC(y, m - 1, d + n));
  const mm = dt.getUTCMonth() + 1;
  const dd = dt.getUTCDate();
  return `${dt.getUTCFullYear()}-${mm < 10 ? "0" + mm : mm}-${dd < 10 ? "0" + dd : dd}`;
}

export function dayEpoch(date: string): number {
  const y = Number(date.slice(0, 4));
  const m = Number(date.slice(5, 7));
  const d = Number(date.slice(8, 10));
  return Date.UTC(y, m - 1, d);
}

export function parseLocalDate(date: string): Date {
  return new Date(
    Number(date.slice(0, 4)),
    Number(date.slice(5, 7)) - 1,
    Number(date.slice(8, 10)),
  );
}

const cache = new WeakMap<EpData, Ep[]>();

export function flatEps(data: EpData | undefined): Ep[] {
  if (!data) return [];
  let r = cache.get(data);
  if (!r) {
    r = [];
    for (const s of [...data.seasons].sort((a, b) => a.n - b.n)) {
      for (const ep of s.eps) r.push({ s: s.n, e: ep.e, name: ep.name, air: ep.air, key: `${s.n}x${ep.e}` });
    }
    cache.set(data, r);
  }
  return r;
}

export interface Stats {
  watched: number;
  aired: number;
  total: number;
  progress: number; // 0..1
  /** next aired, unwatched episode */
  next: Ep | null;
  /** last watched episode in broadcast order */
  lastWatched: Ep | null;
  /** next episode that has not aired yet */
  upcoming: Ep | null;
  /** number of aired and unwatched episodes */
  backlog: number;
}

/** Formats an episode key like "1x5" as "S1 E5". */
export function formatEpKey(key: string): string {
  return `S${key.replace("x", " E")}`;
}

export function formatEp(ep: { s: number; e: number }): string {
  return formatEpKey(`${ep.s}x${ep.e}`);
}

interface StatsCacheEntry {
  data: EpData | undefined;
  today: string;
  stats: Stats;
}

// Item and EpData objects are replaced (never mutated) on watched/metadata
// changes — saveTitle only bumps `refreshedAt` in place, which stats ignore —
// so an identity cache lets Library's sort/split/card passes share one scan.
const statsCache = new WeakMap<Item, StatsCacheEntry>();

export function statsFor(item: Item, data: EpData | undefined, today?: string): Stats {
  const day = today ?? todayStr();
  const cached = statsCache.get(item);
  if (cached && cached.data === data && cached.today === day) return cached.stats;

  let stats: Stats;
  if (item.type === "movie") {
    const w = item.watched.m ? 1 : 0;
    const released = !item.releaseDate || item.releaseDate <= day;
    stats = {
      watched: w,
      aired: released ? 1 : 0,
      total: 1,
      progress: w,
      next: null,
      lastWatched: null,
      upcoming: null,
      backlog: released && !w ? 1 : 0,
    };
  } else {
    const eps = flatEps(data);
    let last = -1;
    for (let i = eps.length - 1; i >= 0; i--) {
      const a = eps[i].air;
      if (a && a <= day) {
        last = i;
        break;
      }
    }
    let watched = 0;
    let next: Ep | null = null;
    let lastWatched: Ep | null = null;
    let backlog = 0;
    for (let i = 0; i < eps.length; i++) {
      const w = !!item.watched[eps[i].key];
      if (w) {
        watched++;
        lastWatched = eps[i];
      } else if (i <= last) {
        backlog++;
        if (!next) next = eps[i];
      }
    }
    let upcoming: Ep | null = null;
    for (let i = last + 1; i < eps.length; i++) {
      if (eps[i].air) {
        upcoming = eps[i];
        break;
      }
    }
    const aired = last + 1;
    const denom = aired > 0 ? aired : eps.length;
    stats = {
      watched,
      aired,
      total: eps.length,
      progress: denom ? Math.min(1, watched / denom) : 0,
      next,
      lastWatched,
      upcoming,
      backlog,
    };
  }
  statsCache.set(item, { data, today: day, stats });
  return stats;
}

export interface SeasonStats {
  n: number;
  watched: number;
  aired: number;
  total: number;
  done: boolean;
}

export function seasonStatsFor(
  item: Pick<Item, "watched">,
  data: EpData | undefined,
  today = todayStr(),
): SeasonStats[] {
  if (!data) return [];
  const out: SeasonStats[] = [];
  for (const s of [...data.seasons].sort((a, b) => a.n - b.n)) {
    if (!s.eps.length) continue;
    let watched = 0;
    let aired = 0;
    for (const ep of s.eps) {
      if (item.watched[`${s.n}x${ep.e}`]) watched++;
      if (ep.air && ep.air <= today) aired++;
    }
    const total = s.eps.length;
    out.push({ n: s.n, watched, aired, total, done: total > 0 && watched === total });
  }
  return out;
}

const SHORT_DATE_FMT = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });
const WEEKDAY_LONG_FMT = new Intl.DateTimeFormat(undefined, { weekday: "long" });

let relCacheToday = "";
const relCache = new Map<string, string>();

export function relDay(date: string, today = todayStr()): string {
  if (today !== relCacheToday) {
    relCacheToday = today;
    relCache.clear();
  }
  const cached = relCache.get(date);
  if (cached !== undefined) return cached;

  let label: string;
  if (date === today) {
    label = "Today";
  } else {
    const diff = Math.round((dayEpoch(date) - dayEpoch(today)) / 86400000);
    if (diff === 1) label = "Tomorrow";
    else if (diff === -1) label = "Yesterday";
    else {
      const d = parseLocalDate(date);
      label = diff > 0 && diff < 7 ? WEEKDAY_LONG_FMT.format(d) : SHORT_DATE_FMT.format(d);
    }
  }
  relCache.set(date, label);
  return label;
}
