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
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  DEFAULT_TIMEFRAMES,
  timeFramesFor,
  type BrowseNonDiscoverCategory,
  type DefaultTimeFrames,
  type TimeFrame,
} from "@/lib/browse-timeframes";
import { discoverCacheKey, discoverQuery, filtersActive, type DiscoverFilters } from "@/lib/discover";
import { byId, itemId, type Category, type Item, type MediaType, type SearchResult } from "@/lib/types";
import {
  flattenPages,
  nextSharedPage,
  uniqueResults,
  UNLIMITED_PAGES,
  type PagedResults,
} from "@/lib/paged";
import { cn } from "@/lib/utils";
import InfiniteScroll, { type LoadMoreOutcome } from "./InfiniteScroll";
import MediaRow from "./MediaRow";
import { Empty, IconSwap, SectionHeading, SkeletonRows } from "./ui";

const SHELVES: { key: Category; label: string }[] = [
  { key: "discover", label: "Discover" },
  { key: "trending", label: "Trending" },
  { key: "popular", label: "Popular" },
  { key: "top-rated", label: "Top rated" },
  { key: "in-cinema", label: "In cinema" },
];

function shelfLabel(category: Category, mediaType: MediaType): string {
  if (category === "in-cinema") return mediaType === "tv" ? "On TV" : "In cinema";
  return SHELVES.find((s) => s.key === category)?.label ?? "";
}

type Column = { category: Category; key: string; query: string };

/** Page slots per column, kept across search-query changes and tab switches. */
const cache = new Map<string, PagedResults>();
/** One request per column:page, shared by the sentinel and the button. */
const inflight = new Map<string, Promise<LoadMoreOutcome>>();

function keyOf(key: string, page: number) {
  return `${key}:${page}`;
}

/**
 * Discover gets its own cache key per filter set when filtered, or per Browse
 * medium when unfiltered, so changing a filter or medium never collides in cache.
 */
function columnsFor(filters: DiscoverFilters, timeFrames: DefaultTimeFrames, mediaType: MediaType): Column[] {
  const filterOn = filtersActive(filters);
  const discoverKey = filterOn ? discoverCacheKey(filters) : `discover:${mediaType}`;
  const discoverQueryString = filterOn
    ? new URLSearchParams(discoverQuery(filters)).toString()
    : `category=discover&type=${mediaType}`;
  return SHELVES.map((s) => {
    if (s.key === "discover") {
      return { category: s.key, key: discoverKey, query: discoverQueryString };
    }
    const tf = timeFrames[s.key];
    return {
      category: s.key,
      key: `${s.key}:${mediaType}:${tf}`,
      query: `category=${s.key}&type=${mediaType}&timeFrame=${tf}`,
    };
  });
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
  const [mediaType, setMediaType] = useState<MediaType>("tv");
  const [timeFrames, setTimeFrames] = useState<DefaultTimeFrames>(DEFAULT_TIMEFRAMES);
  const pillRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const tracked = useMemo(() => byId(items), [items]);
  const columns = useMemo(
    () => columnsFor(discoverFilters, timeFrames, mediaType),
    [discoverFilters, timeFrames, mediaType],
  );
  const prevFilterKey = useRef(discoverCacheKey(discoverFilters));
  const reduce = useReducedMotion() ?? false;

  /** Fetch one page, deduping every caller through the same promise. */
  const loadPage = useCallback(
    async (column: Column, page: number): Promise<LoadMoreOutcome> => {
      if (cache.get(column.key)?.pages[page]) return { ok: true };
      const id = keyOf(column.key, page);
      const running = inflight.get(id);
      if (running) return running;
      const task = (async (): Promise<LoadMoreOutcome> => {
        try {
          const cursor = page > 1 ? cache.get(column.key)?.cursors?.[page - 1] : undefined;
          const cursorParam = cursor ? `&cursor=${encodeURIComponent(cursor)}` : "";
          const res = await fetch(`/api/tmdb/browse?${column.query}&page=${page}${cursorParam}`);
          if (!res.ok) {
            const retryAfterSec = Number(res.headers.get("Retry-After") ?? 0);
            return { ok: false, retryAfterMs: Number.isFinite(retryAfterSec) && retryAfterSec > 0 ? retryAfterSec * 1000 : undefined };
          }
          const json = (await res.json()) as {
            results: SearchResult[];
            page: number;
            totalPages: number;
            nextCursor?: string | null;
          };
          const current = cache.get(column.key) ?? { pages: {}, totalPages: 0 };
          cache.set(column.key, {
            pages: { ...current.pages, [json.page]: uniqueResults(json.results) },
            totalPages: json.totalPages,
            ...(json.nextCursor !== undefined
              ? { cursors: { ...current.cursors, [json.page]: json.nextCursor } }
              : current.cursors
                ? { cursors: current.cursors }
                : {}),
          });
          return { ok: true };
        } catch {
          return { ok: false };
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

  // First page for every active column. Cached columns skip the request entirely;
  // a Discover filter change debounces briefly so dragging the year slider is one request.
  useEffect(() => {
    const nextFilterKey = discoverCacheKey(discoverFilters);
    const filterChanged = prevFilterKey.current !== nextFilterKey;
    prevFilterKey.current = nextFilterKey;
    const delay = filterChanged && filtersActive(discoverFilters) ? 200 : 0;
    const t = setTimeout(() => {
      for (const column of columns) {
        if (!cache.get(column.key)?.pages[1]) void loadPage(column, 1);
      }
    }, delay);
    return () => clearTimeout(t);
  }, [columns, discoverFilters, loadPage]);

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

  const selectMediaType = useCallback((nextType: MediaType) => {
    setMediaType((prev) => (prev === nextType ? prev : nextType));
  }, []);

  const selectTimeFrame = useCallback(
    (category: BrowseNonDiscoverCategory, tf: TimeFrame) => {
      setTimeFrames((prev) => (prev[category] === tf ? prev : { ...prev, [category]: tf }));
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
  const list = flattenPages(shelf, UNLIMITED_PAGES);
  const initial = !shelf?.pages[1];
  // The visible category owns its pagination. Switching pills never fetches
  // the other four, and a late page can only append to the list that asked.
  const next = nextSharedPage([shelf], UNLIMITED_PAGES);
  const loading = !initial && next !== null && inflight.has(keyOf(shown.key, next));
  const loadActive = async (): Promise<LoadMoreOutcome> => {
    if (next === null) return { ok: true };
    return loadPage(shown, next);
  };
  const heading = filterOn ? "Discover · filtered" : shelfLabel(SHELVES[shownIndex].key, mediaType);
  const empty = filterOn ? (
    <Empty title="No matches" hint="Try changing your filters." />
  ) : (
    <p className="py-8 text-xs text-faint">Nothing to show right now</p>
  );

  const timeFrameOptions = filterOn ? [] : timeFramesFor(shown.category, mediaType);
  const activeTimeFrame =
    shown.category === "discover" ? undefined : timeFrames[shown.category];

  return (
    <div className="flex flex-1 flex-col">
      {filterOn ? null : (
        <>
          <div className="flex items-center pb-2 pt-1">
            <div className="relative min-w-0 flex-1">
              <div
                role="tablist"
                aria-label="Browse categories"
                className="no-scrollbar flex gap-1.5 overflow-x-auto overscroll-x-contain pl-4 pr-6"
              >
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
                      {shelfLabel(s.key, mediaType)}
                    </button>
                  );
                })}
              </div>
              <div
                className="pointer-events-none absolute inset-y-0 right-0 w-6 bg-gradient-to-l from-background to-transparent"
                aria-hidden="true"
              />
            </div>
            <button
              type="button"
              onClick={() => selectMediaType(mediaType === "tv" ? "movie" : "tv")}
              aria-label={mediaType === "tv" ? "Showing TV. Switch to Movie" : "Showing Movie. Switch to TV"}
              className="mr-4 flex h-9 shrink-0 items-center gap-1.5 border-l border-line pl-3 text-[13px] font-medium text-fg active:opacity-70"
            >
              <span className="size-1.5 rounded-full bg-accent" aria-hidden="true" />
              <span>{mediaType === "tv" ? "TV" : "Movie"}</span>
              <IconSwap className="size-3.5 text-faint" />
            </button>
          </div>
          <AnimatePresence mode="wait" initial={false}>
            {timeFrameOptions.length > 0 ? (
              <motion.div
                key="timeframe-bar"
                initial={{ opacity: 0, height: 0, y: reduce ? 0 : -6 }}
                animate={{ opacity: 1, height: "auto", y: 0 }}
                exit={{ opacity: 0, height: 0, y: reduce ? 0 : -6 }}
                transition={{ duration: reduce ? 0 : 0.16, ease: "easeOut" }}
                className="overflow-hidden"
              >
                <div
                  role="radiogroup"
                  aria-label={`${heading} time frame`}
                  className="no-scrollbar flex gap-1.5 overflow-x-auto overscroll-x-contain px-4 pb-2 pt-0.5"
                >
                  {timeFrameOptions.map((opt) => {
                    const selected = activeTimeFrame === opt.key;
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        onClick={() => selectTimeFrame(shown.category as BrowseNonDiscoverCategory, opt.key)}
                        className={cn(
                          "h-9 shrink-0 whitespace-nowrap rounded-full px-3.5 text-[13px] transition-colors active:scale-95",
                          selected
                            ? "bg-accent font-medium text-black"
                            : "bg-surface text-dim active:bg-raised",
                        )}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </motion.div>
            ) : null}
          </AnimatePresence>
        </>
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
            <SkeletonRows count={20} />
          </div>
        ) : list.length ? (
          <ul className="space-y-2 px-4">
            {list.map((r, i) => {
              const id = itemId(r.type, r.tmdbId);
              // TMDB repeats titles across pages, so the id alone is not
              // unique here. Pages only append, making the position stable.
              return (
                <li key={`${i}-${id}`} className="cv overflow-hidden rounded-2xl">
                  <MediaRow result={r} have={tracked.get(id)} onOpen={openFromRow} />
                </li>
              );
            })}
          </ul>
        ) : (
          empty
        )}
        <InfiniteScroll
          canLoad={!initial && next !== null}
          loading={loading}
          scrollRef={scrollRef}
          resetKey={shown.key}
          onLoadMore={loadActive}
        />
      </div>
    </div>
  );
}
