import { applyRemoteWatchRegion, getPreferredWatchRegion, isValidRegionCode, resetPreferredWatchRegion } from "./discover";
import { applyRemoteFolders, getFolders, resetFolders } from "./folders";
import {
  applyRemoteLibraryPrefs,
  DEFAULT_LIBRARY_PREFS,
  getLibraryPrefs,
  normalizeLibraryPrefs,
  resetLibraryPrefs,
  type LibraryEpisodeDisplay,
  type LibrarySort,
} from "./library-prefs";
import { applyRemoteCustomLinks, getCustomLinks, resetCustomLinks } from "./links";
import { applyRemoteNotificationPref, getNotificationPref, resetNotificationPref } from "./notify";
import {
  getPrefUpdatedAt,
  resetPrefsUpdatedAt,
  seedPrefUpdatedAtIfMissing,
  setPrefUpdatedAt,
  SYNCED_PREF_KEYS,
  type SyncedPrefKey,
} from "./prefs-sync";

export interface SyncedSettings {
  sort: LibrarySort;
  episodeDisplay: LibraryEpisodeDisplay;
  upNextBar: boolean;
  watchRegion: string | null;
  notif: boolean;
}

export interface OutgoingSettingRow {
  user_id: string;
  key: SyncedPrefKey;
  data: unknown;
  updated_at: number;
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

export function getSyncedSettings(): SyncedSettings {
  const { sort, episodeDisplay, upNextBar } = getLibraryPrefs();
  return {
    sort,
    episodeDisplay,
    upNextBar,
    watchRegion: getPreferredWatchRegion(),
    notif: getNotificationPref(),
  };
}

export function hasNonDefaultSettings(): boolean {
  const current = getSyncedSettings();
  return (
    current.sort !== DEFAULT_LIBRARY_PREFS.sort ||
    current.episodeDisplay !== DEFAULT_LIBRARY_PREFS.episodeDisplay ||
    current.upNextBar !== DEFAULT_LIBRARY_PREFS.upNextBar ||
    current.watchRegion !== null ||
    current.notif
  );
}

export function normalizeSyncedSettings(raw: unknown): SyncedSettings | null {
  if (!isPlainObject(raw)) return null;
  const { sort, episodeDisplay, upNextBar } = normalizeLibraryPrefs(raw);
  const rawRegion = typeof raw.watchRegion === "string" ? raw.watchRegion.trim().toUpperCase() : "";
  const watchRegion = isValidRegionCode(rawRegion) ? rawRegion : null;
  const notif = raw.notif === true;
  return { sort, episodeDisplay, upNextBar, watchRegion, notif };
}

export function ensureLegacyPrefTimestamps(): void {
  if (getFolders().length && getPrefUpdatedAt("folders") === 0) {
    seedPrefUpdatedAtIfMissing("folders");
  }
  if (getCustomLinks().length && getPrefUpdatedAt("custom_links") === 0) {
    seedPrefUpdatedAtIfMissing("custom_links");
  }
  if (hasNonDefaultSettings() && getPrefUpdatedAt("settings") === 0) {
    seedPrefUpdatedAtIfMissing("settings");
  }
}

/** Apply synced user preferences pulled from the cloud (last-write-wins). Returns true if applied. */
export function applyRemoteSettings(raw: unknown, updatedAt: number): boolean {
  if (!Number.isFinite(updatedAt) || updatedAt <= 0) return false;
  ensureLegacyPrefTimestamps();
  if (updatedAt <= getPrefUpdatedAt("settings")) return false;
  const next = normalizeSyncedSettings(raw);
  if (!next) return false;
  applyRemoteLibraryPrefs({ sort: next.sort, episodeDisplay: next.episodeDisplay, upNextBar: next.upNextBar });
  applyRemoteWatchRegion(next.watchRegion);
  applyRemoteNotificationPref(next.notif);
  setPrefUpdatedAt("settings", updatedAt);
  return true;
}

/** Route a pulled `user_settings` row to the matching local domain store. */
export function applyRemoteSettingRow(key: string, data: unknown, updatedAt: number): boolean {
  if (key === "folders") return applyRemoteFolders(data, updatedAt);
  if (key === "custom_links") return applyRemoteCustomLinks(data, updatedAt);
  if (key === "settings") return applyRemoteSettings(data, updatedAt);
  return false;
}

export function resetAllSyncedPrefs(): void {
  resetFolders();
  resetCustomLinks();
  resetLibraryPrefs();
  resetPreferredWatchRegion();
  resetNotificationPref();
  resetPrefsUpdatedAt();
}

/** Build outgoing `user_settings` rows for any domain modified since the last cloud sync. */
export function collectOutgoingSettingRows(
  userId: string,
  pushedMap: Partial<Record<SyncedPrefKey, number>>,
  cloudUpdatedAt: Partial<Record<SyncedPrefKey, number>>,
): OutgoingSettingRow[] {
  ensureLegacyPrefTimestamps();
  const outgoing: OutgoingSettingRow[] = [];
  for (const key of SYNCED_PREF_KEYS) {
    const localTs = getPrefUpdatedAt(key);
    if (localTs <= 0) continue;
    const knownCloudTs = Math.max(pushedMap[key] ?? 0, cloudUpdatedAt[key] ?? 0);
    if (localTs <= knownCloudTs) continue;
    const data =
      key === "folders"
        ? getFolders()
        : key === "custom_links"
          ? getCustomLinks()
          : getSyncedSettings();
    outgoing.push({ user_id: userId, key, data, updated_at: localTs });
  }
  return outgoing;
}
