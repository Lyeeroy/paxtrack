import { addDays, flatEps, formatEpKey, todayStr } from "./episodes";
import { kvGet, kvSet } from "./idb";
import { touchPrefUpdatedAt } from "./prefs-sync";
import { getStoreEpoch } from "./store";
import type { EpData, Item } from "./types";

const K = "tracker:notif";

let notifPref: boolean | null = null;
const notifListeners = new Set<() => void>();

function loadNotifPref(): boolean {
  if (typeof localStorage === "undefined") return false;
  try {
    return localStorage.getItem(K) === "1";
  } catch {
    return false;
  }
}

export function getNotificationPref(): boolean {
  if (notifPref === null) notifPref = loadNotifPref();
  return notifPref;
}

function commitNotifPref(on: boolean, touch: boolean, removeKey = false) {
  const prev = getNotificationPref();
  notifPref = on;
  if (typeof localStorage !== "undefined") {
    try {
      if (removeKey) localStorage.removeItem(K);
      else localStorage.setItem(K, on ? "1" : "0");
    } catch {
      // Private mode / quota exceeded.
    }
  }
  if (touch && prev !== on) touchPrefUpdatedAt("settings");
  notifListeners.forEach((cb) => cb());
}

export function subscribeNotificationSettings(cb: () => void): () => void {
  notifListeners.add(cb);
  return () => {
    notifListeners.delete(cb);
  };
}

export function applyRemoteNotificationPref(on: boolean): void {
  if (getNotificationPref() === on) return;
  commitNotifPref(on, false);
}

export function resetNotificationPref(): void {
  commitNotifPref(false, false, true);
}

export function notificationsSupported() {
  return typeof Notification !== "undefined" && "serviceWorker" in navigator;
}

export function notificationsEnabled() {
  try {
    return notificationsSupported() && Notification.permission === "granted" && getNotificationPref();
  } catch {
    return false;
  }
}

export async function setNotificationsEnabled(on: boolean): Promise<boolean> {
  if (!notificationsSupported()) return false;
  if (!on) {
    commitNotifPref(false, true);
    return false;
  }
  const perm = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
  if (perm !== "granted") {
    commitNotifPref(false, true);
    return false;
  }
  commitNotifPref(true, true);
  registerPeriodic();
  return true;
}

export async function registerPeriodic() {
  try {
    const reg = await navigator.serviceWorker.ready;
    const ps = (reg as { periodicSync?: { register: (tag: string, options: { minInterval: number }) => Promise<void> } })
      .periodicSync;
    if (ps) await ps.register("check-releases", { minInterval: 12 * 3600_000 });
  } catch {
    /* unsupported or denied */
  }
}

export interface ReleaseEvent {
  id: string;
  title: string;
  body: string;
}

/** Releases that happened today or in the last two days. */
export function dueReleases(items: Item[], eps: Record<string, EpData>): ReleaseEvent[] {
  const today = todayStr();
  const from = addDays(today, -2);
  const out: ReleaseEvent[] = [];
  for (const it of items) {
    if (it.deleted || (it.status !== "watching" && it.status !== "planned")) continue;
    if (it.type === "movie") {
      if (it.releaseDate && it.releaseDate >= from && it.releaseDate <= today && !it.watched.m) {
        out.push({ id: `${it.id}:m`, title: it.title, body: it.releaseDate === today ? "Releases today" : "Now available" });
      }
      continue;
    }
    for (const e of flatEps(eps[it.id])) {
      if (e.air && e.air >= from && e.air <= today && !it.watched[e.key]) {
        out.push({
          id: `${it.id}:${e.key}`,
          title: it.title,
          body: `${formatEpKey(e.key)} ${e.air === today ? "airs today" : "is out"}`,
        });
      }
    }
  }
  return out;
}

export async function checkNotifications(
  items: Item[],
  eps: Record<string, EpData>,
  expectedEpoch = getStoreEpoch(),
) {
  if (!notificationsEnabled()) return;
  const startedEpoch = expectedEpoch;
  if (getStoreEpoch() !== startedEpoch) return;
  try {
    const seen = new Set((await kvGet<string[]>("notified")) ?? []);
    const fresh = dueReleases(items, eps).filter((r) => !seen.has(r.id));
    if (!fresh.length) return;
    const reg = await navigator.serviceWorker.ready;
    if (getStoreEpoch() !== startedEpoch) return;
    if (fresh.length > 3) {
      await reg.showNotification("New releases", {
        body: `${fresh.length} new episodes are out`,
        tag: "releases",
        icon: "/icon-192.png",
      });
    } else {
      for (const r of fresh) {
        if (getStoreEpoch() !== startedEpoch) return;
        await reg.showNotification(r.title, { body: r.body, tag: r.id, icon: "/icon-192.png" });
      }
    }
    if (getStoreEpoch() !== startedEpoch) return;
    fresh.forEach((r) => seen.add(r.id));
    await kvSet("notified", [...seen].slice(-600));
  } catch {
    /* ignore */
  }
}
