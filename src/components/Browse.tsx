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
import InfiniteScroll from "./InfiniteScroll";
import MediaRow from "./MediaRow";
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
/** One request per column:page, shared by the sentinel and the button. */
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

  const filterOn = filtersActive(discoverFilters);
  const shownIndex = filterOn ? 0 : active;
  const shown = filterOn
    ? columns.find((c) => c.category === "discover") ?? columns[shownIndex]
    : columns[shownIndex];
  const shelf = cache.get(shown.key);
  const list = flattenPages(shelf, filterOn ? UNLIMITED_PAGES : undefined);
  const initial = !shelf?.pages[1];
  // The visible category owns its pagination. Switching pills never fetches
  // the other four, and a late page can only append to the list that asked.
  const cap = filterOn ? UNLIMITED_PAGES : undefined;
  const next = nextSharedPage([shelf], cap);
  const loading = next !== null && inflight.has(keyOf(shown.key, next));
  const loadActive = async () => {
    if (next === null) return;
    await loadPage(shown, next);
  };
  const heading = filterOn ? "Discover · filtered" : SHELVES[shownIndex].label;
  const empty = filterOn ? (
    <Empty title="No matches" hint="Try changing your filters." />
  ) : (
    <p className="py-8 text-xs text-faint">Nothing to show right now</p>
  );

  return (
    <div className="flex flex-1 flex-col">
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
        {next !== null ? <LoadMoreControl loading={loading} onClick={() => void loadActive()} /> : null}
        <InfiniteScroll canLoad={next !== null} loading={loading} onLoadMore={loadActive} />
      </div>
    </div>
  );
}
