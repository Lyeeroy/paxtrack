import { addDays, localDay, parseLocalDate, relDay, statsFor, todayStr, type Stats } from "./episodes";
import { matchesTypeFilter } from "./library-filter";
import type { EpData, Item, TypeFilter } from "./types";

export type StatsRange = "7d" | "30d" | "all";

export interface ActivityBucket {
  key: string;
  label: string;
  shortLabel: string;
  dayNum?: number;
  count: number;
  isToday?: boolean;
}

export interface MediaBreakdownRow {
  kind: "anime" | "tv" | "movie";
  label: string;
  count: number;
  titles: number;
  share: number;
}

export interface TopWatchedTitle {
  item: Item;
  count: number;
  latestTs: number;
  stats: Stats;
}

export interface WatchStatsSummary {
  /** Lifetime counts within the active type filter. */
  totalAllTime: number;
  uniqueTitlesAllTime: number;
  currentStreak: number;
  bestStreak: number;
  watchedToday: boolean;
  todayCount: number;
  last7Count: number;
  firstWatchTs: number | null;

  /** Scoped to `range` ("7d" | "30d" | "all") and `typeFilter`. */
  range: StatsRange;
  periodTotal: number;
  periodEpisodes: number;
  periodMovies: number;
  periodTitles: number;
  activeDays: number;
  avgPerActiveDay: number;
  peakDay: { day: string; label: string; count: number } | null;
  series: ActivityBucket[];
  /** Leading empty cells before the first day in 30d Mon–Sun calendar grid. */
  leadingEmpty: number;
  mediaBreakdown: MediaBreakdownRow[];
  topTitles: TopWatchedTitle[];
}

const SHORT_DATE_FMT = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });
const FULL_DAY_FMT = new Intl.DateTimeFormat(undefined, {
  weekday: "short",
  month: "short",
  day: "numeric",
});
const WEEKDAY_SHORT_FMT = new Intl.DateTimeFormat(undefined, { weekday: "short" });

const MONDAY_FIRST_LABELS = (() => {
  // 2024-01-01 is a Monday; iterate Mon..Sun using local calendar dates.
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(2024, 0, 1 + i);
    return {
      short: WEEKDAY_SHORT_FMT.format(d),
      full: d.toLocaleDateString(undefined, { weekday: "long" }),
    };
  });
})();

/** 0 = Monday .. 6 = Sunday in local calendar time. */
function mondayFirstIndex(date: Date): number {
  return (date.getDay() + 6) % 7;
}

function formatShortDayLabel(day: string): string {
  return SHORT_DATE_FMT.format(parseLocalDate(day));
}

export function buildWatchStats(
  items: readonly Item[],
  eps: Record<string, EpData>,
  typeFilter: TypeFilter = "all",
  range: StatsRange = "30d",
  now = Date.now(),
): WatchStatsSummary {
  const todayDate = new Date(now);
  const today = todayStr(todayDate);
  const yesterday = addDays(today, -1);
  const last7Start = addDays(today, -6);

  const dayCounts = new Map<string, number>();
  const allTitles = new Set<string>();
  let totalAllTime = 0;
  let firstWatchTs: number | null = null;

  // Range-scoped aggregations happen in the same pass as lifetime counts.
  const minDay =
    range === "7d" ? last7Start : range === "30d" ? addDays(today, -29) : null;
  // For "all" every valid event is in period, so dayCounts doubles as the
  // period breakdown without a second per-event map update.
  const periodDayCounts = minDay ? new Map<string, number>() : dayCounts;
  const periodTitleAgg = new Map<
    string,
    { item: Item; count: number; latestTs: number }
  >();
  const kindCounts: Record<"anime" | "tv" | "movie", { count: number; titles: Set<string> }> = {
    anime: { count: 0, titles: new Set() },
    tv: { count: 0, titles: new Set() },
    movie: { count: 0, titles: new Set() },
  };

  let periodTotal = 0;
  let periodEpisodes = 0;
  let periodMovies = 0;

  for (const item of items) {
    if (!matchesTypeFilter(item, typeFilter)) continue;
    const kindEntry = kindCounts[item.anime ? "anime" : item.type];
    const watched = item.watched;
    let titleAdded = false;
    let itemPeriodCount = 0;
    let itemLatestTs = 0;
    for (const key in watched) {
      if (!Object.hasOwn(watched, key)) continue;
      const ts = watched[key];
      if (!Number.isFinite(ts) || ts <= 0) continue;
      const day = localDay(ts);
      totalAllTime++;
      if (!titleAdded) {
        allTitles.add(item.id);
        titleAdded = true;
      }
      dayCounts.set(day, (dayCounts.get(day) ?? 0) + 1);
      if (firstWatchTs === null || ts < firstWatchTs) firstWatchTs = ts;
      if (minDay && (day < minDay || day > today)) continue;

      periodTotal++;
      if (key === "m") periodMovies++;
      else periodEpisodes++;
      if (minDay) periodDayCounts.set(day, (periodDayCounts.get(day) ?? 0) + 1);
      itemPeriodCount++;
      if (ts > itemLatestTs) itemLatestTs = ts;
    }
    if (itemPeriodCount > 0) {
      kindEntry.count += itemPeriodCount;
      kindEntry.titles.add(item.id);
      const existing = periodTitleAgg.get(item.id);
      if (existing) {
        existing.count += itemPeriodCount;
        if (itemLatestTs > existing.latestTs) existing.latestTs = itemLatestTs;
      } else {
        periodTitleAgg.set(item.id, { item, count: itemPeriodCount, latestTs: itemLatestTs });
      }
    }
  }

  // Current streak stays alive if watched today or yesterday.
  const todayCount = dayCounts.get(today) ?? 0;
  const watchedToday = todayCount > 0;
  let last7Count = 0;
  for (const [day, count] of dayCounts) {
    if (day >= last7Start && day <= today) last7Count += count;
  }
  let currentStreak = 0;
  let cursor: string | null = watchedToday
    ? today
    : dayCounts.has(yesterday)
      ? yesterday
      : null;
  while (cursor && (dayCounts.get(cursor) ?? 0) > 0) {
    currentStreak++;
    cursor = addDays(cursor, -1);
  }

  // Best streak across all recorded active days.
  const sortedActiveDays = [...dayCounts.keys()].sort();
  let bestStreak = 0;
  let run = 0;
  for (let i = 0; i < sortedActiveDays.length; i++) {
    if (i === 0 || sortedActiveDays[i] === addDays(sortedActiveDays[i - 1], 1)) {
      run++;
    } else {
      run = 1;
    }
    if (run > bestStreak) bestStreak = run;
  }

  const activeDays = periodDayCounts.size;
  const avgPerActiveDay = activeDays > 0 ? periodTotal / activeDays : 0;

  let peakDay: { day: string; label: string; count: number } | null = null;
  for (const [day, count] of periodDayCounts.entries()) {
    if (!peakDay || count > peakDay.count || (count === peakDay.count && day > peakDay.day)) {
      peakDay = { day, label: formatShortDayLabel(day), count };
    }
  }

  // Range-specific activity series.
  let series: ActivityBucket[] = [];
  let leadingEmpty = 0;

  if (range === "all") {
    const weekdayCounts = [0, 0, 0, 0, 0, 0, 0];
    for (const [day, count] of dayCounts) {
      weekdayCounts[mondayFirstIndex(parseLocalDate(day))] += count;
    }
    const todayWeekday = mondayFirstIndex(todayDate);
    series = MONDAY_FIRST_LABELS.map((names, idx) => ({
      key: `wd-${idx}`,
      label: names.full,
      shortLabel: names.short,
      count: weekdayCounts[idx],
      isToday: idx === todayWeekday,
    }));
  } else if (range === "7d") {
    for (let offset = -6; offset <= 0; offset++) {
      const day = addDays(today, offset);
      const date = parseLocalDate(day);
      series.push({
        key: day,
        label:
          day === today || day === yesterday
            ? relDay(day, today)
            : FULL_DAY_FMT.format(date),
        shortLabel: offset === 0 ? "Today" : WEEKDAY_SHORT_FMT.format(date),
        dayNum: date.getDate(),
        count: periodDayCounts.get(day) ?? 0,
        isToday: offset === 0,
      });
    }
  } else if (range === "30d") {
    const startDay = addDays(today, -29);
    leadingEmpty = mondayFirstIndex(parseLocalDate(startDay));
    for (let offset = -29; offset <= 0; offset++) {
      const day = addDays(today, offset);
      const date = parseLocalDate(day);
      series.push({
        key: day,
        label:
          day === today || day === yesterday
            ? relDay(day, today)
            : FULL_DAY_FMT.format(date),
        shortLabel: SHORT_DATE_FMT.format(date),
        dayNum: date.getDate(),
        count: periodDayCounts.get(day) ?? 0,
        isToday: offset === 0,
      });
    }
  }

  const mediaBreakdown: MediaBreakdownRow[] = (
    [
      { kind: "anime", label: "Anime" },
      { kind: "tv", label: "TV" },
      { kind: "movie", label: "Movies" },
    ] as const
  ).map(({ kind, label }) => {
    const entry = kindCounts[kind];
    return {
      kind,
      label,
      count: entry.count,
      titles: entry.titles.size,
      share: periodTotal > 0 ? entry.count / periodTotal : 0,
    };
  });

  const topTitles: TopWatchedTitle[] = [...periodTitleAgg.values()]
    .sort(
      (a, b) =>
        b.count - a.count ||
        b.latestTs - a.latestTs ||
        a.item.title.localeCompare(b.item.title),
    )
    .slice(0, 5)
    .map((entry) => ({
      item: entry.item,
      count: entry.count,
      latestTs: entry.latestTs,
      stats: statsFor(entry.item, eps[entry.item.id], today),
    }));

  return {
    totalAllTime,
    uniqueTitlesAllTime: allTitles.size,
    currentStreak,
    bestStreak,
    watchedToday,
    todayCount,
    last7Count,
    firstWatchTs,
    range,
    periodTotal,
    periodEpisodes,
    periodMovies,
    periodTitles: periodTitleAgg.size,
    activeDays,
    avgPerActiveDay,
    peakDay,
    series,
    leadingEmpty,
    mediaBreakdown,
    topTitles,
  };
}
