import test from "node:test";
import assert from "node:assert/strict";
import { addDays, localDay, localDayInWindow, relDay, seasonStatsFor, statsFor, todayStr } from "./episodes";
import type { EpData, Item } from "./types";

function makeShow(watched: Record<string, number> = {}): Item {
  return {
    id: "tv-1",
    tmdbId: 1,
    type: "tv",
    title: "Test Show",
    poster: null,
    anime: false,
    status: "watching",
    watched,
    addedAt: 1000,
    updatedAt: 1000,
  };
}

test("seasonStatsFor sorts seasons ascending, skips empty seasons, and tracks watched/aired/done", () => {
  const today = "2026-12-03";
  const data: EpData = {
    id: "tv-1",
    seasons: [
      {
        n: 2,
        eps: [
          { e: 1, name: "S2E1", air: "2026-12-01" },
          { e: 2, name: "S2E2", air: "2026-12-10" },
        ],
      },
      { n: 3, eps: [] },
      {
        n: 1,
        eps: [
          { e: 1, name: "S1E1", air: "2026-11-01" },
          { e: 2, name: "S1E2", air: "2026-11-08" },
        ],
      },
    ],
  };

  const item = makeShow({ "1x1": 10, "1x2": 20, "2x1": 30 });
  assert.deepEqual(seasonStatsFor(item, data, today), [
    { n: 1, watched: 2, aired: 2, total: 2, done: true },
    { n: 2, watched: 1, aired: 1, total: 2, done: false },
  ]);

  const stats = statsFor(item, data, today);
  assert.equal(stats.watched, 3);
  assert.equal(stats.aired, 3);
  assert.equal(stats.backlog, 0);
  assert.equal(stats.upcoming?.key, "2x2");
});

test("seasonStatsFor returns empty array when episode data is missing", () => {
  assert.deepEqual(seasonStatsFor(makeShow(), undefined, "2026-12-03"), []);
});

test("localDay matches todayStr(new Date(ts)) across local dates and DST boundaries", () => {
  const timestamps = [
    new Date(2026, 0, 1, 0, 0, 0, 0).getTime(),
    new Date(2026, 0, 1, 23, 59, 59, 999).getTime(),
    new Date(2026, 2, 8, 12, 0, 0).getTime(),
    new Date(2026, 10, 1, 12, 0, 0).getTime(),
    new Date(2026, 11, 26, 9, 30, 0).getTime(),
  ];
  for (const ts of timestamps) {
    assert.equal(localDay(ts), todayStr(new Date(ts)));
  }

  const window = { day: "", start: -Infinity, end: -Infinity };
  const shuffled = [...timestamps].reverse();
  for (const ts of [...timestamps, ...shuffled]) {
    assert.equal(localDayInWindow(window, ts), localDay(ts));
  }
});

test("addDays and relDay match the date-string reference across rollovers", () => {
  const referenceAddDays = (date: string, n: number) => {
    const [y, m, d] = date.split("-").map(Number);
    return todayStr(new Date(y, m - 1, d + n));
  };
  const referenceRelDay = (date: string, today: string) => {
    if (date === today) return "Today";
    if (date === referenceAddDays(today, 1)) return "Tomorrow";
    if (date === referenceAddDays(today, -1)) return "Yesterday";
    const [y, m, d] = date.split("-").map(Number);
    const diff = Math.round((new Date(y, m - 1, d).getTime() - new Date(today + "T00:00:00").getTime()) / 86400000);
    const label = new Date(y, m - 1, d).toLocaleDateString(undefined, { month: "short", day: "numeric" });
    if (diff > 0 && diff < 7) return new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: "long" });
    return label;
  };

  for (const today of ["2024-02-28", "2024-02-29", "2025-12-31", "2026-03-08", "2026-11-01"]) {
    for (const n of [-400, -31, -1, 0, 1, 28, 31, 366]) {
      assert.equal(addDays(today, n), referenceAddDays(today, n), `addDays(${today}, ${n})`);
    }
    for (let offset = -10; offset <= 10; offset++) {
      const date = referenceAddDays(today, offset);
      assert.equal(relDay(date, today), referenceRelDay(date, today), `relDay(${date}, ${today})`);
    }
    for (const offset of [45, 120]) {
      const date = referenceAddDays(today, offset);
      assert.equal(relDay(date, today), referenceRelDay(date, today), `relDay(${date}, ${today})`);
    }
  }
});

test("statsFor caches by item, episode data, and day identity", () => {
  const today = "2026-12-03";
  const data: EpData = {
    id: "tv-1",
    seasons: [
      {
        n: 1,
        eps: [
          { e: 1, name: "S1E1", air: "2026-11-01" },
          { e: 2, name: "S1E2", air: "2026-11-08" },
        ],
      },
    ],
  };
  const item = makeShow({ "1x1": 10 });
  const first = statsFor(item, data, today);
  assert.equal(statsFor(item, data, today), first);
  assert.notEqual(statsFor(item, data, "2026-12-04"), first);
  // Restoring the same day/data recomputes after the cache moved to another day.
  assert.notEqual(statsFor(item, data, today), first);

  const updated = makeShow({ "1x1": 10, "1x2": 20 });
  const updatedStats = statsFor(updated, data, today);
  assert.notEqual(updatedStats, first);
  assert.equal(updatedStats.watched, 2);
  assert.equal(updatedStats.backlog, 0);

  const changedData: EpData = {
    id: "tv-1",
    seasons: [
      {
        n: 1,
        eps: [
          { e: 1, name: "S1E1", air: "2026-11-01" },
          { e: 2, name: "S1E2", air: "2026-11-08" },
          { e: 3, name: "S1E3", air: "2026-12-01" },
        ],
      },
    ],
  };
  const changed = statsFor(item, changedData, today);
  assert.equal(changed.total, 3);
  assert.equal(statsFor(item, changedData, today), changed);
  assert.notEqual(statsFor(item, data, today), changed);
});
