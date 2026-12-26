import test from "node:test";
import assert from "node:assert/strict";
import { decodeCloudItem, encodeItemForCloud } from "./sync-codec";
import type { Item } from "./types";

const BASE_ITEM: Item = {
  id: "tv-1408",
  tmdbId: 1408,
  type: "tv",
  title: "House",
  poster: "/poster.jpg",
  backdrop: "/backdrop.jpg",
  anime: false,
  status: "watching",
  folderId: "f_anime",
  watched: {},
  releaseDate: "2004-11-16",
  lastAirDate: "2012-05-21",
  tvStatus: "Ended",
  addedAt: 1700000000123,
  updatedAt: 1700000000456,
  refreshedAt: 1700000000789,
};

test("compact codec round-trips a TV item with watched ranges and timestamps", () => {
  const item: Item = {
    ...BASE_ITEM,
    anime: true,
    watched: {
      "1x1": 1700000001000,
      "1x2": 1700000001000,
      "1x3": 1700000001000,
      "1x5": 1700000100001,
      "2x1": 1700000100001,
      "2x2": 1700000200002,
    },
  };
  const data = encodeItemForCloud(item);
  assert.ok(Array.isArray(data));
  const decoded = decodeCloudItem({ item_id: item.id, data, updated_at: item.updatedAt });
  assert.deepEqual(decoded, item);
});

test("compact codec round-trips movie and optional-field edge cases", () => {
  const movie: Item = {
    id: "movie-1234",
    tmdbId: 1234,
    type: "movie",
    title: "A Movie",
    poster: null,
    anime: false,
    status: "completed",
    watched: { m: 1700000001999 },
    addedAt: 1700000000000,
    updatedAt: 1700000002000,
  };
  const decodedMovie = decodeCloudItem({
    item_id: movie.id,
    data: encodeItemForCloud(movie),
    updated_at: movie.updatedAt,
  });
  assert.deepEqual(decodedMovie, movie);

  const { refreshedAt: _refreshedAt, ...withoutRefresh } = BASE_ITEM;
  const nullable: Item = {
    ...withoutRefresh,
    backdrop: null,
    releaseDate: null,
    lastAirDate: null,
  };
  const decodedNullable = decodeCloudItem({
    item_id: nullable.id,
    data: encodeItemForCloud(nullable),
    updated_at: nullable.updatedAt,
  });
  assert.deepEqual(decodedNullable, nullable);
});

test("compact tombstones drop metadata and decode safely", () => {
  const tombstone: Item = {
    ...BASE_ITEM,
    watched: {},
    deleted: true,
  };
  const data = encodeItemForCloud(tombstone);
  assert.deepEqual(data, [2, 0, Math.trunc(tombstone.addedAt).toString(36)]);
  const decoded = decodeCloudItem({ item_id: tombstone.id, data, updated_at: tombstone.updatedAt });
  assert.equal(decoded?.id, tombstone.id);
  assert.equal(decoded?.deleted, true);
  assert.equal(decoded?.addedAt, tombstone.addedAt);
  assert.equal(decoded?.updatedAt, tombstone.updatedAt);
  assert.deepEqual(decoded?.watched, {});
});

test("legacy full-item rows still decode", () => {
  const legacy: Item = { ...BASE_ITEM, watched: { "1x1": 1700000001000 } };
  const decoded = decodeCloudItem({ item_id: legacy.id, data: legacy, updated_at: legacy.updatedAt });
  assert.deepEqual(decoded, legacy);
});

test("unusual watched keys fall back to a raw map instead of losing data", () => {
  const item: Item = { ...BASE_ITEM, watched: { special: 1700000001000, "1x1": 1700000002000 } };
  const data = encodeItemForCloud(item);
  assert.ok(Array.isArray(data) && typeof data[7] === "object");
  const decoded = decodeCloudItem({ item_id: item.id, data, updated_at: item.updatedAt });
  assert.deepEqual(decoded, item);
});

test("compact payload is much smaller than the legacy item JSON", () => {
  const item: Item = {
    ...BASE_ITEM,
    watched: Object.fromEntries(
      Array.from({ length: 114 }, (_, i) => [`1x${i + 1}`, 1700000000000 + Math.floor(i / 10) * 100000]),
    ),
  };
  const legacyBytes = JSON.stringify(item).length;
  const compact = encodeItemForCloud(item);
  const compactBytes = JSON.stringify({ item_id: item.id, data: compact, updated_at: item.updatedAt }).length;
  assert.ok(compactBytes * 3 < legacyBytes, `expected >3x smaller, got ${compactBytes} vs ${legacyBytes}`);
});

test("malformed compact payloads are ignored", () => {
  assert.equal(decodeCloudItem({ item_id: "tv-1", data: [3, "x"], updated_at: 1 }), null);
  assert.equal(decodeCloudItem({ item_id: null, data: [2, "House"], updated_at: 1 }), null);
  assert.equal(decodeCloudItem({ item_id: "bad-id", data: [2, "House"], updated_at: 1 }), null);
  assert.equal(decodeCloudItem({ item_id: "tv-1", data: [2, "House"], updated_at: null }), null);
});
