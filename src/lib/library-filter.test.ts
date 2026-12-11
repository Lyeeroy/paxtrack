import test from "node:test";
import assert from "node:assert/strict";
import {
  countByFolder,
  countByStatus,
  filterByFolder,
  filterLibraryItems,
  formatLibraryCardSub,
  itemActivity,
  matchesTypeFilter,
  sortLibraryItems,
} from "./library-filter";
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

test("matchesTypeFilter separates anime from live-action tv and movies", () => {
  const anime = makeItem({ id: "tv-1", title: "Frieren", type: "tv", anime: true });
  const tv = makeItem({ id: "tv-2", title: "Silo", type: "tv", anime: false });
  const movie = makeItem({ id: "movie-3", title: "Dune", type: "movie", anime: false });
  const animeMovie = makeItem({ id: "movie-4", title: "Spirited Away", type: "movie", anime: true });

  assert.equal(matchesTypeFilter(anime, "all"), true);
  assert.equal(matchesTypeFilter(anime, "anime"), true);
  assert.equal(matchesTypeFilter(anime, "tv"), false);
  assert.equal(matchesTypeFilter(tv, "tv"), true);
  assert.equal(matchesTypeFilter(tv, "anime"), false);
  assert.equal(matchesTypeFilter(movie, "movie"), true);
  assert.equal(matchesTypeFilter(animeMovie, "anime"), true);
  assert.equal(matchesTypeFilter(animeMovie, "movie"), false);
});

test("filterLibraryItems matches trimmed case-insensitive queries and type filters", () => {
  const items = [
    makeItem({ id: "tv-1", title: "Frieren: Beyond Journey's End", type: "tv", anime: true }),
    makeItem({ id: "tv-2", title: "Silo", type: "tv", anime: false }),
    makeItem({ id: "movie-3", title: "Dune: Part Two", type: "movie", anime: false, status: "planned" }),
  ];

  assert.equal(filterLibraryItems(items, "  ", "all").length, 3);
  assert.deepEqual(
    filterLibraryItems(items, "  silo ", "all").map((i) => i.id),
    ["tv-2"],
  );
  assert.deepEqual(
    filterLibraryItems(items, "part", "movie").map((i) => i.id),
    ["movie-3"],
  );
  assert.deepEqual(
    filterLibraryItems(items, "silo", "anime").map((i) => i.id),
    [],
  );
});

test("countByStatus tallies items across all four statuses", () => {
  const items = [
    makeItem({ id: "tv-1", title: "A", status: "watching" }),
    makeItem({ id: "tv-2", title: "B", status: "watching" }),
    makeItem({ id: "movie-3", title: "C", type: "movie", status: "planned" }),
    makeItem({ id: "tv-4", title: "D", status: "completed" }),
  ];

  assert.deepEqual(countByStatus(items), {
    watching: 2,
    planned: 1,
    completed: 1,
    dropped: 0,
  });
});

test("sortLibraryItems prioritizes items with aired backlog then most recent activity", () => {
  const today = "2026-12-03";
  const caughtUpRecent = makeItem({
    id: "tv-1",
    title: "Caught Up",
    addedAt: 100,
    watched: { "1x1": 9000 },
  });
  const backlogOlder = makeItem({
    id: "tv-2",
    title: "Has Backlog Old",
    addedAt: 200,
    watched: { "1x1": 1000 },
  });
  const backlogNewer = makeItem({
    id: "tv-3",
    title: "Has Backlog New",
    addedAt: 300,
    watched: { "1x1": 5000 },
  });

  const eps: Record<string, EpData> = {
    "tv-1": { id: "tv-1", seasons: [{ n: 1, eps: [{ e: 1, name: "Ep 1", air: "2026-11-01" }] }] },
    "tv-2": {
      id: "tv-2",
      seasons: [
        {
          n: 1,
          eps: [
            { e: 1, name: "Ep 1", air: "2026-11-01" },
            { e: 2, name: "Ep 2", air: "2026-11-08" },
          ],
        },
      ],
    },
    "tv-3": {
      id: "tv-3",
      seasons: [
        {
          n: 1,
          eps: [
            { e: 1, name: "Ep 1", air: "2026-11-01" },
            { e: 2, name: "Ep 2", air: "2026-11-08" },
          ],
        },
      ],
    },
  };

  assert.equal(itemActivity(caughtUpRecent), 9000);
  assert.deepEqual(
    sortLibraryItems([caughtUpRecent, backlogOlder, backlogNewer], eps, today).map((i) => i.id),
    ["tv-3", "tv-2", "tv-1"],
  );
  assert.deepEqual(
    sortLibraryItems([caughtUpRecent, backlogOlder, backlogNewer], eps, today, "recent").map((i) => i.id),
    ["tv-1", "tv-3", "tv-2"],
  );
  assert.deepEqual(
    sortLibraryItems([caughtUpRecent, backlogOlder, backlogNewer], eps, today, "added").map((i) => i.id),
    ["tv-3", "tv-2", "tv-1"],
  );
  assert.deepEqual(
    sortLibraryItems([caughtUpRecent, backlogOlder, backlogNewer], eps, today, "title").map((i) => i.id),
    ["tv-1", "tv-3", "tv-2"],
  );
});

test("filterByFolder and countByFolder scope Library self-folder vs custom folders", () => {
  const folders = [
    { id: "f1", name: "Favorites" },
    { id: "f2", name: "Weekend" },
  ];
  const valid = new Set(folders.map((f) => f.id));
  const items = [
    makeItem({ id: "tv-1", title: "Root", status: "watching" }),
    makeItem({ id: "tv-2", title: "Fav Watching", status: "watching", folderId: "f1" }),
    makeItem({ id: "tv-3", title: "Fav Planned", status: "planned", folderId: "f1" }),
    makeItem({ id: "tv-4", title: "Orphaned", status: "watching", folderId: "missing" }),
  ];

  assert.deepEqual(
    filterByFolder(items, null, valid).map((i) => i.id),
    ["tv-1", "tv-4"],
  );
  assert.deepEqual(
    filterByFolder(items, "f1", valid).map((i) => i.id),
    ["tv-2", "tv-3"],
  );
  assert.deepEqual(countByFolder(items, folders, "watching"), { f1: 1, f2: 0 });
  assert.deepEqual(countByFolder(items, folders, "planned"), { f1: 1, f2: 0 });
});

test("formatLibraryCardSub formats next/last episodes with names, backlog counts, and movie states", () => {
  const today = "2026-12-03";
  const show = makeItem({ id: "tv-1", title: "Frieren", watched: { "1x1": 1000 } });
  const epData: EpData = {
    id: "tv-1",
    seasons: [
      {
        n: 1,
        eps: [
          { e: 1, name: "The Journey's End", air: "2026-11-01" },
          { e: 2, name: "It Didn't Have to Be Magic", air: "2026-11-08" },
          { e: 3, name: "Killing Magic", air: "2026-11-15" },
          { e: 4, name: "The Land Where Souls Rest", air: "2026-12-20" },
        ],
      },
    ],
  };

  assert.equal(formatLibraryCardSub(show, undefined, "next", today), "Loading episodes…");
  assert.equal(
    formatLibraryCardSub(show, epData, "next", today),
    "Next S1 E2 · 2 behind · It Didn't Have to Be Magic",
  );
  assert.equal(
    formatLibraryCardSub(show, epData, "last", today),
    "Last seen S1 E1 · 2 behind · The Journey's End",
  );

  const oneLeft = makeItem({ id: "tv-1", title: "Frieren", watched: { "1x1": 1000, "1x2": 2000 } });
  assert.equal(formatLibraryCardSub(oneLeft, epData, "next", today), "Next S1 E3 · Killing Magic");

  const caughtUp = makeItem({
    id: "tv-1",
    title: "Frieren",
    watched: { "1x1": 1000, "1x2": 2000, "1x3": 3000 },
  });
  assert.equal(formatLibraryCardSub(caughtUp, epData, "next", today), "S1 E4 · Dec 20");

  const movieUnwatched = makeItem({ id: "movie-1", title: "Dune", type: "movie", releaseDate: "2026-12-01" });
  const movieUpcoming = makeItem({ id: "movie-2", title: "Dune 3", type: "movie", releaseDate: "2026-12-10" });
  const movieWatched = makeItem({ id: "movie-3", title: "Arrival", type: "movie", watched: { m: 1000 } });
  assert.equal(formatLibraryCardSub(movieUnwatched, undefined, "next", today), "Not watched");
  assert.equal(formatLibraryCardSub(movieUpcoming, undefined, "next", today), "Releases Dec 10");
  assert.equal(formatLibraryCardSub(movieWatched, undefined, "next", today), "Watched");
});
