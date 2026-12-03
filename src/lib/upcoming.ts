import { addDays, flatEps, formatEp, todayStr } from "./episodes";
import type { EpData, Item } from "./types";

export interface FreshRow {
  item: Item;
  epKey: string;
  date: string;
  label: string;
}

export interface SoonRow {
  item: Item;
  date: string;
  label: string;
}

export interface UpcomingGroup {
  date: string;
  rows: SoonRow[];
}

export function buildUpcoming(
  items: Item[],
  eps: Record<string, EpData>,
  today = todayStr(),
): { fresh: FreshRow[]; groups: UpcomingGroup[] } {
  const weekAgo = addDays(today, -7);
  const horizon = addDays(today, 90);
  const fresh: FreshRow[] = [];
  const soon: SoonRow[] = [];

  for (const it of items) {
    if (it.status !== "watching" && it.status !== "planned") continue;
    if (it.type === "movie") {
      const d = it.releaseDate;
      if (!d || it.watched.m) continue;
      if (d > today && d <= horizon) soon.push({ item: it, date: d, label: "Movie release" });
      else if (d <= today && d >= weekAgo) fresh.push({ item: it, epKey: "m", date: d, label: "Out now" });
      continue;
    }

    const list = flatEps(eps[it.id]);
    let firstFresh: (typeof list)[number] | null = null;
    let newestDate: string | null = null;
    let n = 0;
    let up: (typeof list)[number] | null = null;

    for (const e of list) {
      if (!e.air) continue;
      if (e.air > today) {
        if (!up && e.air <= horizon) up = e;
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
        label: formatEp(firstFresh) + (n > 1 ? ` +${n - 1} more` : ""),
      });
    }
    if (up?.air) {
      soon.push({ item: it, date: up.air, label: formatEp(up) });
    }
  }

  fresh.sort((a, b) => b.date.localeCompare(a.date));
  soon.sort((a, b) => a.date.localeCompare(b.date));

  const groups: UpcomingGroup[] = [];
  for (const r of soon) {
    const last = groups[groups.length - 1];
    if (last && last.date === r.date) last.rows.push(r);
    else groups.push({ date: r.date, rows: [r] });
  }

  return { fresh, groups };
}
