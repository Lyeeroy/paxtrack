import { formatEp, relDay, statsFor, todayStr } from "./episodes";
import type { LibraryEpisodeDisplay, LibrarySort } from "./library-prefs";
import type { EpData, Folder, Item, MediaType, Status, TypeFilter } from "./types";

export const TYPE_FILTER_OPTIONS: readonly { value: TypeFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "anime", label: "Anime" },
  { value: "tv", label: "TV" },
  { value: "movie", label: "Movie" },
];

export function matchesTypeFilter(
  item: { anime: boolean; type: MediaType },
  typeFilter: TypeFilter,
): boolean {
  if (typeFilter === "all") return true;
  return (item.anime ? "anime" : item.type) === typeFilter;
}

export function filterLibraryItems(
  items: readonly Item[],
  query: string,
  typeFilter: TypeFilter,
): Item[] {
  const q = query.trim().toLowerCase();
  if (!q && typeFilter === "all") return items as Item[];
  return items.filter(
    (item) =>
      matchesTypeFilter(item, typeFilter) &&
      (!q || item.title.toLowerCase().includes(q)),
  );
}

/**
 * Scope items to either the default Library self-folder (`folderId === null`,
 * including items whose folderId is missing or no longer exists) or a specific
 * user folder.
 */
export function filterByFolder(
  items: readonly Item[],
  folderId: string | null,
  validFolderIds: ReadonlySet<string>,
): Item[] {
  if (folderId === null) {
    return items.filter((item) => !item.folderId || !validFolderIds.has(item.folderId));
  }
  return items.filter((item) => item.folderId === folderId);
}

export function countByStatus(items: readonly Item[]): Record<Status, number> {
  const counts: Record<Status, number> = {
    watching: 0,
    planned: 0,
    completed: 0,
    dropped: 0,
  };
  for (const item of items) counts[item.status]++;
  return counts;
}

export function countByFolder(
  items: readonly Item[],
  folders: readonly Folder[],
  status?: Status,
): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const f of folders) counts[f.id] = 0;
  for (const item of items) {
    if (status && item.status !== status) continue;
    if (item.folderId && item.folderId in counts) counts[item.folderId]++;
  }
  return counts;
}

export function itemActivity(item: Pick<Item, "addedAt" | "watched">): number {
  let latest = item.addedAt;
  for (const k in item.watched) {
    if (item.watched[k] > latest) latest = item.watched[k];
  }
  return latest;
}

export function sortLibraryItems(
  items: readonly Item[],
  eps: Record<string, EpData>,
  today = todayStr(),
  sort: LibrarySort = "smart",
): Item[] {
  if (sort === "added") {
    return [...items].sort((a, b) => b.addedAt - a.addedAt || a.title.localeCompare(b.title));
  }
  if (sort === "title") {
    return [...items].sort((a, b) => a.title.localeCompare(b.title) || b.addedAt - a.addedAt);
  }
  if (sort === "recent") {
    return items
      .map((item) => ({ item, activity: itemActivity(item) }))
      .sort((a, b) => b.activity - a.activity || a.item.title.localeCompare(b.item.title))
      .map((entry) => entry.item);
  }
  return items
    .map((item) => ({
      item,
      backlog: statsFor(item, eps[item.id], today).backlog > 0 ? 1 : 0,
      activity: itemActivity(item),
    }))
    .sort((a, b) => b.backlog - a.backlog || b.activity - a.activity || a.item.title.localeCompare(b.item.title))
    .map((entry) => entry.item);
}

export function formatLibraryCardSub(
  item: Item,
  data: EpData | undefined,
  episodeDisplay: LibraryEpisodeDisplay,
  today = todayStr(),
): string {
  const st = statsFor(item, data, today);
  if (item.type === "movie") {
    if (item.watched.m) return "Watched";
    if (item.releaseDate && st.aired === 0) return `Releases ${relDay(item.releaseDate, today)}`;
    return "Not watched";
  }
  if (!data) return "Loading episodes…";
  if (episodeDisplay === "last") {
    if (st.lastWatched) {
      const parts = [`Last seen ${formatEp(st.lastWatched)}`];
      if (st.backlog > 1) parts.push(`${st.backlog} behind`);
      const epName = st.lastWatched.name?.trim();
      if (epName) parts.push(epName);
      return parts.join(" · ");
    }
    if (st.total === 0) return "No episodes";
    if (st.upcoming?.air && st.aired === 0) return `${formatEp(st.upcoming)} · ${relDay(st.upcoming.air, today)}`;
    return "Not started";
  }
  if (st.next) {
    const parts = [`Next ${formatEp(st.next)}`];
    if (st.backlog > 1) parts.push(`${st.backlog} behind`);
    const epName = st.next.name?.trim();
    if (epName) parts.push(epName);
    return parts.join(" · ");
  }
  if (st.upcoming?.air) return `${formatEp(st.upcoming)} · ${relDay(st.upcoming.air, today)}`;
  return st.watched >= st.total && st.total > 0 ? "Caught up" : "No episodes";
}
