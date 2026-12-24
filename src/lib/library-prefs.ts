import { useExternalStore } from "./external-store";
import { touchPrefUpdatedAt } from "./prefs-sync";

export type LibrarySort = "smart" | "recent" | "added" | "title";
export type LibraryEpisodeDisplay = "next" | "last";

export interface LibraryPrefOption<T extends string> {
  value: T;
  label: string;
  /** Trigger subtitle shown in Settings for this selected value. */
  hint: string;
  /** Supporting line under the option label in the dropdown listbox. */
  description: string;
}

export const LIBRARY_SORT_OPTIONS: readonly LibraryPrefOption<LibrarySort>[] = [
  { value: "smart", label: "Smart", hint: "Shows with unwatched episodes first", description: "Unwatched episodes first" },
  { value: "recent", label: "Recent", hint: "Shows with latest activity first", description: "Latest watched or aired" },
  { value: "added", label: "Added", hint: "Shows recently added titles first", description: "Recently added to library" },
  { value: "title", label: "Title", hint: "Shows in alphabetical order", description: "Alphabetical A–Z" },
];

export const LIBRARY_EPISODE_DISPLAY_OPTIONS: readonly LibraryPrefOption<LibraryEpisodeDisplay>[] = [
  { value: "next", label: "Next", hint: "Shows your next unwatched episode (S02E06)", description: "Next unwatched episode (e.g. S02E06)" },
  { value: "last", label: "Last", hint: "Shows the most recently aired episode (S02E08)", description: "Most recently aired (e.g. S02E08)" },
];

export interface LibraryPrefs {
  sort: LibrarySort;
  episodeDisplay: LibraryEpisodeDisplay;
}

const KEY = "tracker:library-prefs";

export const DEFAULT_LIBRARY_PREFS: LibraryPrefs = {
  sort: "smart",
  episodeDisplay: "next",
};

const VALID_SORTS = new Set<LibrarySort>(["smart", "recent", "added", "title"]);
const VALID_EPISODE_DISPLAYS = new Set<LibraryEpisodeDisplay>(["next", "last"]);

let prefs: LibraryPrefs | null = null;
const listeners = new Set<() => void>();

export function normalizeLibraryPrefs(raw: unknown): LibraryPrefs {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return DEFAULT_LIBRARY_PREFS;
  const candidate = raw as Partial<LibraryPrefs>;
  const sort = VALID_SORTS.has(candidate.sort as LibrarySort) ? (candidate.sort as LibrarySort) : DEFAULT_LIBRARY_PREFS.sort;
  const episodeDisplay = VALID_EPISODE_DISPLAYS.has(candidate.episodeDisplay as LibraryEpisodeDisplay)
    ? (candidate.episodeDisplay as LibraryEpisodeDisplay)
    : DEFAULT_LIBRARY_PREFS.episodeDisplay;
  return { sort, episodeDisplay };
}

function load(): LibraryPrefs {
  if (typeof window === "undefined") return DEFAULT_LIBRARY_PREFS;
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return DEFAULT_LIBRARY_PREFS;
    return normalizeLibraryPrefs(JSON.parse(raw));
  } catch {
    return DEFAULT_LIBRARY_PREFS;
  }
}

export function getLibraryPrefs(): LibraryPrefs {
  if (prefs === null) prefs = load();
  return prefs;
}

function commit(next: LibraryPrefs, touch = true) {
  prefs = next;
  if (typeof window !== "undefined") {
    try {
      if (next.sort === DEFAULT_LIBRARY_PREFS.sort && next.episodeDisplay === DEFAULT_LIBRARY_PREFS.episodeDisplay) {
        localStorage.removeItem(KEY);
      } else {
        localStorage.setItem(KEY, JSON.stringify(next));
      }
    } catch {
      // Private mode / quota: the in-memory preference still applies this session.
    }
  }
  if (touch) touchPrefUpdatedAt("settings");
  listeners.forEach((l) => l());
}

export function setLibrarySort(sort: LibrarySort): void {
  const current = getLibraryPrefs();
  if (current.sort === sort) return;
  commit({ ...current, sort });
}

export function setLibraryEpisodeDisplay(episodeDisplay: LibraryEpisodeDisplay): void {
  const current = getLibraryPrefs();
  if (current.episodeDisplay === episodeDisplay) return;
  commit({ ...current, episodeDisplay });
}

export function applyRemoteLibraryPrefs(raw: unknown): void {
  const next = normalizeLibraryPrefs(raw);
  const current = getLibraryPrefs();
  if (current.sort === next.sort && current.episodeDisplay === next.episodeDisplay) return;
  commit(next, false);
}

export function resetLibraryPrefs(): void {
  commit(DEFAULT_LIBRARY_PREFS, false);
}

export function useLibraryPrefs(): LibraryPrefs {
  return useExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => {
        listeners.delete(cb);
      };
    },
    getLibraryPrefs,
    () => DEFAULT_LIBRARY_PREFS,
  );
}
