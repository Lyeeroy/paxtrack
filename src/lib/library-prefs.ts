import { useExternalStore } from "./external-store";
import { touchPrefUpdatedAt } from "./prefs-sync";

export type LibrarySort = "smart" | "recent" | "added" | "title";
export type LibraryEpisodeDisplay = "next" | "last";

export const LIBRARY_SORT_OPTIONS: readonly { value: LibrarySort; label: string }[] = [
  { value: "smart", label: "Smart" },
  { value: "recent", label: "Recent" },
  { value: "added", label: "Added" },
  { value: "title", label: "A–Z" },
];

export const LIBRARY_EPISODE_DISPLAY_OPTIONS: readonly { value: LibraryEpisodeDisplay; label: string }[] = [
  { value: "next", label: "Up next" },
  { value: "last", label: "Last seen" },
];

export interface LibraryPrefs {
  sort: LibrarySort;
  episodeDisplay: LibraryEpisodeDisplay;
  upNextBar: boolean;
}

const KEY = "tracker:library-prefs";

export const DEFAULT_LIBRARY_PREFS: LibraryPrefs = {
  sort: "smart",
  episodeDisplay: "next",
  upNextBar: true,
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
  const upNextBar = typeof candidate.upNextBar === "boolean" ? candidate.upNextBar : DEFAULT_LIBRARY_PREFS.upNextBar;
  return { sort, episodeDisplay, upNextBar };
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
      if (next.sort === DEFAULT_LIBRARY_PREFS.sort && next.episodeDisplay === DEFAULT_LIBRARY_PREFS.episodeDisplay && next.upNextBar === DEFAULT_LIBRARY_PREFS.upNextBar) {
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

export function setUpNextBar(upNextBar: boolean): void {
  const current = getLibraryPrefs();
  if (current.upNextBar === upNextBar) return;
  commit({ ...current, upNextBar });
}

export function applyRemoteLibraryPrefs(raw: unknown): void {
  const next = normalizeLibraryPrefs(raw);
  const current = getLibraryPrefs();
  if (current.sort === next.sort && current.episodeDisplay === next.episodeDisplay && current.upNextBar === next.upNextBar) return;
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
