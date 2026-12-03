import test from "node:test";
import assert from "node:assert/strict";
import {
  createFolder,
  getFolders,
  importFolders,
  moveFolder,
  removeFolder,
  renameFolder,
  resetFolders,
  restoreFolder,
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
