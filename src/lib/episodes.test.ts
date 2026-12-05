import test from "node:test";
import assert from "node:assert/strict";
import { seasonStatsFor, statsFor } from "./episodes";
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
