import { useExternalStore } from "./external-store";
import { getPrefUpdatedAt, seedPrefUpdatedAtIfMissing, setPrefUpdatedAt, touchPrefUpdatedAt } from "./prefs-sync";
import { readStoredArray } from "./storage";
import type { Folder } from "./types";

const KEY = "tracker:folders";
const ACTIVE_FOLDER_KEY = "tracker:active-folder";
const EMPTY: Folder[] = [];
const MAX_NAME_LEN = 40;
const MAX_FOLDERS = 200;

let folders: Folder[] | null = null;
const listeners = new Set<() => void>();
let activeFolderId: string | null | undefined = undefined;
const activeFolderListeners = new Set<() => void>();

export function normalizeFolderName(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw.trim().replace(/\s+/g, " ").slice(0, MAX_NAME_LEN);
}

function validateFolderEntry(entry: unknown): Folder | null {
  if (!entry || typeof entry !== "object" || Array.isArray(entry)) return null;
  const candidate = entry as Partial<Folder>;
  const id = typeof candidate.id === "string" ? candidate.id.trim() : "";
  const name = normalizeFolderName(candidate.name);
  if (!id || id.length > 64 || !name) return null;
  return { id, name };
}

export function normalizeFoldersList(raw: unknown): Folder[] {
  if (!Array.isArray(raw)) return EMPTY;
  const seenIds = new Set<string>();
  const seenNames = new Set<string>();
  const out: Folder[] = [];
  for (const entry of raw) {
    if (out.length >= MAX_FOLDERS) break;
    const valid = validateFolderEntry(entry);
    if (!valid) continue;
    const lower = valid.name.toLowerCase();
    if (seenIds.has(valid.id) || seenNames.has(lower)) continue;
    seenIds.add(valid.id);
    seenNames.add(lower);
    out.push(valid);
  }
  return out.length ? out : EMPTY;
}

function load(): Folder[] {
  const seenIds = new Set<string>();
  const seenNames = new Set<string>();
  const found = readStoredArray<Folder>(
    KEY,
    (entry): Folder | null => {
      const valid = validateFolderEntry(entry);
      if (!valid) return null;
      const lower = valid.name.toLowerCase();
      if (seenIds.has(valid.id) || seenNames.has(lower)) return null;
      seenIds.add(valid.id);
      seenNames.add(lower);
      return valid;
    },
    EMPTY,
  ).slice(0, MAX_FOLDERS);
  if (found.length && getPrefUpdatedAt("folders") === 0) {
    seedPrefUpdatedAtIfMissing("folders");
  }
  return found;
}

export function getFolders(): Folder[] {
  if (folders === null) folders = load();
  return folders;
}

function commit(next: Folder[], options: { touch?: boolean; remoteUpdatedAt?: number } = {}) {
  const { touch = true, remoteUpdatedAt } = options;
  folders = next;
  if (typeof window !== "undefined") {
    try {
      if (next.length) localStorage.setItem(KEY, JSON.stringify(next));
      else localStorage.removeItem(KEY);
    } catch {
      // Private mode / quota: the in-memory list still works this session.
    }
  }
  if (remoteUpdatedAt !== undefined) {
    setPrefUpdatedAt("folders", remoteUpdatedAt);
  } else if (touch) {
    touchPrefUpdatedAt("folders");
  }
  listeners.forEach((l) => l());
}

function makeFolderId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `f_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `f_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

/** External store hook for user-created library folders. */
export function useFolders(): Folder[] {
  return useExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => {
        listeners.delete(cb);
      };
    },
    getFolders,
    () => EMPTY,
  );
}

function loadActiveFolderId(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(ACTIVE_FOLDER_KEY);
    if (typeof raw !== "string") return null;
    const trimmed = raw.trim();
    return trimmed && trimmed.length <= 64 ? trimmed : null;
  } catch {
    return null;
  }
}

export function getActiveFolderId(): string | null {
  if (activeFolderId === undefined) activeFolderId = loadActiveFolderId();
  return activeFolderId;
}

function commitActiveFolderId(next: string | null) {
  const normalized = typeof next === "string" && next.trim() && next.trim().length <= 64 ? next.trim() : null;
  if (getActiveFolderId() === normalized) return;
  activeFolderId = normalized;
  if (typeof window !== "undefined") {
    try {
      if (normalized) localStorage.setItem(ACTIVE_FOLDER_KEY, normalized);
      else localStorage.removeItem(ACTIVE_FOLDER_KEY);
    } catch {
      // Private mode / quota: the in-memory selection still applies this session.
    }
  }
  activeFolderListeners.forEach((l) => l());
}

export function setActiveFolderId(id: string | null): void {
  commitActiveFolderId(id);
}

/** External store hook for the currently open Library folder id (persisted locally). */
export function useActiveFolderId(): string | null {
  return useExternalStore(
    (cb) => {
      activeFolderListeners.add(cb);
      return () => {
        activeFolderListeners.delete(cb);
      };
    },
    getActiveFolderId,
    () => null,
  );
}

export type FolderMutationResult =
  | { ok: true; folder: Folder }
  | { ok: false; reason: "empty" | "duplicate" };

export function createFolder(rawName: string): FolderMutationResult {
  const name = normalizeFolderName(rawName);
  if (!name) return { ok: false, reason: "empty" };
  const current = getFolders();
  const lower = name.toLowerCase();
  if (current.some((f) => f.name.toLowerCase() === lower)) {
    return { ok: false, reason: "duplicate" };
  }
  const folder: Folder = { id: makeFolderId(), name };
  commit([...current, folder]);
  return { ok: true, folder };
}

export function renameFolder(id: string, rawName: string): FolderMutationResult {
  const name = normalizeFolderName(rawName);
  if (!name) return { ok: false, reason: "empty" };
  const current = getFolders();
  const existing = current.find((f) => f.id === id);
  if (!existing) return { ok: false, reason: "empty" };
  const lower = name.toLowerCase();
  if (current.some((f) => f.id !== id && f.name.toLowerCase() === lower)) {
    return { ok: false, reason: "duplicate" };
  }
  if (existing.name === name) return { ok: true, folder: existing };
  const updated = { ...existing, name };
  commit(current.map((f) => (f.id === id ? updated : f)));
  return { ok: true, folder: updated };
}

export function moveFolder(id: string, dir: -1 | 1): void {
  const current = getFolders();
  const index = current.findIndex((f) => f.id === id);
  if (index < 0) return;
  const target = index + dir;
  if (target < 0 || target >= current.length) return;
  const next = [...current];
  const [moved] = next.splice(index, 1);
  next.splice(target, 0, moved);
  commit(next);
}

export function removeFolder(id: string): { folder: Folder; index: number } | null {
  const current = getFolders();
  const index = current.findIndex((f) => f.id === id);
  if (index < 0) return null;
  const folder = current[index];
  commit(current.filter((f) => f.id !== id));
  if (getActiveFolderId() === id) commitActiveFolderId(null);
  return { folder, index };
}

export function restoreFolder(folder: Folder, index: number): void {
  const current = getFolders();
  if (current.some((f) => f.id === folder.id)) return;
  const lower = folder.name.toLowerCase();
  if (current.some((f) => f.name.toLowerCase() === lower)) return;
  const next = [...current];
  next.splice(Math.min(Math.max(0, index), next.length), 0, folder);
  commit(next);
}

export function importFolders(incoming: readonly Folder[]): number {
  if (!incoming.length) return 0;
  const current = getFolders();
  const ids = new Set(current.map((f) => f.id));
  const names = new Set(current.map((f) => f.name.toLowerCase()));
  const additions: Folder[] = [];
  for (const entry of incoming) {
    if (current.length + additions.length >= MAX_FOLDERS) break;
    const name = normalizeFolderName(entry.name);
    if (!entry.id || !name) continue;
    const lower = name.toLowerCase();
    if (ids.has(entry.id) || names.has(lower)) continue;
    ids.add(entry.id);
    names.add(lower);
    additions.push({ id: entry.id, name });
  }
  if (additions.length) commit([...current, ...additions]);
  return additions.length;
}

/** Apply folders pulled from the cloud (last-write-wins). Returns true if applied. */
export function applyRemoteFolders(raw: unknown, updatedAt: number): boolean {
  if (!Array.isArray(raw) || !Number.isFinite(updatedAt) || updatedAt <= 0) return false;
  getFolders(); // Seed any legacy local folders before comparing timestamps.
  if (updatedAt <= getPrefUpdatedAt("folders")) return false;
  const next = normalizeFoldersList(raw);
  commit(next, { touch: false, remoteUpdatedAt: updatedAt });
  const active = getActiveFolderId();
  if (active && !next.some((f) => f.id === active)) {
    commitActiveFolderId(null);
  }
  return true;
}

export function resetFolders(): void {
  commit(EMPTY, { touch: false });
  commitActiveFolderId(null);
}
