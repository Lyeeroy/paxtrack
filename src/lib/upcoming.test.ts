import test from "node:test";
import assert from "node:assert/strict";
import type { EpData, Item } from "./types";
import { buildUpcoming, diffDays, filterUpcoming } from "./upcoming";

function tvItem(id: string, status: Item["status"] = "watching", watched: Record<string, number> = {}): Item {
  return {
    id,
    tmdbId: Number(id.split("-")[1] ?? 1),
    type: "tv",
    title: `Show ${id}`,
    poster: null,
    anime: false,
    status,
    watched,
    addedAt: 1,
    updatedAt: 1,
  };
}

function movieItem(
  id: string,
  releaseDate: string,
  status: Item["status"] = "planned",
  watched: Record<string, number> = {},
): Item {
  return {
    id,
    tmdbId: Number(id.split("-")[1] ?? 2),
    type: "movie",
    title: `Movie ${id}`,
    poster: null,
    anime: false,
    status,
    watched,
    releaseDate,
    addedAt: 1,
    updatedAt: 1,
  };
}

test("buildUpcoming targets the earliest unwatched recent episode while sorting by the newest release date", () => {
  const today = "2026-12-03";
  const showA = tvItem("tv-1", "watching", { "1x1": 100 });
  const showB = tvItem("tv-2", "watching");
  const eps: Record<string, EpData> = {
    "tv-1": {
      id: "tv-1",
      seasons: [
        {
          n: 1,
          eps: [
            { e: 1, name: "Ep 1", air: "2026-11-20" },
            { e: 2, name: "Ep 2", air: "2026-11-29" },
            { e: 3, name: "Ep 3", air: "2026-12-02" },
            { e: 4, name: "Ep 4", air: "2026-12-10" },
          ],
        },
      ],
    },
    "tv-2": {
      id: "tv-2",
      seasons: [{ n: 1, eps: [{ e: 1, name: "Pilot", air: "2026-12-01" }] }],
    },
  };

  const { fresh, groups, soonCount } = buildUpcoming([showA, showB], eps, today);

  assert.equal(fresh.length, 2);
  assert.equal(fresh[0].item.id, "tv-1");
  assert.equal(fresh[0].epKey, "1x2");
  assert.equal(fresh[0].date, "2026-12-02");
  assert.equal(fresh[0].label, "S1 E2 +1 more");
  assert.equal(fresh[0].epName, null);

  assert.equal(fresh[1].item.id, "tv-2");
  assert.equal(fresh[1].epKey, "1x1");
  assert.equal(fresh[1].label, "S1 E1");
  assert.equal(fresh[1].epName, "Pilot");

  assert.equal(soonCount, 1);
  assert.equal(groups[0].daysUntil, 7);
  assert.deepEqual(
    groups.map((g) => ({ date: g.date, labels: g.rows.map((r) => `${r.item.id}:${r.label}`) })),
    [{ date: "2026-12-10", rows: undefined }].map((g) => ({
      date: g.date,
      labels: ["tv-1:S1 E4"],
    })),
  );
  assert.equal(groups[0].rows[0].epName, "Ep 4");
});

test("buildUpcoming includes recently released unwatched movies and groups future releases by date", () => {
  const today = "2026-12-03";
  const freshMovie = movieItem("movie-1", "2026-12-01");
  const watchedMovie = movieItem("movie-2", "2026-12-02", "completed", { m: 500 });
  const soonMovieA = movieItem("movie-3", "2026-12-05");
  const soonMovieB = movieItem("movie-4", "2026-12-05");
  const tooOldMovie = movieItem("movie-5", "2026-11-20");
  const droppedMovie = movieItem("movie-6", "2026-12-02", "dropped");

  const { fresh, groups } = buildUpcoming(
    [freshMovie, watchedMovie, soonMovieA, soonMovieB, tooOldMovie, droppedMovie],
    {},
    today,
  );

  assert.equal(fresh.length, 1);
  assert.equal(fresh[0].item.id, "movie-1");
  assert.equal(fresh[0].epKey, "m");
  assert.equal(fresh[0].label, "Out now");

  assert.equal(groups.length, 1);
  assert.equal(groups[0].date, "2026-12-05");
  assert.equal(groups[0].daysUntil, 2);
  assert.deepEqual(
    groups[0].rows.map((r) => r.item.id),
    ["movie-3", "movie-4"],
  );
});

test("buildUpcoming counts same-day future drops and filterUpcoming matches query and media type", () => {
  const today = "2026-12-03";
  const animeShow = { ...tvItem("tv-10", "watching"), title: "Frieren", anime: true };
  const liveShow = { ...tvItem("tv-11", "planned"), title: "Fallout" };
  const eps: Record<string, EpData> = {
    "tv-10": {
      id: "tv-10",
      seasons: [{ n: 1, eps: [{ e: 1, name: "New Horizon", air: "2026-12-02" }] }],
    },
    "tv-11": {
      id: "tv-11",
      seasons: [
        {
          n: 2,
          eps: [
            { e: 1, name: "The Wasteland", air: "2026-12-17" },
            { e: 2, name: "Vault 33", air: "2026-12-17" },
            { e: 3, name: "New Vegas", air: "2026-12-17" },
          ],
        },
      ],
    },
  };

  assert.equal(diffDays(today, "2026-12-17"), 14);
  const data = buildUpcoming([animeShow, liveShow], eps, today);
  assert.equal(data.groups[0].rows[0].sameDayCount, 3);
  assert.equal(data.groups[0].rows[0].epName, null);

  const animeOnly = filterUpcoming(data, "", "anime");
  assert.equal(animeOnly.fresh.length, 1);
  assert.equal(animeOnly.soonCount, 0);

  const byEpName = filterUpcoming(data, "horizon", "all");
  assert.equal(byEpName.fresh.length, 1);
  assert.equal(byEpName.fresh[0].item.id, "tv-10");

  const tvOnly = filterUpcoming(data, "fallout", "tv");
  assert.equal(tvOnly.fresh.length, 0);
  assert.equal(tvOnly.soonCount, 1);
});
