import test from "node:test";
import assert from "node:assert/strict";
import { todayStr } from "./episodes";
import { buildHistory, countHistoryByDay, filterHistoryEntries, formatBatchLabel } from "./history";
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

test("formatBatchLabel formats contiguous, sparse, and cross-season episode ranges", () => {
  assert.equal(
    formatBatchLabel([
      { key: "1x1", ts: 1000 },
      { key: "1x2", ts: 1000 },
      { key: "1x3", ts: 1000 },
    ]),
    "S1 E1–E3 · 3 episodes",
  );
  assert.equal(
    formatBatchLabel([
      { key: "2x5", ts: 1000 },
      { key: "2x3", ts: 1000 },
    ]),
    "S2 E3, S2 E5 · 2 episodes",
  );
  assert.equal(
    formatBatchLabel([
      { key: "1x12", ts: 1000 },
      { key: "2x1", ts: 1000 },
      { key: "2x2", ts: 1000 },
    ]),
    "S1 E12–S2 E2 · 3 episodes",
  );
});

test("buildHistory collapses same-day rapid episode marks, keeps keys, and computes weekly/day totals", () => {
  const base = new Date(2026, 11, 5, 20, 0, 0).getTime();
  const prevDay = new Date(2026, 11, 4, 23, 59, 30).getTime();
  const oldTs = base - 10 * 86_400_000;

  const items: Item[] = [
    makeItem({
      id: "tv-1",
      title: "Frieren",
      anime: true,
      watched: {
        "1x1": prevDay,
        "1x2": base - 2000,
        "1x3": base - 1000,
        "1x4": base,
      },
    }),
    makeItem({
      id: "movie-2",
      title: "Dune",
      type: "movie",
      watched: { m: oldTs },
    }),
  ];

  const eps: Record<string, EpData> = {
    "tv-1": {
      id: "tv-1",
      seasons: [
        {
          n: 1,
          eps: [
            { e: 1, name: "The Journey's End", air: "2023-09-29" },
            { e: 2, name: "It Didn't Have to Be Magic", air: "2023-09-29" },
            { e: 3, name: "Killing Magic", air: "2023-09-29" },
            { e: 4, name: "The Land Where Souls Rest", air: "2023-09-29" },
          ],
        },
      ],
    },
  };

  const summary = buildHistory(items, eps, base + 1000);
  assert.equal(summary.total, 5);
  assert.equal(summary.week, 4);
  assert.equal(summary.entries.length, 3);

  const [todayBatch, yesterdaySingle, movieEntry] = summary.entries;
  assert.equal(todayBatch.label, "S1 E2–E4 · 3 episodes");
  assert.equal(todayBatch.count, 3);
  assert.deepEqual(
    todayBatch.keys.map((k) => k.key),
    ["1x4", "1x3", "1x2"],
  );
  assert.equal(todayBatch.day, todayStr(new Date(base)));

  assert.equal(yesterdaySingle.label, "S1 E1 · The Journey's End");
  assert.equal(yesterdaySingle.count, 1);

  assert.equal(movieEntry.label, "Movie");
  assert.equal(movieEntry.count, 1);

  const dayCounts = countHistoryByDay(summary.entries);
  assert.equal(dayCounts.get(todayBatch.day), 3);
  assert.equal(dayCounts.get(yesterdaySingle.day), 1);
  assert.equal(dayCounts.get(movieEntry.day), 1);
});

test("buildHistory resolves episode names per EpData identity", () => {
  const base = new Date(2026, 11, 5, 20, 0, 0).getTime();
  const items = [makeItem({ id: "tv-1", title: "Frieren", watched: { "1x1": base } })];
  const eps: Record<string, EpData> = {
    "tv-1": { id: "tv-1", seasons: [{ n: 1, eps: [{ e: 1, name: "Old Name", air: "2023-09-29" }] }] },
  };
  assert.equal(buildHistory(items, eps, base + 1000).entries[0].label, "S1 E1 · Old Name");
  assert.equal(buildHistory(items, eps, base + 2000).entries[0].label, "S1 E1 · Old Name");

  eps["tv-1"] = {
    id: "tv-1",
    seasons: [{ n: 1, eps: [{ e: 1, name: "New Name", air: "2023-09-29" }] }],
  };
  assert.equal(buildHistory(items, eps, base + 3000).entries[0].label, "S1 E1 · New Name");
});

test("filterHistoryEntries filters by title, episode label, and media type", () => {
  const base = new Date(2026, 11, 5, 18, 0, 0).getTime();
  const items: Item[] = [
    makeItem({ id: "tv-1", title: "Frieren", anime: true, watched: { "1x1": base } }),
    makeItem({ id: "tv-2", title: "Silo", type: "tv", watched: { "1x1": base - 100_000 } }),
    makeItem({ id: "movie-3", title: "Dune", type: "movie", watched: { m: base - 200_000 } }),
  ];
  const eps: Record<string, EpData> = {
    "tv-1": { id: "tv-1", seasons: [{ n: 1, eps: [{ e: 1, name: "Journey", air: "2023-09-29" }] }] },
    "tv-2": { id: "tv-2", seasons: [{ n: 1, eps: [{ e: 1, name: "Freedom Day", air: "2023-05-05" }] }] },
  };
  const { entries } = buildHistory(items, eps, base + 1000);

  assert.equal(filterHistoryEntries(entries, "", "all").length, 3);
  assert.deepEqual(
    filterHistoryEntries(entries, "", "anime").map((e) => e.id),
    ["tv-1"],
  );
  assert.deepEqual(
    filterHistoryEntries(entries, "freedom", "tv").map((e) => e.id),
    ["tv-2"],
  );
  assert.deepEqual(
    filterHistoryEntries(entries, "movie", "all").map((e) => e.id),
    ["movie-3"],
  );
});
