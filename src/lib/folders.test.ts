import test from "node:test";
import assert from "node:assert/strict";
import {
  applyRemoteFolders,
  createFolder,
  getActiveFolderId,
  getFolders,
  importFolders,
  moveFolder,
  removeFolder,
  renameFolder,
  resetFolders,
  restoreFolder,
  setActiveFolderId,
} from "./folders";
import {
  addItem,
  clearItemsFolder,
  getSnapshot,
  restoreItemsFolder,
  setItemFolder,
  setStatus,
} from "./store";

test("folders CRUD, ordering, deduplication, and restore", () => {
  resetFolders();

  const empty = createFolder("   ");
  assert.deepEqual(empty, { ok: false, reason: "empty" });

  const f1 = createFolder("  Anime  ");
  assert.equal(f1.ok, true);
  if (!f1.ok) return;
  assert.equal(f1.folder.name, "Anime");

  const dup = createFolder("anime");
  assert.deepEqual(dup, { ok: false, reason: "duplicate" });

  const f2 = createFolder("Weekend");
  assert.equal(f2.ok, true);
  if (!f2.ok) return;

  assert.deepEqual(
    getFolders().map((f) => f.name),
    ["Anime", "Weekend"],
  );

  moveFolder(f2.folder.id, -1);
  assert.deepEqual(
    getFolders().map((f) => f.name),
    ["Weekend", "Anime"],
  );

  const renamed = renameFolder(f1.folder.id, "Rewatch");
  assert.equal(renamed.ok, true);
  assert.deepEqual(
    getFolders().map((f) => f.name),
    ["Weekend", "Rewatch"],
  );

  const removed = removeFolder(f2.folder.id);
  assert.ok(removed);
  assert.equal(getFolders().length, 1);

  restoreFolder(removed.folder, removed.index);
  assert.deepEqual(
    getFolders().map((f) => f.name),
    ["Weekend", "Rewatch"],
  );

  const imported = importFolders([
    { id: f1.folder.id, name: "Rewatch" },
    { id: "f_other", name: "weekend" },
    { id: "f_new", name: "Classics" },
  ]);
  assert.equal(imported, 1);
  assert.deepEqual(
    getFolders().map((f) => f.name),
    ["Weekend", "Rewatch", "Classics"],
  );

  resetFolders();
});

test("item folder assignment survives status changes and restores on folder undo", () => {
  resetFolders();
  const res = createFolder("Cozy");
  assert.equal(res.ok, true);
  if (!res.ok) return;
  const folderId = res.folder.id;

  const item = addItem(
    { tmdbId: 9101, type: "tv", title: "Mushishi", year: "2005", poster: null, anime: true },
    "planned",
  );
  setItemFolder(item.id, folderId);
  assert.equal(getSnapshot().items.find((i) => i.id === item.id)?.folderId, folderId);

  setStatus(item.id, "watching");
  assert.equal(getSnapshot().items.find((i) => i.id === item.id)?.folderId, folderId);

  const affected = clearItemsFolder(folderId);
  assert.ok(affected.includes(item.id));
  assert.equal(getSnapshot().items.find((i) => i.id === item.id)?.folderId, undefined);

  restoreItemsFolder(affected, folderId);
  assert.equal(getSnapshot().items.find((i) => i.id === item.id)?.folderId, folderId);

  setItemFolder(item.id, undefined);
  assert.equal(getSnapshot().items.find((i) => i.id === item.id)?.folderId, undefined);

  resetFolders();
});

test("active folder id updates on selection, removal, remote sync, and reset", () => {
  resetFolders();
  assert.equal(getActiveFolderId(), null);

  const f1 = createFolder("Evening");
  const f2 = createFolder("Morning");
  assert.equal(f1.ok && f2.ok, true);
  if (!f1.ok || !f2.ok) return;

  setActiveFolderId(f1.folder.id);
  assert.equal(getActiveFolderId(), f1.folder.id);

  // Removing a different folder keeps the active folder open.
  removeFolder(f2.folder.id);
  assert.equal(getActiveFolderId(), f1.folder.id);

  // Removing the active folder clears it.
  removeFolder(f1.folder.id);
  assert.equal(getActiveFolderId(), null);

  // Remote sync keeps an active folder if still present, and clears it if deleted remotely.
  const remoteTs = Date.now() + 10_000;
  assert.equal(applyRemoteFolders([{ id: "f_keep", name: "Keep" }], remoteTs), true);
  setActiveFolderId("f_keep");
  assert.equal(getActiveFolderId(), "f_keep");

  assert.equal(applyRemoteFolders([{ id: "f_other", name: "Other" }], remoteTs + 1000), true);
  assert.equal(getActiveFolderId(), null);

  setActiveFolderId("f_other");
  resetFolders();
  assert.equal(getActiveFolderId(), null);

  // Verify localStorage writes and removals when window.localStorage is present.
  const store = new Map<string, string>();
  const prevWindow = (globalThis as { window?: unknown }).window;
  const prevStorage = (globalThis as { localStorage?: unknown }).localStorage;
  try {
    (globalThis as { window?: unknown }).window = {};
    (globalThis as { localStorage?: unknown }).localStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, String(v));
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
    };
    const f3 = createFolder("Saved");
    assert.equal(f3.ok, true);
    if (!f3.ok) return;
    setActiveFolderId(f3.folder.id);
    assert.equal(store.get("tracker:active-folder"), f3.folder.id);

    setActiveFolderId(null);
    assert.equal(store.has("tracker:active-folder"), false);

    setActiveFolderId(f3.folder.id);
    assert.equal(store.get("tracker:active-folder"), f3.folder.id);
    removeFolder(f3.folder.id);
    assert.equal(store.has("tracker:active-folder"), false);
  } finally {
    if (prevWindow === undefined) delete (globalThis as { window?: unknown }).window;
    else (globalThis as { window?: unknown }).window = prevWindow;
    if (prevStorage === undefined) delete (globalThis as { localStorage?: unknown }).localStorage;
    else (globalThis as { localStorage?: unknown }).localStorage = prevStorage;
    resetFolders();
  }
});
