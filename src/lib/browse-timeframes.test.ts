import test from "node:test";
import assert from "node:assert/strict";
import { normalizeTimeFrame, resolveBrowseEndpoint, timeFramesFor } from "./browse-timeframes";

test("timeFramesFor returns real TMDB options for non-discover categories only", () => {
  assert.deepEqual(timeFramesFor("discover"), []);
  assert.deepEqual(
    timeFramesFor("trending").map((t) => t.key),
    ["week", "day"],
  );
  assert.deepEqual(
    timeFramesFor("popular").map((t) => t.key),
    ["now", "week", "month", "year", "all"],
  );
  assert.deepEqual(
    timeFramesFor("top-rated").map((t) => t.key),
    ["all", "year", "month"],
  );
  assert.deepEqual(
    timeFramesFor("in-cinema").map((t) => t.key),
    ["now", "upcoming"],
  );
});

test("normalizeTimeFrame falls back safely on invalid values", () => {
  assert.equal(normalizeTimeFrame("trending", "day"), "day");
  assert.equal(normalizeTimeFrame("trending", "month"), "week");
  assert.equal(normalizeTimeFrame("popular", "bogus"), "now");
  assert.equal(normalizeTimeFrame("popular", "all"), "all");
  assert.equal(normalizeTimeFrame("in-cinema", "upcoming"), "upcoming");
});

test("resolveBrowseEndpoint maps categories and time frames to TMDB endpoints", () => {
  assert.equal(resolveBrowseEndpoint("trending", "day", "2026-11-30").path, "/trending/all/day");
  assert.equal(resolveBrowseEndpoint("trending", "week", "2026-11-30").path, "/trending/all/week");

  assert.equal(resolveBrowseEndpoint("popular", "now", "2026-11-30").path, "/movie/popular");
  const popAll = resolveBrowseEndpoint("popular", "all", "2026-11-30");
  assert.equal(popAll.path, "/discover/movie");
  assert.equal(popAll.params.sort_by, "popularity.desc");
  assert.equal(popAll.params["vote_count.gte"], "500");
  const popMonth = resolveBrowseEndpoint("popular", "month", "2026-11-30");
  assert.equal(popMonth.path, "/discover/movie");
  assert.equal(popMonth.params["primary_release_date.gte"], "2026-10-31");
  assert.equal(popMonth.params["primary_release_date.lte"], "2026-11-30");

  const topYear = resolveBrowseEndpoint("top-rated", "year", "2026-11-30");
  assert.equal(topYear.path, "/discover/movie");
  assert.equal(topYear.params.sort_by, "vote_average.desc");
  assert.equal(topYear.params["vote_count.gte"], "150");

  assert.equal(resolveBrowseEndpoint("in-cinema", "upcoming", "2026-11-30").path, "/movie/upcoming");
  assert.equal(resolveBrowseEndpoint("in-cinema", "now", "2026-11-30").path, "/movie/now_playing");
});
