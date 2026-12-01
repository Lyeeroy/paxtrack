import test from "node:test";
import assert from "node:assert/strict";
import {
  normalizeBrowseMediaType,
  normalizeTimeFrame,
  resolveBrowseEndpoint,
  timeFramesFor,
} from "./browse-timeframes";

test("normalizeBrowseMediaType defaults to tv and accepts movie", () => {
  assert.equal(normalizeBrowseMediaType(undefined), "tv");
  assert.equal(normalizeBrowseMediaType(null), "tv");
  assert.equal(normalizeBrowseMediaType("bogus"), "tv");
  assert.equal(normalizeBrowseMediaType("tv"), "tv");
  assert.equal(normalizeBrowseMediaType("movie"), "movie");
});

test("timeFramesFor returns real TMDB options for non-discover categories only", () => {
  assert.deepEqual(timeFramesFor("discover", "movie"), []);
  assert.deepEqual(timeFramesFor("discover", "tv"), []);
  assert.deepEqual(
    timeFramesFor("trending", "tv").map((t) => t.key),
    ["week", "day"],
  );
  assert.deepEqual(
    timeFramesFor("popular", "movie").map((t) => t.key),
    ["now", "week", "month", "year", "all"],
  );
  assert.deepEqual(
    timeFramesFor("top-rated", "tv").map((t) => t.key),
    ["all", "year", "month"],
  );
  assert.deepEqual(
    timeFramesFor("in-cinema", "movie"),
    [
      { key: "now", label: "Now playing" },
      { key: "upcoming", label: "Coming soon" },
    ],
  );
  assert.deepEqual(
    timeFramesFor("in-cinema", "tv"),
    [
      { key: "now", label: "Airing today" },
      { key: "upcoming", label: "On the air" },
    ],
  );
});

test("normalizeTimeFrame falls back safely on invalid values", () => {
  assert.equal(normalizeTimeFrame("trending", "day"), "day");
  assert.equal(normalizeTimeFrame("trending", "month"), "week");
  assert.equal(normalizeTimeFrame("popular", "bogus"), "now");
  assert.equal(normalizeTimeFrame("popular", "all"), "all");
  assert.equal(normalizeTimeFrame("in-cinema", "upcoming"), "upcoming");
});

test("resolveBrowseEndpoint maps categories, time frames, and media types to TMDB endpoints", () => {
  assert.equal(resolveBrowseEndpoint("trending", "day", "tv", "2026-11-30").path, "/trending/tv/day");
  assert.equal(resolveBrowseEndpoint("trending", "week", "tv", "2026-11-30").path, "/trending/tv/week");
  assert.equal(resolveBrowseEndpoint("trending", "day", "movie", "2026-11-30").path, "/trending/movie/day");
  assert.equal(resolveBrowseEndpoint("trending", "week", "movie", "2026-11-30").path, "/trending/movie/week");

  assert.equal(resolveBrowseEndpoint("popular", "now", "movie", "2026-11-30").path, "/movie/popular");
  assert.equal(resolveBrowseEndpoint("popular", "now", "tv", "2026-11-30").path, "/tv/popular");

  const popAllTv = resolveBrowseEndpoint("popular", "all", "tv", "2026-11-30");
  assert.equal(popAllTv.path, "/discover/tv");
  assert.equal(popAllTv.params.sort_by, "popularity.desc");
  assert.equal(popAllTv.params["vote_count.gte"], "500");

  const popMonthMovie = resolveBrowseEndpoint("popular", "month", "movie", "2026-11-30");
  assert.equal(popMonthMovie.path, "/discover/movie");
  assert.equal(popMonthMovie.params["primary_release_date.gte"], "2026-10-31");
  assert.equal(popMonthMovie.params["primary_release_date.lte"], "2026-11-30");

  const popWeekTv = resolveBrowseEndpoint("popular", "week", "tv", "2026-11-30");
  assert.equal(popWeekTv.path, "/discover/tv");
  assert.equal(popWeekTv.params["first_air_date.gte"], "2026-11-23");
  assert.equal(popWeekTv.params["first_air_date.lte"], "2026-11-30");

  assert.equal(resolveBrowseEndpoint("top-rated", "all", "tv", "2026-11-30").path, "/tv/top_rated");
  assert.equal(resolveBrowseEndpoint("top-rated", "all", "movie", "2026-11-30").path, "/movie/top_rated");

  const topYearTv = resolveBrowseEndpoint("top-rated", "year", "tv", "2026-11-30");
  assert.equal(topYearTv.path, "/discover/tv");
  assert.equal(topYearTv.params.sort_by, "vote_average.desc");
  assert.equal(topYearTv.params["vote_count.gte"], "150");
  assert.equal(topYearTv.params["first_air_date.gte"], "2025-11-30");

  assert.equal(resolveBrowseEndpoint("in-cinema", "upcoming", "movie", "2026-11-30").path, "/movie/upcoming");
  assert.equal(resolveBrowseEndpoint("in-cinema", "now", "movie", "2026-11-30").path, "/movie/now_playing");
  assert.equal(resolveBrowseEndpoint("in-cinema", "upcoming", "tv", "2026-11-30").path, "/tv/on_the_air");
  assert.equal(resolveBrowseEndpoint("in-cinema", "now", "tv", "2026-11-30").path, "/tv/airing_today");
});
