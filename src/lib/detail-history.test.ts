import test from "node:test";
import assert from "node:assert/strict";
import type { Item } from "./types";
import {
  clearPendingHistoryBack,
  clonePreviewForHistory,
  createPendingHistoryBack,
  requestHistoryBack,
} from "./detail-history";

test("requestHistoryBack deduplicates concurrent back calls before popstate settles", () => {
  const pending = createPendingHistoryBack();
  const infoState = { detail: "tv:1", info: true };

  // First closeInfo pops once; second rapid closeInfo before popstate is suppressed.
  assert.equal(requestHistoryBack(pending, "info", infoState), true);
  assert.equal(requestHistoryBack(pending, "info", infoState), false);

  // Closing Detail while Info's pop is still settling (if sync removed the item)
  // may queue Detail's own pop once, and ignores a repeat Detail close.
  assert.equal(requestHistoryBack(pending, "detail", infoState), true);
  assert.equal(requestHistoryBack(pending, "detail", infoState), false);

  // popstate clears the pending locks for subsequent navigations.
  clearPendingHistoryBack(pending);
  assert.equal(requestHistoryBack(pending, "info", infoState), true);
  assert.equal(requestHistoryBack(pending, "detail", null), false);
});

test("clonePreviewForHistory returns an independent shallow-cloned Item", () => {
  const original: Item = {
    id: "tv:42",
    tmdbId: 42,
    type: "tv",
    anime: false,
    title: "Example",
    poster: null,
    status: "watching",
    addedAt: 100,
    updatedAt: 100,
    watched: { "1:1": 123 },
    preview: true,
  };

  const cloned = clonePreviewForHistory(original);
  assert.ok(cloned);
  assert.notEqual(cloned, original);
  assert.notEqual(cloned.watched, original.watched);
  assert.deepEqual(cloned, original);
  assert.equal(clonePreviewForHistory(undefined), undefined);
});
