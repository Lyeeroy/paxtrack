export const SYNCED_PREF_KEYS = ["folders", "custom_links", "settings"] as const;
export type SyncedPrefKey = (typeof SYNCED_PREF_KEYS)[number];

const PREFS_UPDATED_KEY = "tracker:prefs-updated";
const VALID_KEYS = new Set<string>(SYNCED_PREF_KEYS);

type PrefTimestampMap = Partial<Record<SyncedPrefKey, number>>;

let updatedMap: PrefTimestampMap | null = null;
const changeListeners = new Set<() => void>();

function load(): PrefTimestampMap {
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(PREFS_UPDATED_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: PrefTimestampMap = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (VALID_KEYS.has(k) && typeof v === "number" && Number.isFinite(v) && v > 0) {
        out[k as SyncedPrefKey] = v;
      }
    }
    return out;
  } catch {
    return {};
  }
}

function map(): PrefTimestampMap {
  if (updatedMap === null) updatedMap = load();
  return updatedMap;
}

function persist(next: PrefTimestampMap) {
  updatedMap = next;
  if (typeof window === "undefined") return;
  try {
    if (Object.keys(next).length) {
      localStorage.setItem(PREFS_UPDATED_KEY, JSON.stringify(next));
    } else {
      localStorage.removeItem(PREFS_UPDATED_KEY);
    }
  } catch {
    // Private mode / quota exceeded: in-memory timestamps remain active this session.
  }
}

export function getPrefUpdatedAt(key: SyncedPrefKey): number {
  return map()[key] ?? 0;
}

/** Bump local edit timestamp and notify sync (only for user-driven edits). */
export function touchPrefUpdatedAt(key: SyncedPrefKey): number {
  const current = map();
  const nextTs = Math.max(Date.now(), (current[key] ?? 0) + 1);
  persist({ ...current, [key]: nextTs });
  changeListeners.forEach((cb) => cb());
  return nextTs;
}

/** Record timestamp from a remote apply without re-triggering cloud sync. */
export function setPrefUpdatedAt(key: SyncedPrefKey, ts: number): void {
  if (!Number.isFinite(ts) || ts <= 0) return;
  const current = map();
  if (current[key] === ts) return;
  persist({ ...current, [key]: ts });
}

/** Assign an initial timestamp to pre-existing local data that pre-dates sync. */
export function seedPrefUpdatedAtIfMissing(key: SyncedPrefKey): number {
  const existing = getPrefUpdatedAt(key);
  if (existing > 0) return existing;
  const seeded = Date.now();
  setPrefUpdatedAt(key, seeded);
  return seeded;
}

export function resetPrefsUpdatedAt(): void {
  persist({});
}

export function onPrefLocalChange(cb: () => void): () => void {
  changeListeners.add(cb);
  return () => {
    changeListeners.delete(cb);
  };
}
