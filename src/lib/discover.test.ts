import test from "node:test";
import assert from "node:assert/strict";
import {
  activeFilterCount,
  DEFAULT_DISCOVER_FILTERS,
  discoverCacheKey,
  discoverQuery,
  filtersActive,
  normalizeFilters,
  regionFromTag,
  tmdbDiscoverParams,
} from "./discover";
import {
  clearDiscoverHistory,
  describeDiscoverFilters,
  recordDiscoverFilters,
  removeDiscoverHistoryEntry,
  renameDiscoverHistoryEntry,
  restoreDiscoverHistoryEntries,
  toggleDiscoverHistoryStar,
  useDiscoverFilterHistory,
} from "./filter-history";

test("regionFromTag resolves explicit and maximized regions with US fallback", () => {
  assert.equal(regionFromTag("cs-CZ"), "CZ");
  assert.equal(regionFromTag("cs"), "CZ");
  assert.equal(regionFromTag("en-GB;q=0.9"), "GB");
  assert.equal(regionFromTag(""), "US");
  assert.equal(regionFromTag("not_a_locale!!"), "US");
});

test("normalizeFilters validates streaming providers and watchRegion safely", () => {
  const mixedWithProviders = normalizeFilters({
    ...DEFAULT_DISCOVER_FILTERS,
    genre: ["28"],
    providers: ["337", "8", "invalid", "../etc", "8"],
    watchRegion: "cz",
  });
  assert.deepEqual(mixedWithProviders.genre, []);
  assert.deepEqual(mixedWithProviders.providers, ["8", "337"]);
  assert.equal(mixedWithProviders.watchRegion, "CZ");
  assert.equal(activeFilterCount(mixedWithProviders), 1);
  assert.equal(filtersActive(mixedWithProviders), true);
  assert.deepEqual(discoverQuery(mixedWithProviders), {
    category: "discover",
    providers: "8,337",
    region: "CZ",
  });
  assert.equal(describeDiscoverFilters(mixedWithProviders), "Netflix / Disney Plus (CZ)");

  const regionOnly = normalizeFilters({
    ...DEFAULT_DISCOVER_FILTERS,
    watchRegion: "cz",
  });
  assert.equal(regionOnly.watchRegion, "CZ");
  // Watch region alone does not activate filtering or hide Browse category pills.
  assert.equal(activeFilterCount(regionOnly), 0);
  assert.equal(filtersActive(regionOnly), false);

  const normalized = normalizeFilters({
    ...DEFAULT_DISCOVER_FILTERS,
    type: "tv",
    providers: ["337", "8", "invalid", "../etc", "8"],
    watchRegion: "cz",
  });
  assert.deepEqual(normalized.providers, ["8", "337"]);
  assert.equal(normalized.watchRegion, "CZ");
  assert.equal(activeFilterCount(normalized), 2);
  assert.equal(filtersActive(normalized), true);

  const badRegion = normalizeFilters({
    ...DEFAULT_DISCOVER_FILTERS,
    type: "movie",
    watchRegion: "USA",
  });
  assert.equal(badRegion.watchRegion, "");
});

test("discoverCacheKey, discoverQuery, and tmdbDiscoverParams include watch providers and region", () => {
  const cz = normalizeFilters({
    ...DEFAULT_DISCOVER_FILTERS,
    type: "movie",
    providers: ["1899", "8"],
    watchRegion: "CZ",
  });
  const us = normalizeFilters({
    ...cz,
    watchRegion: "US",
  });
  assert.notEqual(discoverCacheKey(cz), discoverCacheKey(us));

  assert.deepEqual(discoverQuery(cz), {
    category: "discover",
    type: "movie",
    providers: "8,1899",
    region: "CZ",
  });

  const tmdb = tmdbDiscoverParams(cz, "US");
  assert.equal(tmdb.with_watch_providers, "8|1899");
  assert.equal(tmdb.watch_region, "CZ");

  const fallback = tmdbDiscoverParams(normalizeFilters({ ...cz, watchRegion: "" }), "SK");
  assert.equal(fallback.watch_region, "SK");

  const mixedMovie = tmdbDiscoverParams(
    normalizeFilters({ ...DEFAULT_DISCOVER_FILTERS, providers: ["8"], yearFrom: "2024" }),
    "US",
    "movie",
  );
  assert.equal(mixedMovie["primary_release_date.gte"], "2024-01-01");

  const mixedTv = tmdbDiscoverParams(
    normalizeFilters({ ...DEFAULT_DISCOVER_FILTERS, providers: ["8"], yearFrom: "2024" }),
    "US",
    "tv",
  );
  assert.equal(mixedTv["first_air_date.gte"], "2024-01-01");

  assert.equal(
    describeDiscoverFilters(cz),
    "Movies · Netflix / Max (CZ)",
  );
});

test("excluded genres normalize, map to TMDB without_genres, and persist in filter history", () => {
  const f = normalizeFilters({
    ...DEFAULT_DISCOVER_FILTERS,
    type: "movie",
    genre: ["35", "28", "28"],
    excludeGenre: ["27", "27", "bad-id"],
    sort: "rating",
  });
  assert.deepEqual(f.genre, ["28", "35"]);
  assert.deepEqual(f.excludeGenre, ["27"]);
  assert.equal(activeFilterCount(f), 2);
  assert.equal(filtersActive(f), true);
  assert.deepEqual(discoverQuery(f), {
    category: "discover",
    type: "movie",
    sort: "rating",
    genre: "28,35",
    excludeGenre: "27",
  });
  const params = tmdbDiscoverParams(f, "US");
  assert.equal(params.with_genres, "28,35");
  assert.equal(params.without_genres, "27");
  assert.equal(params.sort_by, "vote_average.desc");
  assert.equal(describeDiscoverFilters(f), "Movies · Top rated · Action + Comedy · Without Horror");

  const excludedOnly = normalizeFilters({
    ...DEFAULT_DISCOVER_FILTERS,
    type: "tv",
    excludeGenre: ["18", "16"],
  });
  assert.deepEqual(excludedOnly.genre, []);
  assert.deepEqual(excludedOnly.excludeGenre, ["16", "18"]);
  assert.equal(activeFilterCount(excludedOnly), 1);
  assert.equal(filtersActive(excludedOnly), true);
  assert.deepEqual(discoverQuery(excludedOnly), {
    category: "discover",
    type: "tv",
    excludeGenre: "16,18",
  });
  const excludedParams = tmdbDiscoverParams(excludedOnly, "US", "tv");
  assert.equal(excludedParams.with_genres, undefined);
  assert.equal(excludedParams.without_genres, "16,18");
  assert.notEqual(
    discoverCacheKey(excludedOnly),
    discoverCacheKey(normalizeFilters({ ...DEFAULT_DISCOVER_FILTERS, type: "tv" })),
  );
  assert.notEqual(
    discoverCacheKey(excludedOnly),
    discoverCacheKey(normalizeFilters({ ...DEFAULT_DISCOVER_FILTERS, type: "tv", genre: ["16"] })),
  );
  assert.equal(describeDiscoverFilters(excludedOnly), "TV series · Without Animation + Drama");

  const conflict = normalizeFilters({
    ...DEFAULT_DISCOVER_FILTERS,
    type: "tv",
    genre: ["35", "18"],
    excludeGenre: ["35"],
  });
  assert.deepEqual(conflict.genre, ["18"]);
  assert.deepEqual(conflict.excludeGenre, ["35"]);
  assert.deepEqual(
    normalizeFilters({ ...DEFAULT_DISCOVER_FILTERS, excludeGenre: ["18"] }).excludeGenre,
    [],
  );

  const key = discoverCacheKey(excludedOnly);
  recordDiscoverFilters(excludedOnly);
  const removed = removeDiscoverHistoryEntry(key);
  assert.ok(removed);
  assert.deepEqual(removed.filters.excludeGenre, ["16", "18"]);
  restoreDiscoverHistoryEntries([removed]);
  const removedAgain = removeDiscoverHistoryEntry(key);
  assert.ok(removedAgain);
  assert.deepEqual(removedAgain.filters.excludeGenre, ["16", "18"]);
});

test("filter history clear preserves starred entries and supports single-row edit/remove/restore", () => {
  // Exercise the in-memory store without a DOM by driving the module functions directly.
  const first = normalizeFilters({ ...DEFAULT_DISCOVER_FILTERS, type: "tv", minRating: 8 });
  const second = normalizeFilters({ ...DEFAULT_DISCOVER_FILTERS, type: "movie", minRating: 7 });
  const firstKey = discoverCacheKey(first);
  const secondKey = discoverCacheKey(second);

  recordDiscoverFilters(first);
  recordDiscoverFilters(second);
  toggleDiscoverHistoryStar(firstKey);
  renameDiscoverHistoryEntry(firstKey, "  Top TV Picks  ");

  const cleared = clearDiscoverHistory();
  assert.equal(cleared.length, 1);
  assert.equal(cleared[0].id, secondKey);

  // Restore unstarred entry, then remove a specific starred entry and verify undo restore.
  restoreDiscoverHistoryEntries(cleared);
  const removedStarred = removeDiscoverHistoryEntry(firstKey);
  assert.ok(removedStarred);
  assert.equal(removedStarred.label, "Top TV Picks");
  assert.equal(removedStarred.starred, true);

  restoreDiscoverHistoryEntries([removedStarred]);
  const clearedAgain = clearDiscoverHistory();
  assert.equal(clearedAgain.length, 1);
  assert.equal(clearedAgain[0].id, secondKey);

  // Clean up remaining starred entry for test isolation.
  assert.ok(removeDiscoverHistoryEntry(firstKey));
  assert.equal(typeof useDiscoverFilterHistory, "function");
});

test("sort filter normalizes, maps to TMDB params, and describes in history", () => {
  const pop = normalizeFilters({ ...DEFAULT_DISCOVER_FILTERS, providers: ["8"] });
  assert.equal(pop.sort, "popularity");
  assert.equal(activeFilterCount(pop), 1);
  assert.equal(discoverQuery(pop).sort, undefined);

  const rated = normalizeFilters({ ...DEFAULT_DISCOVER_FILTERS, providers: ["8"], sort: "rating" });
  assert.equal(rated.sort, "rating");
  assert.equal(activeFilterCount(rated), 2);
  assert.equal(discoverQuery(rated).sort, "rating");
  assert.notEqual(discoverCacheKey(pop), discoverCacheKey(rated));
  assert.equal(describeDiscoverFilters(rated), "Top rated · Netflix");

  const ratedParams = tmdbDiscoverParams(rated, "US", "movie");
  assert.equal(ratedParams.sort_by, "vote_average.desc");
  assert.equal(ratedParams["vote_count.gte"], "50");

  const newest = normalizeFilters({ ...DEFAULT_DISCOVER_FILTERS, providers: ["8"], sort: "newest" });
  const newestTv = tmdbDiscoverParams(newest, "US", "tv", "2026-12-08");
  assert.equal(newestTv.sort_by, "first_air_date.desc");
  assert.equal(newestTv["first_air_date.lte"], "2026-12-08");
  assert.equal(newestTv["vote_count.gte"], "1");

  const newestWithYear = tmdbDiscoverParams(
    normalizeFilters({ ...DEFAULT_DISCOVER_FILTERS, type: "movie", sort: "newest", yearTo: "2024" }),
    "US",
    "movie",
    "2026-12-08",
  );
  assert.equal(newestWithYear.sort_by, "primary_release_date.desc");
  assert.equal(newestWithYear["primary_release_date.lte"], "2024-12-31");
});
