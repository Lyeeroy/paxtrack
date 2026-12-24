import {
  DEFAULT_DISCOVER_FILTERS,
  discoverCacheKey,
  filtersActive,
  GENRES,
  LANGUAGES,
  normalizeFilters,
  providerLabel,
  type DiscoverFilters,
} from "./discover";
import { useExternalStore } from "./external-store";
import { readStoredArray } from "./storage";

const KEY = "tracker:discover-filter-history";
/** Starred entries are never trimmed; only recent unstarred ones are capped. */
const MAX_UNSTARRED = 8;
const EMPTY: DiscoverHistoryEntry[] = [];

const MAX_LABEL_LEN = 80;

export interface DiscoverHistoryEntry {
  /** Stable key of the filter set, so a repeat use moves the same entry up. */
  id: string;
  filters: DiscoverFilters;
  starred: boolean;
  usedAt: number;
  /** Optional user-defined name for saved/history filter sets. */
  label?: string;
}

let entries: DiscoverHistoryEntry[] | null = null;
const listeners = new Set<() => void>();

function normalizeLabel(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const trimmed = raw.trim().slice(0, MAX_LABEL_LEN);
  return trimmed || undefined;
}

function load(): DiscoverHistoryEntry[] {
  const seen = new Set<string>();
  const found = readStoredArray<DiscoverHistoryEntry>(
    KEY,
    (item): DiscoverHistoryEntry | null => {
      if (!item || typeof item !== "object") return null;
      const saved = item as Partial<DiscoverHistoryEntry> & { filters?: Partial<DiscoverFilters> };
      const f = normalizeFilters({
        ...DEFAULT_DISCOVER_FILTERS,
        type: saved.filters?.type ?? "",
        sort: saved.filters?.sort ?? "popularity",
        genre: Array.isArray(saved.filters?.genre) ? saved.filters.genre : [],
        excludeGenre: Array.isArray(saved.filters?.excludeGenre) ? saved.filters.excludeGenre : [],
        providers: Array.isArray(saved.filters?.providers) ? saved.filters.providers : [],
        watchRegion: typeof saved.filters?.watchRegion === "string" ? saved.filters.watchRegion : "",
        language: typeof saved.filters?.language === "string" ? saved.filters.language : "",
        minRating: Number(saved.filters?.minRating) || 0,
        yearFrom: typeof saved.filters?.yearFrom === "string" ? saved.filters.yearFrom : "",
        yearTo: typeof saved.filters?.yearTo === "string" ? saved.filters.yearTo : "",
      });
      if (!filtersActive(f)) return null;
      const id = discoverCacheKey(f);
      if (seen.has(id)) return null;
      seen.add(id);
      const label = normalizeLabel(saved.label);
      return {
        id,
        filters: f,
        starred: saved.starred === true,
        usedAt: Number(saved.usedAt) || 0,
        ...(label ? { label } : {}),
      };
    },
    EMPTY,
  );
  // Corrupt JSON or storage disabled: an empty history is harmless.
  return found === EMPTY ? found : found.sort((a, b) => b.usedAt - a.usedAt);
}

function snapshot(): DiscoverHistoryEntry[] {
  if (entries === null) entries = load();
  return entries;
}

function commit(next: DiscoverHistoryEntry[]) {
  entries = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // Private mode / quota: the in-memory history still works this session.
  }
  listeners.forEach((l) => l());
}

/** Same external-store shape as the other localStorage-backed modules. */
export function useDiscoverFilterHistory(): DiscoverHistoryEntry[] {
  return useExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => {
        listeners.delete(cb);
      };
    },
    snapshot,
    () => EMPTY,
  );
}

/** Called when the filter drawer closes: remember the set the user just used. */
export function recordDiscoverFilters(filters: DiscoverFilters) {
  if (!filtersActive(filters)) return;
  const f = normalizeFilters(filters);
  const id = discoverCacheKey(f);
  const now = Date.now();
  const current = snapshot();
  const existing = current.find((e) => e.id === id);
  const starred = current.filter((e) => e.starred);
  const recent = current.filter((e) => !e.starred && e.id !== id).slice(0, MAX_UNSTARRED - 1);
  const kept = starred.filter((e) => e.id !== id);
  commit(
    [
      {
        id,
        filters: f,
        starred: existing?.starred ?? false,
        usedAt: now,
        ...(existing?.label ? { label: existing.label } : {}),
      },
      ...kept,
      ...recent,
    ].sort((a, b) => b.usedAt - a.usedAt),
  );
}

export function toggleDiscoverHistoryStar(id: string) {
  commit(snapshot().map((e) => (e.id === id ? { ...e, starred: !e.starred } : e)));
}

export function renameDiscoverHistoryEntry(id: string, label: string) {
  const nextLabel = normalizeLabel(label);
  commit(
    snapshot().map((e) => {
      if (e.id !== id) return e;
      if (nextLabel) return { ...e, label: nextLabel };
      const rest = { ...e };
      delete rest.label;
      return rest;
    }),
  );
}

export function removeDiscoverHistoryEntry(id: string): DiscoverHistoryEntry | null {
  const current = snapshot();
  const target = current.find((e) => e.id === id) ?? null;
  if (!target) return null;
  commit(current.filter((e) => e.id !== id));
  return target;
}

export function restoreDiscoverHistoryEntries(items: DiscoverHistoryEntry[]) {
  if (!items.length) return;
  const current = snapshot();
  const existingIds = new Set(current.map((e) => e.id));
  const additions = items.filter((e) => !existingIds.has(e.id));
  if (!additions.length) return;
  commit([...current, ...additions].sort((a, b) => b.usedAt - a.usedAt));
}

/** Clears recent (unstarred) entries while keeping all starred entries intact. */
export function clearDiscoverHistory(): DiscoverHistoryEntry[] {
  const current = snapshot();
  const removed = current.filter((e) => !e.starred);
  if (!removed.length) return [];
  commit(current.filter((e) => e.starred));
  return removed;
}

/** One-line summary for a history row, e.g. "Movies · Action · Netflix · English · 7+ · 2020–2024". */
export function describeDiscoverFilters(f: DiscoverFilters) {
  const parts: string[] = [];
  if (f.type) parts.push(f.type === "tv" ? "TV series" : "Movies");
  if (f.sort === "rating") parts.push("Top rated");
  else if (f.sort === "newest") parts.push("Newest");
  if (f.genre.length) {
    const names = f.genre
      .map((id) => GENRES[f.type || "tv"].find((g) => g.id === id)?.label)
      .filter((name): name is string => !!name);
    parts.push(names.length ? names.join(" + ") : `${f.genre.length} genres`);
  }
  if (f.excludeGenre.length) {
    const names = f.excludeGenre
      .map((id) => GENRES[f.type || "tv"].find((g) => g.id === id)?.label)
      .filter((name): name is string => !!name);
    parts.push(
      names.length
        ? `Without ${names.join(" + ")}`
        : `Without ${f.excludeGenre.length} genre${f.excludeGenre.length === 1 ? "" : "s"}`,
    );
  }
  if (f.providers.length) {
    const names = f.providers.map(providerLabel);
    const label = names.join(" / ");
    parts.push(f.watchRegion ? `${label} (${f.watchRegion})` : label);
  }
  if (f.language) parts.push(LANGUAGES.find((l) => l.code === f.language)?.label ?? f.language);
  if (f.minRating) parts.push(`${f.minRating}+`);
  if (f.yearFrom && f.yearTo) parts.push(`${f.yearFrom}–${f.yearTo}`);
  else if (f.yearFrom) parts.push(`From ${f.yearFrom}`);
  else if (f.yearTo) parts.push(`Before ${f.yearTo}`);
  return parts.join(" · ") || "All titles";
}
