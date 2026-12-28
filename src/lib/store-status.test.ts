import test from "node:test";
import assert from "node:assert/strict";
import { todayStr } from "./episodes";
import { addItem, getSnapshot, restoreWatched, saveTitle, setStatus, toggleEpisode, unwatchKeys } from "./store";
import type { TitlePayload } from "./types";

function tvPayload(tmdbId: number, seasons: TitlePayload["seasons"]): TitlePayload {
  return {
    type: "tv",
    tmdbId,
    title: `Show ${tmdbId}`,
    poster: null,
    anime: false,
    status: "Returning Series",
    seasons,
  };
}

test("clicking Done on a returning series without marking all episodes stays completed across refreshes", () => {
  const today = todayStr();
  const item = addItem(
    { tmdbId: 9001, type: "tv", title: "Silo", year: "2023", poster: null, anime: false },
    "watching",
  );
  const payload = tvPayload(9001, [
    {
      n: 1,
      eps: [
        { e: 1, name: "Freedom Day", air: "2023-05-05" },
        { e: 2, name: "Holston's Pick", air: "2023-05-05" },
      ],
    },
  ]);

  // Initial load brings episode list while in Watching.
  saveTitle(item.id, payload, today);
  // User opens Silo and marks it Done without checking off every episode.
  setStatus(item.id, "completed");
  assert.equal(getSnapshot().items.find((i) => i.id === item.id)?.status, "completed");

  // Background refresh (hours later) runs saveTitle with the same returning series data.
  saveTitle(item.id, payload, today);
  assert.equal(getSnapshot().items.find((i) => i.id === item.id)?.status, "completed");
});

test("clicking Done before episodes finish loading stays completed after initial saveTitle", () => {
  const today = todayStr();
  const item = addItem(
    { tmdbId: 9002, type: "tv", title: "Silo Fresh", year: "2023", poster: null, anime: false },
    "watching",
  );
  setStatus(item.id, "completed");

  saveTitle(
    item.id,
    tvPayload(9002, [{ n: 1, eps: [{ e: 1, name: "Ep 1", air: "2023-05-05" }] }]),
    today,
  );
  assert.equal(getSnapshot().items.find((i) => i.id === item.id)?.status, "completed");
});

test("returning series with unaired future/TBA season stays completed when all aired episodes are watched", () => {
  const today = todayStr();
  const item = addItem(
    { tmdbId: 9003, type: "tv", title: "Silo S3 TBA", year: "2023", poster: null, anime: false },
    "watching",
  );
  const payload = tvPayload(9003, [
    { n: 1, eps: [{ e: 1, name: "Ep 1", air: "2023-05-05" }] },
    { n: 3, eps: [{ e: 1, name: "TBA", air: null }, { e: 2, name: "Future", air: "2099-01-01" }] },
  ]);

  saveTitle(item.id, payload, today);
  toggleEpisode(item.id, "1x1");
  setStatus(item.id, "completed");

  saveTitle(item.id, payload, today);
  assert.equal(getSnapshot().items.find((i) => i.id === item.id)?.status, "completed");
});

test("fully watched completed returning series picks back up to watching when a new episode actually airs later", () => {
  const today = todayStr();
  const item = addItem(
    { tmdbId: 9004, type: "tv", title: "Silo New Air", year: "2023", poster: null, anime: false },
    "watching",
  );
  saveTitle(
    item.id,
    tvPayload(9004, [{ n: 1, eps: [{ e: 1, name: "Ep 1", air: "2023-05-05" }] }]),
    today,
  );
  toggleEpisode(item.id, "1x1");
  setStatus(item.id, "completed");

  // Simulate a future date when Season 2 Episode 1 has newly aired.
  saveTitle(
    item.id,
    tvPayload(9004, [
      { n: 1, eps: [{ e: 1, name: "Ep 1", air: "2023-05-05" }] },
      { n: 2, eps: [{ e: 1, name: "The Engineer", air: "2099-05-01" }] },
    ]),
    "2099-05-02",
  );
  assert.equal(getSnapshot().items.find((i) => i.id === item.id)?.status, "watching");
});

test("unwatchKeys and restoreWatched preserve exact watch timestamps and prior status", () => {
  const today = todayStr();
  const item = addItem(
    { tmdbId: 9005, type: "tv", title: "Severance", year: "2022", poster: null, anime: false },
    "watching",
  );
  saveTitle(
    item.id,
    {
      ...tvPayload(9005, [
        {
          n: 1,
          eps: [
            { e: 1, name: "Good News About Hell", air: "2022-02-18" },
            { e: 2, name: "Half Loop", air: "2022-02-18" },
          ],
        },
      ]),
      status: "Ended",
    },
    today,
  );
  toggleEpisode(item.id, "1x1");
  toggleEpisode(item.id, "1x2");
  const afterMark = getSnapshot().items.find((i) => i.id === item.id)!;
  assert.equal(afterMark.status, "completed");
  const originalTs = afterMark.watched["1x2"];

  const undo = unwatchKeys(item.id, ["1x2"]);
  assert.ok(undo);
  assert.equal(undo.status, "completed");
  assert.equal(undo.removed["1x2"], originalTs);

  const afterUnwatch = getSnapshot().items.find((i) => i.id === item.id)!;
  assert.equal(afterUnwatch.watched["1x2"], undefined);
  assert.equal(afterUnwatch.status, "watching");

  restoreWatched(item.id, undo.removed, undo.status);
  const restored = getSnapshot().items.find((i) => i.id === item.id)!;
  assert.equal(restored.watched["1x2"], originalTs);
  assert.equal(restored.status, "completed");
});

test("saveTitle keeps item/episode identity and skips notifications when refresh data is unchanged", async () => {
  const today = todayStr();
  const item = addItem(
    { tmdbId: 9006, type: "tv", title: "Unchanged Show", year: "2023", poster: null, anime: false },
    "watching",
  );
  const payload = tvPayload(9006, [
    { n: 1, eps: [{ e: 1, name: "Ep 1", air: "2023-05-05" }] },
  ]);
  saveTitle(item.id, payload, today);
  const snap1 = getSnapshot();
  const eps1 = snap1.eps[item.id];
  const stored1 = snap1.items.find((i) => i.id === item.id)!;
  const refreshed1 = stored1.refreshedAt ?? 0;

  await new Promise((resolve) => setTimeout(resolve, 5));
  saveTitle(item.id, payload, today);
  const snap2 = getSnapshot();
  assert.equal(snap2, snap1);
  assert.equal(snap2.eps[item.id], eps1);
  assert.equal(snap2.items.find((i) => i.id === item.id), stored1);
  assert.ok(stored1.refreshedAt && stored1.refreshedAt > refreshed1);

  saveTitle(item.id, { ...payload, title: "Renamed Show" }, today);
  const snap3 = getSnapshot();
  assert.notEqual(snap3, snap1);
  assert.equal(snap3.eps[item.id], eps1);
  assert.equal(snap3.items.find((i) => i.id === item.id)?.title, "Renamed Show");

  saveTitle(
    item.id,
    tvPayload(9006, [
      {
        n: 1,
        eps: [
          { e: 1, name: "Ep 1", air: "2023-05-05" },
          { e: 2, name: "Ep 2", air: "2023-05-12" },
        ],
      },
    ]),
    today,
  );
  assert.notEqual(getSnapshot().eps[item.id], eps1);
});
