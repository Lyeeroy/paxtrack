import test from "node:test";
import assert from "node:assert/strict";
import { getSnapshot, initStore } from "./store";

test("initStore resolves and marks store ready even when IndexedDB is unavailable", async () => {
  await initStore();
  const snap = getSnapshot();
  assert.equal(snap.ready, true);
  assert.ok(Array.isArray(snap.items));
});
