import test from "node:test";
import assert from "node:assert/strict";
import { todayStr } from "./episodes";
import { addItem, getSnapshot, saveTitle, setStatus, toggleEpisode } from "./store";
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
