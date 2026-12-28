import { resetPreferredWatchRegion } from "./discover";
import { useExternalStore } from "./external-store";
import { idbClear, idbFlush, idbGetAll, idbPut, idbPutIfNewer, idbPutMany } from "./idb";
import { flatEps, localDay, statsFor, todayStr } from "./episodes";
import { getFolders, resetFolders } from "./folders";
import { resetLibraryPrefs } from "./library-prefs";
import { resetCustomLinks } from "./links";
import { resetNotificationPref } from "./notify";
import { resetPrefsUpdatedAt } from "./prefs-sync";
import { itemId, type Backup, type EpData, type Item, type SearchResult, type Status, type TitlePayload } from "./types";

export interface Snapshot {
  items: Item[];
  eps: Record<string, EpData>;
  ready: boolean;
}

const items = new Map<string, Item>();
let epsObj: Record<string, EpData> = {};
let snap: Snapshot = { items: [], eps: {}, ready: false };
const listeners = new Set<() => void>();
const changeListeners = new Set<() => void>();
let initP: Promise<void> | null = null;
// Bumped whenever the on-device library is replaced (account switch). Async
// work that started before the switch must not write into the new library.
let epoch = 0;

function emit() {
  snap = { items: [...items.values()].filter((i) => !i.deleted && !i.preview), eps: epsObj, ready: snap.ready };
  listeners.forEach((l) => l());
}

function subscribeStore(cb: () => void) {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

function noopSubscribe() {
  return () => {};
}

let tabSubscriptionsPaused = false;
const pausedTabListeners = new Set<() => void>();

function subscribeTabStore(cb: () => void) {
  const listener = () => {
    if (tabSubscriptionsPaused) {
      pausedTabListeners.add(cb);
      return;
    }
    cb();
  };
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    pausedTabListeners.delete(cb);
  };
}

/**
 * Pause notifications to mounted tab pages while a full-screen Detail view is
 * open. Hidden pages keep their last snapshot and catch up when Detail closes,
 * so episode/status edits inside Detail never recompute inert tabs.
 */
export function setTabSubscriptionsPaused(paused: boolean) {
  if (tabSubscriptionsPaused === paused) return;
  tabSubscriptionsPaused = paused;
  if (!paused) {
    const pending = [...pausedTabListeners];
    pausedTabListeners.clear();
    for (const cb of pending) cb();
  }
}

export function useStore(): Snapshot {
  return useExternalStore(subscribeStore, getSnapshot, getSnapshot);
}

/**
 * Subscribe to the store only while the calling view is live (visible or the
 * pre-mounted neighbor a swipe can reveal). Hidden tabs keep their last
 * snapshot and catch up via getSnapshot() the moment they become active again,
 * so background changes (watch toggles, sync pulls, metadata refreshes) never
 * recompute every mounted tab at once.
 */
export function useStoreWhen(active: boolean): Snapshot {
  return useExternalStore(
    active ? subscribeTabStore : noopSubscribe,
    getSnapshot,
    getSnapshot,
  );
}

export function getSnapshot() {
  return snap;
}

/** Subscribe to local (user-driven) changes, used to schedule cloud sync. */
export function onLocalChange(cb: () => void) {
  changeListeners.add(cb);
  return () => {
    changeListeners.delete(cb);
  };
}

export function initStore(): Promise<void> {
  if (!initP) {
    initP = (async () => {
      try {
        let timer: ReturnType<typeof setTimeout> | undefined;
        const [its, eps] = await Promise.race([
          Promise.all([idbGetAll<Item>("items"), idbGetAll<EpData>("eps")]).finally(() => clearTimeout(timer)),
          new Promise<never>((_, reject) => {
            timer = setTimeout(() => reject(new Error("idb init timed out")), 3000);
          }),
        ]);
        its.forEach((i) => items.set(i.id, i));
        epsObj = Object.fromEntries(eps.map((e) => [e.id, e]));
        navigator.storage?.persist?.().catch(() => {});
      } catch (e) {
        console.error("idb init failed", e);
      }
      snap = { ...snap, ready: true };
      emit();
    })();
  }
  return initP;
}

function commit(item: Item, touch = true) {
  // Keep the timestamp strictly newer than the current copy, so a re-add is
  // never rejected by Supabase's last-write-wins rule (updated_at <= old one).
  const next = touch ? { ...item, updatedAt: Math.max(Date.now(), item.updatedAt + 1) } : item;
  if (next.preview && touch) {
    // First real change promotes a preview into a persisted library item.
    const permanent = { ...next };
    delete permanent.preview;
    items.set(permanent.id, permanent);
    idbPut("items", permanent).catch(() => {});
    emit();
    changeListeners.forEach((l) => l());
    return;
  }
  items.set(next.id, next);
  if (!next.preview) idbPut("items", next).catch(() => {});
  emit();
  if (touch && !next.preview) changeListeners.forEach((l) => l());
}

/**
 * Wipe the on-device cache. Used when a different account signs in on this
 * browser so one user's library can never be uploaded to another account.
 */
export async function resetLocalData() {
  epoch += 1;
  await idbFlush();
  await Promise.all([idbClear("items"), idbClear("eps"), idbClear("kv")]);
  items.clear();
  epsObj = {};
  resetFolders();
  resetCustomLinks();
  resetLibraryPrefs();
  resetPreferredWatchRegion();
  resetNotificationPref();
  resetPrefsUpdatedAt();
  snap = { items: [], eps: {}, ready: true };
  listeners.forEach((l) => l());
}

/** Increments when the local library is replaced; stale async work must stop. */
export function getStoreEpoch() {
  return epoch;
}

/** Apply items pulled from the cloud (last-write-wins). Returns true if anything changed. */
export async function applyRemote(remote: Item[]): Promise<boolean> {
  const changed: Item[] = [];
  for (const r of remote) {
    const l = items.get(r.id);
    if (!l || r.updatedAt > l.updatedAt) changed.push(r);
  }
  if (!changed.length) return false;

  // Persist before advancing the sync cursor. If IndexedDB rejects, the sync
  // fails and retries instead of silently losing the pulled rows on reload.
  await idbPutIfNewer("items", changed);

  let applied = false;
  for (const r of changed) {
    const l = items.get(r.id);
    if (!l || r.updatedAt > l.updatedAt) {
      items.set(r.id, r);
      applied = true;
    }
  }
  if (applied) emit();
  return applied;
}

export function allItemsRaw(): Item[] {
  return [...items.values()].filter((i) => !i.preview);
}

export function allEpsRaw(): EpData[] {
  return Object.values(epsObj);
}

export function createBackup(): Backup {
  const currentFolders = getFolders();
  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    items: allItemsRaw().filter((i) => !i.deleted),
    eps: allEpsRaw(),
    ...(currentFolders.length ? { folders: currentFolders } : {}),
  };
}

export interface MergePlan {
  add: number;
  replace: number;
  keep: number;
}

type BackupDecision = keyof MergePlan;

function watchedCount(item: Item): number {
  return Object.keys(item.watched).length;
}

/**
 * The version with more watched episodes wins, regardless of timestamps. On a
 * tie the backup wins, since that is the file the user chose to restore.
 */
function backupDecision(incoming: Item): BackupDecision {
  const local = items.get(incoming.id);
  if (!local || local.deleted || local.preview) return "add";
  return watchedCount(incoming) >= watchedCount(local) ? "replace" : "keep";
}

export function planBackupMerge(incomingItems: Item[]): MergePlan {
  const plan: MergePlan = { add: 0, replace: 0, keep: 0 };
  for (const item of incomingItems) {
    if (item.deleted || item.preview) continue;
    plan[backupDecision(item)]++;
  }
  return plan;
}

/**
 * Merge a backup into the local library using watched progress, not timestamps.
 * Titles only in the backup are added, titles only in the library are kept, and
 * matching titles take the version with more watched episodes (backup on ties).
 * Applied titles get a fresh `updatedAt`: sync skips items older than its push
 * cursor, and Supabase rejects cloud writes older than the stored row, so the
 * old backup timestamp could never reach the cloud.
 */
export async function importBackup(incomingItems: Item[], incomingEps: EpData[]): Promise<{ added: number; replaced: number; eps: number }> {
  const now = Date.now();
  const writes: Item[] = [];
  const appliedIds = new Set<string>();
  let added = 0;
  let replaced = 0;

  for (const item of incomingItems) {
    if (item.deleted || item.preview) continue;
    const decision = backupDecision(item);
    if (decision === "keep") continue;
    writes.push({ ...item, deleted: false, preview: false, updatedAt: now });
    appliedIds.add(item.id);
    if (decision === "add") added++;
    else replaced++;
  }

  // Apply the backup's episode lists to restored titles so their watched keys
  // still line up; fill other missing lists, but never overwrite a local one
  // for a title we are keeping.
  const epsWrites: EpData[] = [];
  for (const ep of incomingEps) {
    if (appliedIds.has(ep.id) || !epsObj[ep.id]) epsWrites.push(ep);
  }

  if (writes.length || epsWrites.length) {
    // Persist before touching memory, as applyRemote does, so a failed write
    // cannot leave the in-memory library claiming data that was never stored.
    await Promise.all([idbPutMany("items", writes), idbPutMany("eps", epsWrites)]);
    for (const item of writes) items.set(item.id, item);
    if (epsWrites.length) epsObj = { ...epsObj, ...Object.fromEntries(epsWrites.map((ep) => [ep.id, ep])) };
    emit();
    // Let auto-sync push the restored titles to the cloud on the next run.
    if (writes.length) changeListeners.forEach((l) => l());
  }

  return { added, replaced, eps: epsWrites.length };
}

/** Open a search result in the detail view without adding it to the library. */
export function createPreview(r: SearchResult): Item {
  const id = itemId(r.type, r.tmdbId);
  const existing = items.get(id);
  // A removed title stays in the map as a deleted tombstone. Reopening it from
  // search must produce a fresh preview, otherwise edits keep it hidden forever.
  if (existing && !existing.deleted) return existing;
  const now = Date.now();
  const item: Item = {
    id,
    tmdbId: r.tmdbId,
    type: r.type,
    title: r.title,
    poster: r.poster,
    backdrop: r.backdrop ?? null,
    anime: r.anime,
    status: "planned",
    watched: {},
    addedAt: now,
    updatedAt: now,
    preview: true,
  };
  items.set(id, item);
  return item;
}

/** Forget an unmodified preview when its detail view closes. */
export function discardPreview(id: string) {
  const item = items.get(id);
  if (item?.preview) items.delete(id);
}

function hasNewlyAiredEpisode(
  item: Item,
  prevEps: EpData | undefined,
  nextEps: EpData | undefined,
  today: string,
): boolean {
  if (!prevEps || !nextEps) return false;
  const markedDay = localDay(item.updatedAt);
  const prevAtMark = statsFor(item, prevEps, markedDay);
  // Only re-open a completed series if the user was tracking episodes and had
  // already watched everything aired at the time they marked it Done.
  if (prevAtMark.watched === 0 || prevAtMark.backlog > 0) return false;
  const prevByKey = new Map(flatEps(prevEps).map((e) => [e.key, e]));
  return flatEps(nextEps).some((ep) => {
    if (!ep.air || ep.air > today || item.watched[ep.key]) return false;
    const prev = prevByKey.get(ep.key);
    return !prev || !prev.air || prev.air > markedDay;
  });
}

function sameEpisodes(prev: EpData | undefined, seasons: EpData["seasons"]): boolean {
  if (!prev) return false;
  if (prev.seasons === seasons) return true;
  if (prev.seasons.length !== seasons.length) return false;
  for (let i = 0; i < seasons.length; i++) {
    const a = prev.seasons[i];
    const b = seasons[i];
    if (a.n !== b.n || a.eps.length !== b.eps.length) return false;
    for (let j = 0; j < b.eps.length; j++) {
      const ea = a.eps[j];
      const eb = b.eps[j];
      if (ea.e !== eb.e || ea.name !== eb.name || ea.air !== eb.air) return false;
    }
  }
  return true;
}

export function saveTitle(id: string, p: TitlePayload, today = todayStr()) {
  const item = items.get(id);
  if (!item) return;
  const prevEps = epsObj[id];
  const episodesChanged = p.type === "tv" && !sameEpisodes(prevEps, p.seasons);
  if (episodesChanged) {
    const data: EpData = { id, seasons: p.seasons };
    epsObj = { ...epsObj, [id]: data };
    idbPut("eps", data).catch(() => {});
  }
  let next: Item = {
    ...item,
    title: p.title || item.title,
    poster: p.poster ?? item.poster,
    backdrop: p.backdrop ?? item.backdrop,
    anime: p.anime,
    tvStatus: p.status ?? item.tvStatus,
    releaseDate: p.releaseDate !== undefined ? p.releaseDate : item.releaseDate,
    lastAirDate: p.lastAirDate !== undefined ? p.lastAirDate : item.lastAirDate,
    refreshedAt: Date.now(),
  };
  // New episodes aired for a finished, fully-watched ongoing show: pick it back up.
  const ongoing = isOngoing(next);
  if (next.status === "completed" && next.type === "tv" && ongoing && hasNewlyAiredEpisode(item, prevEps, epsObj[id], today)) {
    next = { ...next, status: "watching" };
    commit(next);
    return;
  }
  // Background refreshes usually return identical metadata and seasons. Keep
  // the item and EpData identities (so stats/episode caches stay warm) and skip
  // notifying subscribers; only the local refresh marker changed.
  if (
    !episodesChanged &&
    next.title === item.title &&
    next.poster === item.poster &&
    next.backdrop === item.backdrop &&
    next.anime === item.anime &&
    next.tvStatus === item.tvStatus &&
    next.releaseDate === item.releaseDate &&
    next.lastAirDate === item.lastAirDate
  ) {
    item.refreshedAt = next.refreshedAt;
    if (!item.preview) idbPut("items", item).catch(() => {});
    return;
  }
  commit(next, false);
}

function isOngoing(i: Item) {
  return i.tvStatus === "Returning Series" || i.tvStatus === "In Production" || i.tvStatus === "Planned";
}

export function addItem(r: SearchResult, status: Status): Item {
  const id = itemId(r.type, r.tmdbId);
  const existing = items.get(id);
  const now = Date.now();
  const item: Item = existing
    ? {
        ...existing,
        // A cloud tombstone is stored without metadata; re-adding from search
        // must restore the display fields from the result instead of keeping
        // the empty decode fallbacks.
        ...(existing.deleted
          ? {
              title: r.title || existing.title,
              poster: r.poster ?? existing.poster,
              tmdbId: r.tmdbId,
              type: r.type,
              anime: r.anime,
              backdrop: r.backdrop ?? null,
            }
          : { backdrop: existing.backdrop ?? r.backdrop }),
        deleted: false,
        status,
        ...(existing.deleted ? { folderId: undefined } : {}),
      }
    : {
        id,
        tmdbId: r.tmdbId,
        type: r.type,
        title: r.title,
        poster: r.poster,
        backdrop: r.backdrop ?? null,
        anime: r.anime,
        status,
        watched: {},
        addedAt: now,
        updatedAt: now,
      };
  commit(item);
  return item;
}

export function removeItem(id: string) {
  const item = items.get(id);
  if (!item) return;
  if (item.preview) {
    items.delete(id);
    emit();
    return;
  }
  commit({ ...item, deleted: true, watched: {}, folderId: undefined });
}

export function setStatus(id: string, status: Status) {
  const item = items.get(id);
  if (!item) return;
  // Tapping a status in a preview or on a removed title adds it back.
  if (item.preview || item.deleted) {
    commit({ ...item, deleted: false, preview: undefined, status, folderId: undefined });
    return;
  }
  if (item.status === status) return;
  commit({ ...item, status });
}

export function setItemFolder(id: string, folderId: string | undefined) {
  const item = items.get(id);
  if (!item || item.preview || item.deleted) return;
  const nextFolderId = folderId || undefined;
  if (item.folderId === nextFolderId) return;
  const next = { ...item };
  if (nextFolderId) next.folderId = nextFolderId;
  else delete next.folderId;
  commit(next);
}

/** Move all items out of a deleted folder back into the default Library. */
export function clearItemsFolder(folderId: string): string[] {
  const affected: string[] = [];
  for (const item of items.values()) {
    if (!item.deleted && !item.preview && item.folderId === folderId) {
      affected.push(item.id);
      const next = { ...item };
      delete next.folderId;
      commit(next);
    }
  }
  return affected;
}

export function restoreItemsFolder(itemIds: readonly string[], folderId: string) {
  for (const id of itemIds) {
    const item = items.get(id);
    if (item && !item.deleted && !item.preview && !item.folderId) {
      commit({ ...item, folderId });
    }
  }
}

function withAutoStatus(item: Item): Item {
  const st = statsFor(item, epsObj[item.id]);
  let status = item.status;
  if (st.watched > 0 && status === "planned") status = "watching";
  const required = item.type === "movie" ? st.total : st.aired || st.total;
  if (st.total > 0 && st.watched >= st.total && (item.type === "movie" || !isOngoing(item))) status = "completed";
  else if (status === "completed" && st.watched < required) status = item.type === "movie" ? "planned" : "watching";
  return status === item.status ? item : { ...item, status };
}

function setWatched(id: string, fn: (w: Record<string, number>) => void) {
  const item = items.get(id);
  if (!item) return;
  const watched = { ...item.watched };
  fn(watched);
  // Marking an episode from an untracked detail view adds the title back too.
  commit(withAutoStatus({ ...item, deleted: false, preview: undefined, watched }));
}

export function toggleEpisode(id: string, key: string) {
  setWatched(id, (w) => {
    if (w[key]) delete w[key];
    else w[key] = Date.now();
  });
}

export function markUpTo(id: string, key: string) {
  const eps = flatEps(epsObj[id]);
  const idx = eps.findIndex((e) => e.key === key);
  if (idx < 0) return;
  const now = Date.now();
  setWatched(id, (w) => {
    for (let i = 0; i <= idx; i++) if (!w[eps[i].key]) w[eps[i].key] = now;
  });
}

export function unmarkFrom(id: string, key: string) {
  const eps = flatEps(epsObj[id]);
  const idx = eps.findIndex((e) => e.key === key);
  if (idx < 0) return;
  setWatched(id, (w) => {
    for (let i = idx; i < eps.length; i++) delete w[eps[i].key];
  });
}

export function setSeason(id: string, season: number, on: boolean) {
  const eps = flatEps(epsObj[id]).filter((e) => e.s === season);
  const now = Date.now();
  setWatched(id, (w) => {
    for (const e of eps) {
      if (on) {
        if (!w[e.key]) w[e.key] = now;
      } else delete w[e.key];
    }
  });
}

export function unwatchKeys(
  id: string,
  keys: readonly string[],
): { removed: Record<string, number>; status: Status } | null {
  const item = items.get(id);
  if (!item || !keys.length) return null;
  const removed: Record<string, number> = {};
  for (const key of keys) {
    const ts = item.watched[key];
    if (typeof ts === "number") removed[key] = ts;
  }
  if (!Object.keys(removed).length) return null;
  const status = item.status;
  setWatched(id, (w) => {
    for (const key of Object.keys(removed)) delete w[key];
  });
  return { removed, status };
}

export function restoreWatched(
  id: string,
  entries: Record<string, number>,
  prevStatus?: Status,
) {
  const item = items.get(id);
  if (!item) return;
  const valid = Object.entries(entries).filter(
    ([, ts]) => typeof ts === "number" && Number.isFinite(ts),
  );
  if (!valid.length) return;
  const watched = { ...item.watched };
  for (const [key, ts] of valid) watched[key] = ts;
  const next = withAutoStatus({ ...item, deleted: false, preview: undefined, watched });
  commit(prevStatus && next.status !== prevStatus ? { ...next, status: prevStatus } : next);
}
