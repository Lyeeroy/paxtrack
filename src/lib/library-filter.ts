import { statsFor, todayStr } from "./episodes";
import type { EpData, Item, MediaType, Status, TypeFilter } from "./types";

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
): Item[] {
  return items
    .map((item) => ({
      item,
      backlog: statsFor(item, eps[item.id], today).backlog > 0 ? 1 : 0,
      activity: itemActivity(item),
    }))
    .sort((a, b) => b.backlog - a.backlog || b.activity - a.activity)
    .map((entry) => entry.item);
}
