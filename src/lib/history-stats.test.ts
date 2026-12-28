import test from "node:test";
import assert from "node:assert/strict";
import { todayStr } from "./episodes";
import { buildWatchStats } from "./history-stats";
import type { EpData, Item } from "./types";

function makeItem(overrides: Partial<Item> & { id: string; title: string }): Item {
  return {
    tmdbId: 1,
    type: "tv",
    poster: null,
    anime: false,
    status: "watching",
    watched: {},
    addedAt: 1000,
    updatedAt: 1000,
    ...overrides,
  };
}

const NOON = 12;
function localTs(year: number, monthIndex: number, day: number, hour = NOON): number {
  return new Date(year, monthIndex, day, hour, 0, 0).getTime();
}

function makeFixture() {
  const now = localTs(2026, 11, 26, NOON);
  const day = (offset: number) => localTs(2026, 11, 26 + offset, NOON);

  const items: Item[] = [
    makeItem({
      id: "tv-1",
      title: "Alpha Show",
      watched: {
        "1x1": day(0),
        "1x2": day(-1),
        "1x3": day(-8),
        "1x4": day(-40),
      },
    }),
    makeItem({
      id: "tv-2",
      title: "Beta Anime",
      anime: true,
      watched: {
        "1x1": day(0),
        "1x2": day(-3),
        "1x3": day(-29),
      },
    }),
    makeItem({
      id: "movie-3",
      title: "Gamma Movie",
      type: "movie",
      watched: { m: day(-2) },
    }),
    makeItem({
      id: "movie-4",
      title: "Delta Future",
      type: "movie",
      watched: { m: day(2) },
    }),
  ];
  const eps: Record<string, EpData> = {};
  return { now, day, items, eps };
}

test("buildWatchStats aggregates 7d/30d/all ranges with type filters in one pass", () => {
  const { now, day, items, eps } = makeFixture();
  const today = todayStr(new Date(now));

  const week = buildWatchStats(items, eps, "all", "7d", now);
  assert.equal(week.totalAllTime, 9);
  assert.equal(week.uniqueTitlesAllTime, 4);
  assert.equal(week.firstWatchTs, day(-40));
  assert.equal(week.last7Count, 5);
  assert.equal(week.todayCount, 2);
  assert.equal(week.watchedToday, true);
  assert.equal(week.currentStreak, 4);
  assert.equal(week.bestStreak, 4);
  assert.equal(week.periodTotal, 5);
  assert.equal(week.periodEpisodes, 4);
  assert.equal(week.periodMovies, 1);
  assert.equal(week.periodTitles, 3);
  assert.equal(week.activeDays, 4);
  assert.equal(week.avgPerActiveDay, 5 / 4);
  assert.equal(week.peakDay?.day, today);
  assert.equal(week.peakDay?.count, 2);
  assert.equal(week.leadingEmpty, 0);
  assert.equal(week.series.length, 7);
  assert.deepEqual(
    week.series.map((b) => b.count),
    [0, 0, 0, 1, 1, 1, 2],
  );
  assert.equal(week.series[0].key, todayStr(new Date(day(-6))));
  assert.equal(week.series[6].key, today);
  assert.equal(week.series[6].isToday, true);
  assert.deepEqual(
    week.mediaBreakdown.map((row) => [row.kind, row.count, row.titles]),
    [
      ["anime", 2, 1],
      ["tv", 2, 1],
      ["movie", 1, 1],
    ],
  );
  assert.deepEqual(
    week.topTitles.map((t) => [t.item.id, t.count]),
    [
      ["tv-1", 2],
      ["tv-2", 2],
      ["movie-3", 1],
    ],
  );

  const month = buildWatchStats(items, eps, "all", "30d", now);
  assert.equal(month.periodTotal, 7);
  assert.equal(month.periodEpisodes, 6);
  assert.equal(month.periodMovies, 1);
  assert.equal(month.periodTitles, 3);
  assert.equal(month.activeDays, 6);
  assert.equal(month.avgPerActiveDay, 7 / 6);
  assert.equal(month.series.length, 30);
  const monthStart = new Date(day(-29));
  assert.equal(month.series[0].key, todayStr(monthStart));
  assert.equal(month.series[0].count, 1);
  assert.equal(month.series[29].key, today);
  assert.equal(month.series[29].count, 2);
  assert.equal(month.leadingEmpty, (monthStart.getDay() + 6) % 7);
  assert.deepEqual(
    month.mediaBreakdown.map((row) => row.count),
    [3, 3, 1],
  );
  assert.deepEqual(
    month.topTitles.map((t) => [t.item.id, t.count]),
    [
      ["tv-1", 3],
      ["tv-2", 3],
      ["movie-3", 1],
    ],
  );

  const all = buildWatchStats(items, eps, "all", "all", now);
  assert.equal(all.periodTotal, 9);
  assert.equal(all.periodEpisodes, 7);
  assert.equal(all.periodMovies, 2);
  assert.equal(all.periodTitles, 4);
  assert.equal(all.activeDays, 8);
  assert.equal(all.avgPerActiveDay, 9 / 8);
  assert.equal(all.series.length, 7);
  assert.equal(all.series.reduce((sum, b) => sum + b.count, 0), 9);
  const weekday = (ts: number) => (new Date(ts).getDay() + 6) % 7;
  const expectedWeekdays = [0, 0, 0, 0, 0, 0, 0];
  for (const ts of [day(0), day(-1), day(-8), day(-40), day(0), day(-3), day(-29), day(-2), day(2)]) {
    expectedWeekdays[weekday(ts)]++;
  }
  assert.deepEqual(
    all.series.map((b) => b.count),
    expectedWeekdays,
  );
  assert.equal(
    all.series.findIndex((b) => b.isToday),
    weekday(now),
  );
  assert.deepEqual(
    all.mediaBreakdown.map((row) => [row.kind, row.count, row.titles]),
    [
      ["anime", 3, 1],
      ["tv", 4, 1],
      ["movie", 2, 2],
    ],
  );
  assert.deepEqual(
    all.topTitles.map((t) => [t.item.id, t.count]).slice(0, 2),
    [
      ["tv-1", 4],
      ["tv-2", 3],
    ],
  );

  const tvOnly = buildWatchStats(items, eps, "tv", "30d", now);
  assert.equal(tvOnly.totalAllTime, 4);
  assert.equal(tvOnly.uniqueTitlesAllTime, 1);
  assert.equal(tvOnly.periodTotal, 3);
  assert.equal(tvOnly.periodEpisodes, 3);
  assert.equal(tvOnly.periodMovies, 0);
  assert.equal(tvOnly.series.length, 30);

  const animeOnly = buildWatchStats(items, eps, "anime", "all", now);
  assert.equal(animeOnly.totalAllTime, 3);
  assert.equal(animeOnly.periodTotal, 3);
  assert.equal(animeOnly.periodEpisodes, 3);
  assert.equal(animeOnly.mediaBreakdown.find((r) => r.kind === "anime")?.count, 3);

  const movieOnly = buildWatchStats(items, eps, "movie", "7d", now);
  assert.equal(movieOnly.totalAllTime, 2);
  assert.equal(movieOnly.uniqueTitlesAllTime, 2);
  assert.equal(movieOnly.periodTotal, 1);
  assert.equal(movieOnly.periodMovies, 1);
  assert.equal(movieOnly.periodEpisodes, 0);
});

test("buildWatchStats range boundaries include exactly 6/29 days back and exclude future events", () => {
  const now = localTs(2026, 11, 26, NOON);
  const ts = (offset: number) => localTs(2026, 11, 26 + offset, NOON);
  const item = makeItem({
    id: "tv-1",
    title: "Boundaries",
    watched: {
      "1x1": ts(0),
      "1x2": ts(-6),
      "1x3": ts(-7),
      "1x4": ts(-29),
      "1x5": ts(-30),
      "1x6": ts(1),
    },
  });

  assert.equal(buildWatchStats([item], {}, "all", "7d", now).periodTotal, 2);
  assert.equal(buildWatchStats([item], {}, "all", "30d", now).periodTotal, 4);
  const all = buildWatchStats([item], {}, "all", "all", now);
  assert.equal(all.periodTotal, 6);
  assert.equal(all.totalAllTime, 6);
});
