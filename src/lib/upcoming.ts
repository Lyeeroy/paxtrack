import { addDays, flatEps, formatEp, relDay, todayStr } from "./episodes";
import { matchesTypeFilter } from "./library-filter";
import type { EpData, Item, TypeFilter } from "./types";

export interface FreshRow {
  item: Item;
  epKey: string;
  date: string;
  relDate: string;
  label: string;
  epName: string | null;
  count: number;
}

export interface SoonRow {
  item: Item;
  date: string;
  label: string;
  epName: string | null;
  sameDayCount: number;
}

export interface UpcomingGroup {
  date: string;
  relDate: string;
  daysUntil: number;
  rows: SoonRow[];
}

export interface UpcomingData {
  fresh: FreshRow[];
  groups: UpcomingGroup[];
  soonCount: number;
}

function dayEpoch(date: string): number {
  const [y, m, d] = date.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
}

export function diffDays(from: string, to: string): number {
  return Math.round((dayEpoch(to) - dayEpoch(from)) / 86_400_000);
}

export function buildUpcoming(
  items: Item[],
  eps: Record<string, EpData>,
  today = todayStr(),
): UpcomingData {
  const weekAgo = addDays(today, -7);
  const horizon = addDays(today, 90);
  const fresh: FreshRow[] = [];
  const soon: SoonRow[] = [];

  for (const it of items) {
    if (it.status !== "watching" && it.status !== "planned") continue;
    if (it.type === "movie") {
      const d = it.releaseDate;
      if (!d || it.watched.m) continue;
      if (d > today && d <= horizon) {
        soon.push({ item: it, date: d, label: "Movie release", epName: null, sameDayCount: 1 });
      } else if (d <= today && d >= weekAgo) {
        fresh.push({
          item: it,
          epKey: "m",
          date: d,
          relDate: relDay(d, today),
          label: "Out now",
          epName: null,
          count: 1,
        });
      }
      continue;
    }

    const list = flatEps(eps[it.id]);
    let firstFresh: (typeof list)[number] | null = null;
    let newestDate: string | null = null;
    let n = 0;
    let up: (typeof list)[number] | null = null;
    let upSameDay = 0;

    for (const e of list) {
      if (!e.air) continue;
      if (e.air > today) {
        if (!up && e.air <= horizon) {
          up = e;
          upSameDay = 1;
        } else if (up && e.air === up.air) {
          upSameDay++;
        }
      } else if (e.air >= weekAgo && !it.watched[e.key]) {
        if (!firstFresh) firstFresh = e;
        if (!newestDate || e.air > newestDate) newestDate = e.air;
        n++;
      }
    }

    if (firstFresh && newestDate) {
      fresh.push({
        item: it,
        epKey: firstFresh.key,
        date: newestDate,
        relDate: relDay(newestDate, today),
        label: formatEp(firstFresh) + (n > 1 ? ` +${n - 1} more` : ""),
        epName: n === 1 && firstFresh.name ? firstFresh.name : null,
        count: n,
      });
    }
    if (up?.air) {
      soon.push({
        item: it,
        date: up.air,
        label: formatEp(up),
        epName: upSameDay === 1 && up.name ? up.name : null,
        sameDayCount: upSameDay,
      });
    }
  }

  fresh.sort((a, b) => b.date.localeCompare(a.date));
  soon.sort((a, b) => a.date.localeCompare(b.date));

  const groups: UpcomingGroup[] = [];
  for (const r of soon) {
    const last = groups[groups.length - 1];
    if (last && last.date === r.date) last.rows.push(r);
    else {
      groups.push({
        date: r.date,
        relDate: relDay(r.date, today),
        daysUntil: diffDays(today, r.date),
        rows: [r],
      });
    }
  }

  return { fresh, groups, soonCount: soon.length };
}

function matchesUpcomingQuery(
  row: { item: Item; label: string; epName: string | null },
  q: string,
  typeFilter: TypeFilter,
): boolean {
  if (!matchesTypeFilter(row.item, typeFilter)) return false;
  if (!q) return true;
  return (
    row.item.title.toLowerCase().includes(q) ||
    row.label.toLowerCase().includes(q) ||
    (row.epName ? row.epName.toLowerCase().includes(q) : false)
  );
}

export function filterUpcoming(
  data: UpcomingData,
  query: string,
  typeFilter: TypeFilter,
): UpcomingData {
  const q = query.trim().toLowerCase();
  if (!q && typeFilter === "all") return data;

  const fresh = data.fresh.filter((row) => matchesUpcomingQuery(row, q, typeFilter));
  const groups: UpcomingGroup[] = [];
  let soonCount = 0;

  for (const g of data.groups) {
    const rows = g.rows.filter((row) => matchesUpcomingQuery(row, q, typeFilter));
    if (rows.length) {
      groups.push({ ...g, rows });
      soonCount += rows.length;
    }
  }

  return { fresh, groups, soonCount };
}
