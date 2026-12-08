import test from "node:test";
import assert from "node:assert/strict";
import {
  computePopularityScale,
  fetchMixedDiscoverPage,
  parseMixedCursor,
  type MixedStreamPage,
} from "./mixed-discover";
import type { MediaType } from "./types";

function makeTmdbItem(
  type: MediaType,
  id: number,
  opts: { pop: number; rating?: number; votes?: number; date?: string },
) {
  return {
    id,
    ...(type === "movie"
      ? { title: `Movie ${id}`, release_date: opts.date ?? "2025-01-01" }
      : { name: `Show ${id}`, first_air_date: opts.date ?? "2025-01-01" }),
    popularity: opts.pop,
    vote_average: opts.rating ?? 7.5,
    vote_count: opts.votes ?? 200,
    poster_path: null,
    genre_ids: [18],
    original_language: "en",
  };
}

test("mixed discover balances TV and Movies when TV raw popularity is inflated without alternating 1-by-1", async () => {
  // Realistic TMDB Netflix skew: TV raw popularity is ~2.5x higher than Movie popularity.
  const tvPage1 = [
    makeTmdbItem("tv", 1, { pop: 350, votes: 8000 }),
    makeTmdbItem("tv", 2, { pop: 290, votes: 400 }),
    makeTmdbItem("tv", 3, { pop: 240, votes: 12000 }),
    makeTmdbItem("tv", 4, { pop: 200, votes: 1500 }),
    makeTmdbItem("tv", 5, { pop: 180, votes: 6000 }),
    makeTmdbItem("tv", 6, { pop: 160, votes: 250 }),
    makeTmdbItem("tv", 7, { pop: 145, votes: 9000 }),
    makeTmdbItem("tv", 8, { pop: 130, votes: 3000 }),
    makeTmdbItem("tv", 9, { pop: 120, votes: 800 }),
    makeTmdbItem("tv", 10, { pop: 110, votes: 4500 }),
  ];
  const moviePage1 = [
    makeTmdbItem("movie", 101, { pop: 140, votes: 1500 }),
    makeTmdbItem("movie", 102, { pop: 115, votes: 15000 }),
    makeTmdbItem("movie", 103, { pop: 95, votes: 800 }),
    makeTmdbItem("movie", 104, { pop: 82, votes: 9000 }),
    makeTmdbItem("movie", 105, { pop: 74, votes: 22000 }),
    makeTmdbItem("movie", 106, { pop: 68, votes: 1200 }),
    makeTmdbItem("movie", 107, { pop: 62, votes: 5000 }),
    makeTmdbItem("movie", 108, { pop: 56, votes: 3500 }),
    makeTmdbItem("movie", 109, { pop: 52, votes: 18000 }),
    makeTmdbItem("movie", 110, { pop: 48, votes: 600 }),
  ];

  const page1 = await fetchMixedDiscoverPage({
    page: 1,
    sort: "popularity",
    maxPage: 500,
    fetchPage: async (type): Promise<MixedStreamPage> => ({
      results: type === "tv" ? tvPage1 : moviePage1,
      total_pages: 1,
    }),
  });

  const tvCount = page1.results.filter((r) => r.type === "tv").length;
  const movieCount = page1.results.filter((r) => r.type === "movie").length;
  assert.equal(tvCount, 10);
  assert.equal(movieCount, 10);

  // Verify it is NOT strictly alternating TV > Movie > TV > Movie.
  const types = page1.results.map((r) => r.type);
  const strictlyAlternating = types.every((t, i) => i === 0 || t !== types[i - 1]);
  assert.equal(strictlyAlternating, false);
});

test("mixed discover does not over-boost low-vote niche catalogs (e.g. TV-heavy anime platform)", async () => {
  const tvPage1 = [
    makeTmdbItem("tv", 1, { pop: 250, votes: 8000 }),
    makeTmdbItem("tv", 2, { pop: 190, votes: 5000 }),
    makeTmdbItem("tv", 3, { pop: 140, votes: 3200 }),
    makeTmdbItem("tv", 4, { pop: 110, votes: 1800 }),
  ];
  const moviePage1 = [
    makeTmdbItem("movie", 101, { pop: 20, votes: 12 }),
    makeTmdbItem("movie", 102, { pop: 15, votes: 8 }),
    makeTmdbItem("movie", 103, { pop: 12, votes: 5 }),
    makeTmdbItem("movie", 104, { pop: 10, votes: 4 }),
  ];

  assert.equal(computePopularityScale(tvPage1, moviePage1), 1);

  const page1 = await fetchMixedDiscoverPage({
    page: 1,
    sort: "popularity",
    maxPage: 500,
    fetchPage: async (type) => ({ results: type === "tv" ? tvPage1 : moviePage1, total_pages: 1 }),
  });

  // Top 4 should be the popular TV series, ahead of 4-12 vote OVAs.
  assert.deepEqual(
    page1.results.slice(0, 4).map((r) => r.type),
    ["tv", "tv", "tv", "tv"],
  );
});

test("mixed discover cursor preserves scale and paginates with zero duplicates or gaps", async () => {
  const tvPages: Record<number, ReturnType<typeof makeTmdbItem>[]> = {
    1: Array.from({ length: 20 }, (_, i) =>
      makeTmdbItem("tv", i + 1, { pop: 320 - i * 10, votes: 1000 + (i % 5) * 2500 }),
    ),
    2: Array.from({ length: 10 }, (_, i) =>
      makeTmdbItem("tv", i + 21, { pop: 110 - i * 5, votes: 500 + (i % 3) * 1000 }),
    ),
  };
  const moviePages: Record<number, ReturnType<typeof makeTmdbItem>[]> = {
    1: Array.from({ length: 20 }, (_, i) =>
      makeTmdbItem("movie", i + 101, { pop: 140 - i * 4, votes: 1200 + (i % 4) * 3500 }),
    ),
    2: Array.from({ length: 5 }, (_, i) =>
      makeTmdbItem("movie", i + 121, { pop: 50 - i * 5, votes: 400 + (i % 2) * 900 }),
    ),
  };

  const fetchPage = async (type: MediaType, p: number): Promise<MixedStreamPage> => {
    const map = type === "tv" ? tvPages : moviePages;
    return { results: map[p] ?? [], total_pages: 2 };
  };

  const p1 = await fetchMixedDiscoverPage({ page: 1, sort: "popularity", maxPage: 500, fetchPage });
  assert.equal(p1.results.length, 20);
  assert.ok(p1.nextCursor);
  // First 20 items should have balanced representation of both TV and Movies.
  const p1Movies = p1.results.filter((r) => r.type === "movie").length;
  assert.ok(p1Movies >= 6 && p1Movies <= 14, `expected balanced movies on page 1, got ${p1Movies}`);

  const p2 = await fetchMixedDiscoverPage({
    page: 2,
    rawCursor: p1.nextCursor,
    sort: "popularity",
    maxPage: 500,
    fetchPage,
  });
  assert.equal(p2.results.length, 20);
  assert.ok(p2.nextCursor);

  const p3 = await fetchMixedDiscoverPage({
    page: 3,
    rawCursor: p2.nextCursor,
    sort: "popularity",
    maxPage: 500,
    fetchPage,
  });
  assert.equal(p3.results.length, 15);
  assert.equal(p3.nextCursor, null);
  assert.equal(p3.totalPages, 3);

  const allIds = [...p1.results, ...p2.results, ...p3.results].map((r) => `${r.type}-${r.tmdbId}`);
  assert.equal(allIds.length, 55);
  assert.equal(new Set(allIds).size, 55);
});

test("mixed discover supports rating and newest sort orders", async () => {
  const tv = [
    makeTmdbItem("tv", 1, { pop: 100, rating: 9.1, votes: 500, date: "2024-02-01" }),
    makeTmdbItem("tv", 2, { pop: 200, rating: 7.4, votes: 300, date: "2026-06-01" }),
  ];
  const movies = [
    makeTmdbItem("movie", 10, { pop: 150, rating: 8.6, votes: 400, date: "2025-11-15" }),
    makeTmdbItem("movie", 11, { pop: 50, rating: 8.6, votes: 900, date: "2023-05-10" }),
  ];

  const byRating = await fetchMixedDiscoverPage({
    page: 1,
    sort: "rating",
    maxPage: 500,
    fetchPage: async (type) => ({ results: type === "tv" ? tv : movies, total_pages: 1 }),
  });
  assert.deepEqual(
    byRating.results.map((r) => `${r.type}-${r.tmdbId}`),
    ["tv-1", "movie-11", "movie-10", "tv-2"],
  );

  const byNewest = await fetchMixedDiscoverPage({
    page: 1,
    sort: "newest",
    maxPage: 500,
    fetchPage: async (type) => ({
      results: type === "tv" ? [tv[1], tv[0]] : [movies[0], movies[1]],
      total_pages: 1,
    }),
  });
  assert.deepEqual(
    byNewest.results.map((r) => `${r.type}-${r.tmdbId}`),
    ["tv-2", "movie-10", "tv-1", "movie-11"],
  );
});

test("parseMixedCursor safely parses optional scale and falls back on invalid cursors", () => {
  assert.deepEqual(parseMixedCursor(null, 3, 500), {
    tvPage: 3,
    tvIdx: 0,
    moviePage: 3,
    movieIdx: 0,
    scale: null,
  });
  assert.deepEqual(parseMixedCursor("bad-cursor", 2, 500), {
    tvPage: 2,
    tvIdx: 0,
    moviePage: 2,
    movieIdx: 0,
    scale: null,
  });
  assert.deepEqual(parseMixedCursor("0:0,4:12,2.25", 2, 500), {
    tvPage: 0,
    tvIdx: 0,
    moviePage: 4,
    movieIdx: 12,
    scale: 2.25,
  });
});
