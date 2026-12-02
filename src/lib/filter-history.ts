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

export interface DiscoverHistoryEntry {
  /** Stable key of the filter set, so a repeat use moves the same entry up. */
  id: string;
  filters: DiscoverFilters;
  starred: boolean;
  usedAt: number;
}

let entries: DiscoverHistoryEntry[] | null = null;
const listeners = new Set<() => void>();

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
        genre: Array.isArray(saved.filters?.genre) ? saved.filters.genre : [],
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
      return {
        id,
        filters: f,
        starred: saved.starred === true,
        usedAt: Number(saved.usedAt) || 0,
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
  const starred = current.filter((e) => e.starred);
  const recent = current.filter((e) => !e.starred && e.id !== id).slice(0, MAX_UNSTARRED - 1);
  const kept = starred.filter((e) => e.id !== id);
  commit(
    [{ id, filters: f, starred: current.find((e) => e.id === id)?.starred ?? false, usedAt: now }, ...kept, ...recent].sort(
      (a, b) => b.usedAt - a.usedAt,
    ),
  );
}

export function toggleDiscoverHistoryStar(id: string) {
  commit(snapshot().map((e) => (e.id === id ? { ...e, starred: !e.starred } : e)));
}

export function clearDiscoverHistory() {
  commit([]);
}

/** One-line summary for a history row, e.g. "Movies · Action · Netflix · English · 7+ · 2020–2024". */
export function describeDiscoverFilters(f: DiscoverFilters) {
  const parts: string[] = [];
  if (f.type) parts.push(f.type === "tv" ? "TV series" : "Movies");
  if (f.genre.length) {
    const names = f.genre
      .map((id) => GENRES[f.type || "tv"].find((g) => g.id === id)?.label)
      .filter((name): name is string => !!name);
    parts.push(names.length ? names.join(" + ") : `${f.genre.length} genres`);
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
