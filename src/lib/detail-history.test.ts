import test from "node:test";
import assert from "node:assert/strict";
import type { Item } from "./types";
import {
  clonePreviewForHistory,
  createDetailHistoryController,
  type DetailHistoryState,
  type HistoryAdapter,
  type SnapshotState,
} from "./detail-history";

function createFakeBrowserHistory(initialState: unknown = null) {
  const entries: unknown[] = [initialState];
  let index = 0;
  const pendingPops: number[] = [];

  const adapter: HistoryAdapter = {
    getState: () => entries[index] ?? null,
    pushState: (state: DetailHistoryState) => {
      entries.splice(index + 1);
      entries.push(state);
      index = entries.length - 1;
    },
    replaceState: (state: DetailHistoryState | null) => {
      entries[index] = state;
    },
    go: (delta: number) => {
      pendingPops.push(delta);
    },
  };

  return {
    adapter,
    entries,
    getIndex: () => index,
    pendingPops,
    flushOnePop: (onPop: (st: unknown) => void) => {
      const delta = pendingPops.shift();
      assert.ok(delta !== undefined, "expected queued history.go()");
      index = Math.max(0, Math.min(entries.length - 1, index + delta));
      onPop(entries[index] ?? null);
    },
    userBrowserBack: (onPop: (st: unknown) => void) => {
      index = Math.max(0, index - 1);
      onPop(entries[index] ?? null);
    },
  };
}

test("rapid closeInfo followed by Detail Back before popstate settles cleanly to root", () => {
  const browser = createFakeBrowserHistory();
  let snap: SnapshotState = { detailId: null, previewItem: null, infoOpen: false, infoPage: "info" };
  const ctrl = createDetailHistoryController(browser.adapter, (next) => {
    snap = next;
  });
  ctrl.init();

  ctrl.open("tv:1");
  ctrl.openInfo();
  assert.equal(browser.getIndex(), 2);

  // Close InfoDrawer, then immediately tap Detail Back before first popstate arrives.
  ctrl.closeInfo();
  assert.equal(snap.detailId, "tv:1");
  assert.equal(snap.infoOpen, false);

  ctrl.close(false);
  assert.equal(snap.detailId, null);

  // First queued popstate lands on tv:1 — controller MUST keep unwinding to root instead of reopening tv:1.
  browser.flushOnePop((st) => ctrl.handlePopState(st));
  assert.equal(snap.detailId, null);

  // Second pop arrives at root; opening another show afterwards and pressing Back stays on root.
  browser.flushOnePop((st) => ctrl.handlePopState(st));
  assert.equal(browser.getIndex(), 0);

  ctrl.open("tv:2");
  assert.equal(browser.getIndex(), 1);
  browser.userBrowserBack((st) => ctrl.handlePopState(st));
  assert.equal(snap.detailId, null);
  assert.equal(browser.getIndex(), 0);
  ctrl.dispose();
});

test("closing Detail then immediately opening another title unwinds first and never strands old title", () => {
  const browser = createFakeBrowserHistory();
  let snap: SnapshotState = { detailId: null, previewItem: null, infoOpen: false, infoPage: "info" };
  const ctrl = createDetailHistoryController(browser.adapter, (next) => {
    snap = next;
  });
  ctrl.init();

  ctrl.open("tv:A");
  assert.equal(browser.getIndex(), 1);

  ctrl.close(false);
  assert.equal(snap.detailId, null);

  // User immediately taps Show B before popstate settles.
  ctrl.open("tv:B");
  assert.equal(snap.detailId, "tv:B");

  // Unwind completes at root -> controller immediately pushes tv:B without showing null or tv:A.
  browser.flushOnePop((st) => ctrl.handlePopState(st));
  assert.equal(snap.detailId, "tv:B");
  assert.equal(browser.getIndex(), 1);

  // Tapping Back on tv:B returns to root, never tv:A.
  ctrl.close(false);
  browser.flushOnePop((st) => ctrl.handlePopState(st));
  assert.equal(snap.detailId, null);
  assert.equal(browser.getIndex(), 0);
  ctrl.dispose();
});

test("opening a Similar title from InfoDrawer restores previous title + similar tab seamlessly on Back, and edge-back dismisses all", () => {
  const browser = createFakeBrowserHistory();
  const seen: SnapshotState[] = [];
  const ctrl = createDetailHistoryController(browser.adapter, (next) => {
    seen.push(next);
  });
  ctrl.init();

  ctrl.open("tv:A");
  ctrl.openInfo();
  ctrl.setInfoPage("similar");
  ctrl.open("tv:B");

  // Press Back in tv:B -> immediately switches straight to tv:A on 'similar' without null flash.
  seen.length = 0;
  ctrl.close(false);
  assert.equal(seen.length, 1);
  assert.equal(seen[0].detailId, "tv:A");
  assert.equal(seen[0].infoOpen, true);
  assert.equal(seen[0].infoPage, "similar");

  browser.flushOnePop((st) => ctrl.handlePopState(st));
  assert.equal(browser.getIndex(), 2);

  // Now open tv:C and edge-back (`dismissAll = true`) -> pops all 3 frames cleanly back to root.
  ctrl.open("tv:C");
  assert.equal(browser.getIndex(), 3);
  ctrl.close(true);
  browser.flushOnePop((st) => ctrl.handlePopState(st));
  assert.equal(browser.getIndex(), 0);
  assert.equal(seen[seen.length - 1].detailId, null);
  ctrl.dispose();
});

test("stale legacy detail history entry on boot is normalized", () => {
  const browser = createFakeBrowserHistory({ detail: "tv:old" });
  let snap: SnapshotState = { detailId: null, previewItem: null, infoOpen: false, infoPage: "info" };
  const ctrl = createDetailHistoryController(browser.adapter, (next) => {
    snap = next;
  });
  ctrl.init();
  assert.equal(browser.adapter.getState(), null);

  ctrl.open("tv:new");
  assert.equal(snap.detailId, "tv:new");
  browser.userBrowserBack((st) => ctrl.handlePopState(st));
  assert.equal(snap.detailId, null);
  ctrl.dispose();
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
