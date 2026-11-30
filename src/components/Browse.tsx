"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type KeyboardEvent,
  type RefObject,
} from "react";
import { discoverCacheKey, discoverQuery, filtersActive, type DiscoverFilters } from "@/lib/discover";
import { byId, itemId, type Category, type Item, type SearchResult } from "@/lib/types";
import {
  flattenPages,
  nextSharedPage,
  uniqueResults,
  UNLIMITED_PAGES,
  type PagedResults,
} from "@/lib/paged";
import { cn } from "@/lib/utils";
import { Skeleton } from "@/components/ui/skeleton";
import MediaRow from "./MediaRow";
import PullUpToLoad from "./PullUpToLoad";
import { Empty, LoadMoreControl, SectionHeading } from "./ui";

const SHELVES: { key: Category; label: string }[] = [
  { key: "discover", label: "Discover" },
  { key: "trending", label: "Trending" },
  { key: "popular", label: "Popular" },
  { key: "top-rated", label: "Top rated" },
  { key: "in-cinema", label: "In cinema" },
];

type Column = { category: Category; key: string; query: string };

/** Page slots per column, kept across search-query changes and tab switches. */
const cache = new Map<string, PagedResults>();
/** One request per column:page, shared by the pull and the button. */
const inflight = new Map<string, Promise<void>>();

function keyOf(key: string, page: number) {
  return `${key}:${page}`;
}

/**
 * Discover gets its own cache key per filter set so changing a filter never
 * refetches (or lengthens) the four untouched columns.
 */
function columnsFor(filters: DiscoverFilters): Column[] {
  const discoverKey = discoverCacheKey(filters);
  const discoverQueryString = new URLSearchParams(discoverQuery(filters)).toString();
  return SHELVES.map((s) =>
    s.key === "discover"
      ? { category: s.key, key: discoverKey, query: discoverQueryString }
      : { category: s.key, key: s.key, query: `category=${s.key}` },
  );
}

function SkeletonRows({ count }: { count: number }) {
  return (
    <>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="flex items-center gap-3 border-b border-line/60 py-2.5">
          <Skeleton className="h-16 w-11 shrink-0 rounded-md bg-surface" />
          <div className="flex flex-1 flex-col gap-2">
            <Skeleton className="h-3 w-3/4 rounded bg-surface" />
            <Skeleton className="h-2.5 w-1/2 rounded bg-surface" />
          </div>
        </div>
      ))}
    </>
  );
}

export default function Browse({
  items,
  onOpen,
  discoverFilters,
  scrollRef,
}: {
  items: Item[];
  onOpen: (id: string, preview?: Item) => void;
  /** Active Discover filters: a non-default set shows the filtered full-width list. */
  discoverFilters: DiscoverFilters;
  /** The page's vertical scroller, so the pull reads the right edge. */
  scrollRef: RefObject<HTMLElement | null>;
}) {
  const [, bump] = useReducer((n: number) => n + 1, 0);
  const [active, setActive] = useState(0);
  const pillRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const tracked = byId(items);
  const columns = useMemo(() => columnsFor(discoverFilters), [discoverFilters]);
  const firstLoad = useRef(true);

  /** Fetch one page, deduping every caller through the same promise. */
  const loadPage = useCallback(
    async (column: Column, page: number) => {
      if (cache.get(column.key)?.pages[page]) return;
      const id = keyOf(column.key, page);
      const running = inflight.get(id);
      if (running) return running;
      const task = (async () => {
        try {
          const res = await fetch(`/api/tmdb/browse?${column.query}&page=${page}`);
          if (!res.ok) throw new Error();
          const json = (await res.json()) as {
            results: SearchResult[];
            page: number;
            totalPages: number;
          };
          const current = cache.get(column.key) ?? { pages: {}, totalPages: 0 };
          cache.set(column.key, {
            pages: { ...current.pages, [json.page]: uniqueResults(json.results) },
            totalPages: json.totalPages,
          });
        } catch {
          /* Leave the slot empty so the next pull/button retries this page. */
        } finally {
          inflight.delete(id);
          bump();
        }
      })();
      inflight.set(id, task);
      bump();
      return task;
    },
    [bump],
  );

  // First page for every column. Cached columns skip the request entirely;
  // a filter change debounces briefly so typing a year is one request.
  useEffect(() => {
    const delay = firstLoad.current ? 0 : 200;
    firstLoad.current = false;
    const t = setTimeout(() => {
      for (const column of columns) {
        if (!cache.get(column.key)?.pages[1]) void loadPage(column, 1);
      }
    }, delay);
    return () => clearTimeout(t);
  }, [columns, loadPage]);

  const openFromRow = useCallback(
    (id: string, preview?: Item) => {
      onOpen(id, preview);
    },
    [onOpen],
  );

  /** Selecting a category opens its list from the top, never mid-way down. */
  const selectCategory = useCallback(
    (index: number) => {
      setActive(index);
      scrollRef.current?.scrollTo({ top: 0 });
    },
    [scrollRef],
  );

  const onPillKeyDown = (e: KeyboardEvent<HTMLButtonElement>, index: number) => {
    let next: number;
    switch (e.key) {
      case "ArrowLeft":
        next = (index - 1 + SHELVES.length) % SHELVES.length;
        break;
      case "ArrowRight":
        next = (index + 1) % SHELVES.length;
        break;
      case "Home":
        next = 0;
        break;
      case "End":
        next = SHELVES.length - 1;
        break;
      default:
        return;
    }
    e.preventDefault();
    selectCategory(next);
    pillRefs.current[next]?.focus();
  };

  /** One pull/button press loads the same next page for every column that has one. */
  const loadShared = useCallback(async () => {
    const page = nextSharedPage(columns.map((c) => cache.get(c.key)));
    if (page === null) return;
    await Promise.all(
      columns
        .filter((c) => {
          const shelf = cache.get(c.key);
          return !shelf?.pages[page] && (!shelf?.totalPages || shelf.totalPages >= page);
        })
        .map((c) => loadPage(c, page)),
    );
  }, [columns, loadPage]);

  const filterOn = filtersActive(discoverFilters);
  const shownIndex = filterOn ? 0 : active;
  const shown = filterOn
    ? columns.find((c) => c.category === "discover") ?? columns[shownIndex]
    : columns[shownIndex];
  // Unfiltered shelves share the five-page fetch lane; filtered Discover has
  // its own unlimited lane. Both reveal only the pages they actually have.
  const laneColumns = filterOn ? [shown] : columns;
  const shelf = cache.get(shown.key);
  const list = flattenPages(shelf, filterOn ? UNLIMITED_PAGES : undefined);
  const initial = !shelf?.pages[1];
  const next = nextSharedPage(
    laneColumns.map((c) => cache.get(c.key)),
    filterOn ? UNLIMITED_PAGES : undefined,
  );
  const loading = next !== null && laneColumns.some((c) => inflight.has(keyOf(c.key, next)));
  const loadDiscover = useCallback(async () => {
    const column = columns.find((c) => c.category === "discover")!;
    const page = nextSharedPage([cache.get(column.key)], UNLIMITED_PAGES);
    if (page === null) return;
    await loadPage(column, page);
  }, [columns, loadPage]);
  const loadLane = filterOn ? loadDiscover : loadShared;
  const heading = filterOn ? "Discover · filtered" : SHELVES[shownIndex].label;
  const empty = filterOn ? (
    <Empty title="No matches" hint="Try changing your filters." />
  ) : (
    <p className="py-8 text-xs text-faint">Nothing to show right now</p>
  );

  return (
    <PullUpToLoad
      className="flex flex-1 flex-col"
      canLoad={next !== null && !loading}
      onLoad={loadLane}
      resetKey={shown.key}
      scrollRef={scrollRef}
      placement="gap"
    >
      {filterOn ? null : (
        <div role="tablist" aria-label="Browse categories" className="no-scrollbar flex gap-1.5 overflow-x-auto overscroll-x-contain px-4 pb-2 pt-1">
          {SHELVES.map((s, index) => {
            const selected = index === active;
            return (
              <button
                key={s.key}
                ref={(el) => {
                  pillRefs.current[index] = el;
                }}
                type="button"
                role="tab"
                id={`browse-tab-${s.key}`}
                aria-controls="browse-panel"
                aria-selected={selected}
                tabIndex={selected ? 0 : -1}
                onClick={() => selectCategory(index)}
                onKeyDown={(e) => onPillKeyDown(e, index)}
                className={cn(
                  "h-9 shrink-0 whitespace-nowrap rounded-full px-3.5 text-[13px] active:scale-95",
                  selected ? "bg-fg font-medium text-black" : "bg-surface text-dim active:bg-raised",
                )}
              >
                {s.label}
              </button>
            );
          })}
        </div>
      )}
      <div
        role={filterOn ? "region" : "tabpanel"}
        id={filterOn ? undefined : "browse-panel"}
        aria-label={filterOn ? "Filtered Discover" : undefined}
        aria-labelledby={filterOn ? undefined : `browse-tab-${SHELVES[shownIndex].key}`}
        className="flex flex-1 flex-col pt-1"
      >
        <SectionHeading as="h2" className="px-4 pb-2">
          {heading}
        </SectionHeading>
        {initial ? (
          <div className="px-4">
            <SkeletonRows count={6} />
          </div>
        ) : list.length ? (
          <ul>
            {list.map((r, i) => {
              const id = itemId(r.type, r.tmdbId);
              // TMDB repeats titles across pages, so the id alone is not
              // unique here. Pages only append, making the position stable.
              return (
                <li key={`${i}-${id}`} className="cv px-4">
                  <MediaRow result={r} have={tracked.get(id)} onOpen={openFromRow} />
                </li>
              );
            })}
          </ul>
        ) : (
          empty
        )}
        {loading && !initial ? (
          <div className="px-4">
            <SkeletonRows count={6} />
          </div>
        ) : null}
        {next !== null ? <LoadMoreControl loading={loading} onClick={() => void loadLane()} /> : null}
      </div>
    </PullUpToLoad>
  );
}
