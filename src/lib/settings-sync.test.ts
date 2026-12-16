import test from "node:test";
import assert from "node:assert/strict";
import { getPreferredWatchRegion, savePreferredWatchRegion } from "./discover";
import { createFolder, getFolders, resetFolders } from "./folders";
import { getLibraryPrefs, setLibraryEpisodeDisplay, setLibrarySort } from "./library-prefs";
import { getCustomLinks, saveCustomLinks } from "./links";
import { applyRemoteNotificationPref, getNotificationPref } from "./notify";
import { getPrefUpdatedAt, onPrefLocalChange, setPrefUpdatedAt } from "./prefs-sync";
import { applyRemoteSettingRow, collectOutgoingSettingRows, getSyncedSettings, resetAllSyncedPrefs } from "./settings-sync";

test("folders, custom links, and settings sync with LWW and zero remote-apply echo", () => {
  resetAllSyncedPrefs();

  let changeCount = 0;
  const unsub = onPrefLocalChange(() => {
    changeCount++;
  });

  try {
    // 1. Local edits bump timestamps and notify change listeners.
    const f = createFolder("Sci-Fi");
    assert.equal(f.ok, true);
    saveCustomLinks(["{tmdburl}", "javascript:alert(1)", { id: "lnk_ex", template: "https://example.com/{name}", name: "Example" }]);
    setLibrarySort("recent");
    setLibraryEpisodeDisplay("last");
    savePreferredWatchRegion("gb");

    assert.equal(changeCount, 5);
    assert.deepEqual(
      getCustomLinks().map((l) => ({ template: l.template, name: l.name })),
      [
        { template: "{tmdburl}", name: undefined },
        { template: "https://example.com/{name}", name: "Example" },
      ],
    );
    assert.equal(getPreferredWatchRegion(), "GB");

    const outgoing1 = collectOutgoingSettingRows("user-1", {}, {});
    assert.deepEqual(
      outgoing1.map((r) => r.key),
      ["folders", "custom_links", "settings"],
    );

    // Marking those timestamps as pushed produces zero outgoing diffs.
    const pushedMap = Object.fromEntries(outgoing1.map((r) => [r.key, r.updated_at]));
    assert.equal(collectOutgoingSettingRows("user-1", pushedMap, {}).length, 0);

    // 2. Stale remote rows are ignored; newer remote rows apply without firing local change listeners.
    const changesBeforeRemote = changeCount;
    const foldersTs = getPrefUpdatedAt("folders");
    assert.equal(applyRemoteSettingRow("folders", [{ id: "old", name: "Old" }], foldersTs), false);
    assert.deepEqual(
      getFolders().map((x) => x.name),
      ["Sci-Fi"],
    );

    assert.equal(
      applyRemoteSettingRow(
        "folders",
        [
          { id: "f_remote", name: "From Cloud" },
          { id: "bad", name: "   " },
        ],
        foldersTs + 1000,
      ),
      true,
    );
    assert.deepEqual(getFolders(), [{ id: "f_remote", name: "From Cloud" }]);

    const linksTs = getPrefUpdatedAt("custom_links");
    assert.equal(
      applyRemoteSettingRow(
        "custom_links",
        ["https://valid.example/{tmdbid}", { id: "lnk_named", template: "https://named.example/{media(series:film)}/{tmdbid}", name: "Named" }, "data:text/html,hi"],
        linksTs + 1000,
      ),
      true,
    );
    assert.deepEqual(
      getCustomLinks().map((l) => ({ template: l.template, name: l.name })),
      [
        { template: "https://valid.example/{tmdbid}", name: undefined },
        { template: "https://named.example/{media(series:film)}/{tmdbid}", name: "Named" },
      ],
    );

    const settingsTs = getPrefUpdatedAt("settings");
    assert.equal(
      applyRemoteSettingRow(
        "settings",
        { sort: "title", episodeDisplay: "next", watchRegion: "cz", notif: true },
        settingsTs + 1000,
      ),
      true,
    );
    assert.deepEqual(getSyncedSettings(), {
      sort: "title",
      episodeDisplay: "next",
      upNextBar: true,
      watchRegion: "CZ",
      notif: true,
    });
    assert.equal(getLibraryPrefs().sort, "title");
    assert.equal(getNotificationPref(), true);

    // Remote applies must never trigger local change listeners (no echo push loop).
    assert.equal(changeCount, changesBeforeRemote);

    // Cloud timestamps recorded in cloudUpdatedAt are not re-uploaded.
    const outgoingAfterPull = collectOutgoingSettingRows("user-1", pushedMap, {
      folders: foldersTs + 1000,
      custom_links: linksTs + 1000,
      settings: settingsTs + 1000,
    });
    assert.equal(outgoingAfterPull.length, 0);

    // 3. Clearing custom links locally bumps timestamp and produces an outgoing empty array.
    resetFolders();
    assert.equal(getFolders().length, 0);
    saveCustomLinks([]);
    setPrefUpdatedAt("custom_links", linksTs + 2000);
    const outgoingClear = collectOutgoingSettingRows("user-1", { custom_links: linksTs + 1000 }, {});
    assert.deepEqual(
      outgoingClear.filter((r) => r.key === "custom_links").map((r) => r.data),
      [[]],
    );

    // 4. Account switch resets all local folders, links, and settings without firing sync.
    applyRemoteNotificationPref(true);
    const changesBeforeReset = changeCount;
    resetAllSyncedPrefs();
    assert.equal(changeCount, changesBeforeReset);
    assert.deepEqual(getFolders(), []);
    assert.deepEqual(getCustomLinks(), []);
    assert.deepEqual(getSyncedSettings(), {
      sort: "smart",
      episodeDisplay: "next",
      upNextBar: true,
      watchRegion: null,
      notif: false,
    });
    assert.equal(getPrefUpdatedAt("folders"), 0);
    assert.equal(getPrefUpdatedAt("custom_links"), 0);
    assert.equal(getPrefUpdatedAt("settings"), 0);
  } finally {
    unsub();
    resetAllSyncedPrefs();
  }
});
