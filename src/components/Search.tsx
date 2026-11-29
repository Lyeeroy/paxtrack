"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { motion, useReducedMotion } from "motion/react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import {
  DEFAULT_DISCOVER_FILTERS,
  filtersActive as discoverFiltersActive,
  type DiscoverFilters,
} from "@/lib/discover";
import type { Item, SearchResult } from "@/lib/types";
import { uniqueResults } from "@/lib/paged";
import Browse from "./Browse";
import { DiscoverFilterSheet } from "./DiscoverFilters";
import MediaRow from "./MediaRow";
import PullUpToLoad from "./PullUpToLoad";
import { DEFAULT_FILTERS, filtersActive, matchesFilters, SearchFilterSheet, type SearchFilterState } from "./SearchFilters";
import { Empty, IconClose, IconFilterList, IconSearch, ScreenHeader } from "./ui";

interface SearchPage {
  results: SearchResult[];
  page: number;
  totalPages: number;
}

/** One entry per query: the accumulated pages, so returning to a tab restores every loaded result. */
const cache = new Map<string, SearchPage>();
let lastQuery = "";

export default function Search({
  items,
  onOpen,
  inputRef,
  scrollRef,
  pagerRef,
  onSettleTab,
}: {
  items: Item[];
  onOpen: (id: string, preview?: Item) => void;
  inputRef: RefObject<HTMLInputElement | null>;
  /** The page's vertical scroller, so pulls read the right edge. */
  scrollRef: RefObject<HTMLElement | null>;
  pagerRef?: RefObject<HTMLDivElement | null>;
  onSettleTab?: (target: number, releaseVx: number) => void;
}) {
  const cached = cache.get(lastQuery.trim());
  const [q, setQ] = useState(lastQuery);
  const [results, setResults] = useState<SearchResult[]>(cached?.results ?? []);
  const [page, setPage] = useState(cached?.page ?? 0);
  const [totalPages, setTotalPages] = useState(cached?.totalPages ?? 0);
  const [state, setState] = useState<"idle" | "loading" | "error" | "offline">("idle");
  const [loadingMore, setLoadingMore] = useState(false);
  // Search filters apply to loaded rows only; Discover filters change the feed
  // and turn the Browse carousel into a single full-width result list.
  const [filters, setFilters] = useState<SearchFilterState>(DEFAULT_FILTERS);
  const [filterOpen, setFilterOpen] = useState(false);
  const [discoverFilters, setDiscoverFilters] = useState<DiscoverFilters>(DEFAULT_DISCOVER_FILTERS);
  const [discoverFilterOpen, setDiscoverFilterOpen] = useState(false);
  const reduce = useReducedMotion() ?? false;
  const browsing = !q.trim();
  const headerFilterActive = browsing ? discoverFiltersActive(discoverFilters) : filtersActive(filters);
  const closeSheets = () => {
    setFilterOpen(false);
    setDiscoverFilterOpen(false);
  };
  const seq = useRef(0);
  const loadingMoreRef = useRef(false);

  useEffect(() => {
    lastQuery = q;
    const key = q.trim();
    const id = ++seq.current;
    const hit = key ? cache.get(key) : undefined;
    /* eslint-disable react-hooks/set-state-in-effect -- restore cache / clear stale results synchronously before the debounced fetch */
    loadingMoreRef.current = false;
    setLoadingMore(false);
    setResults(hit?.results ?? []);
    setPage(hit?.page ?? 0);
    setTotalPages(hit?.totalPages ?? 0);
    // Show "Searching…" through the debounce too; flickering "No results" →
    // "Searching…" inside 200 ms is unreadable and delays nothing.
    setState(key && !hit ? "loading" : "idle");
    /* eslint-enable react-hooks/set-state-in-effect */
    // An empty query shows the Browse columns, not a vertical trending list.
    if (!key || hit) return;
    const t = setTimeout(
      async () => {
        if (!navigator.onLine) {
          setState("offline");
          return;
        }
        setState("loading");
        try {
          const res = await fetch(`/api/tmdb/search?q=${encodeURIComponent(key)}&page=1`);
          if (!res.ok) throw new Error();
          const data = (await res.json()) as SearchPage;
          if (id !== seq.current) return;
          const next = { results: uniqueResults(data.results), page: data.page, totalPages: data.totalPages };
          cache.set(key, next);
          setResults(next.results);
          setPage(next.page);
          setTotalPages(next.totalPages);
          setState("idle");
        } catch {
          if (id === seq.current) setState("error");
        }
      },
      // Shorter than the old 350 ms: on a first visit the user otherwise
      // waits debounce + fetch before anything displays.
      200,
    );
    return () => clearTimeout(t);
  }, [q]);

  const loadMore = useCallback(async () => {
    if (loadingMoreRef.current) return;
    const key = q.trim();
    const current = cache.get(key);
    if (!current || !current.totalPages || current.page >= current.totalPages) return;
    const nextPage = current.page + 1;
    const id = seq.current;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    try {
      const res = await fetch(`/api/tmdb/search?q=${encodeURIComponent(key)}&page=${nextPage}`);
      if (!res.ok) throw new Error();
      const data = (await res.json()) as SearchPage;
      if (id !== seq.current) return;
      const next = {
        results: uniqueResults([...current.results, ...data.results]),
        page: data.page,
        totalPages: data.totalPages,
      };
      cache.set(key, next);
      setResults(next.results);
      setPage(next.page);
      setTotalPages(next.totalPages);
    } catch {
      /* Keep the Load more control so the user can retry. */
    } finally {
      if (id === seq.current) {
        loadingMoreRef.current = false;
        setLoadingMore(false);
      }
    }
  }, [q]);

  const openFiltersFromPull = useCallback(async () => {
    if (browsing) setDiscoverFilterOpen(true);
    else setFilterOpen(true);
  }, [browsing]);

  const tracked = new Map(items.map((i) => [i.id, i]));
  // Pulling loads raw pages; if filters hide everything the user can still pull
  // for more, so canPull deliberately uses the unfiltered count.
  const visibleResults = results.filter((r) => matchesFilters(r, tracked.get(`${r.type}-${r.tmdbId}`), filters));
  const canPull = results.length > 0 && page < totalPages && state === "idle" && !loadingMore;

  // Mutually exclusive placeholder states, collapsed to one keyed node so the
  // entrance animation swaps them without touching the results list.
  let emptyKey: string | null = null;
  let emptyNode: ReactNode = null;
  if (state === "offline") {
    emptyKey = "offline";
    emptyNode = <Empty title="You're offline" hint="Search needs a connection. Your library works offline." />;
  } else if (state === "error") {
    emptyKey = "error";
    emptyNode = <Empty title="Couldn't reach TMDB" hint="Try again in a moment." />;
  } else if (state === "loading" && !results.length) {
    emptyKey = "searching";
    emptyNode = <Empty title="Searching…" />;
  } else if (state === "idle" && !results.length) {
    emptyKey = "no-results";
    emptyNode = <Empty title="No results" />;
  } else if (state === "idle" && results.length && !visibleResults.length) {
    emptyKey = "no-matches";
    emptyNode = <Empty title="No matches" hint="Try changing your filters." />;
  }

  return (
    <div className="flex min-h-full flex-col">
      {/* Pull down from the top: the whole Search screen lifts, chevron opens filters. */}
      <PullUpToLoad
        className="flex flex-1 flex-col"
        canLoad={!filterOpen && !discoverFilterOpen}
        onLoad={openFiltersFromPull}
        resetKey={`${browsing ? "browse" : "results"}:${filterOpen || discoverFilterOpen ? "open" : "closed"}`}
        direction="down"
        scrollRef={scrollRef}
        actionLabel="open filters"
        busyLabel="Opening filters"
        indicator="chevron"
        allowTyping
      >
      <ScreenHeader
        title="Search"
        right={
          <Button
            variant="ghost"
            type="button"
            onClick={() => (browsing ? setDiscoverFilterOpen(true) : setFilterOpen(true))}
            aria-label={browsing ? "Discover filters" : "Search filters"}
            aria-haspopup="dialog"
            aria-expanded={browsing ? discoverFilterOpen : filterOpen}
            className={cn(
              "-mb-1 flex size-11 shrink-0 items-center justify-center rounded-full border-0 bg-transparent p-0 hover:bg-transparent active:bg-raised dark:hover:bg-transparent",
              headerFilterActive ? "text-accent hover:text-accent" : "text-dim hover:text-fg",
            )}
          >
            <IconFilterList className="size-5 translate-y-[5px]" />
          </Button>
        }
      />
      <div className="px-4 pb-3 pt-1">
        <label className="flex h-11 items-center gap-2 overflow-hidden rounded-xl bg-surface px-3 text-dim focus-within:ring-1 focus-within:ring-accent/60">
          <IconSearch className="h-5 w-5 shrink-0" />
          <Input
            ref={inputRef}
            type="search"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              closeSheets();
            }}
            placeholder="Anime, TV shows, movies"
            aria-label="Search titles"
            enterKeyHint="search"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            className="h-full min-w-0 flex-1 rounded-none border-0 bg-transparent px-0 py-0 text-[16px] text-fg outline-none placeholder:text-faint focus-visible:border-transparent focus-visible:ring-0 md:text-[16px] dark:bg-transparent"
          />
          {q ? (
            <Button
              variant="ghost"
              type="button"
              onClick={() => {
                setQ("");
                closeSheets();
                // Keep the keyboard up so the next query needs no extra tap.
                inputRef.current?.focus();
              }}
              aria-label="Clear search"
              className="-mr-2.5 flex size-11 shrink-0 items-center justify-center rounded-full border-0 bg-transparent p-0 text-dim hover:bg-transparent hover:text-fg active:bg-raised dark:hover:bg-transparent"
            >
              <IconClose className="size-5" />
            </Button>
          ) : null}
        </label>
      </div>

      {browsing ? (
        <Browse
          items={items}
          onOpen={onOpen}
          discoverFilters={discoverFilters}
          scrollRef={scrollRef}
          pagerRef={pagerRef}
          onSettleTab={onSettleTab}
        />
      ) : (
        <PullUpToLoad canLoad={canPull} onLoad={loadMore} scrollRef={scrollRef}>
          {/* Entrance only: an exiting placeholder would sit over live rows and
              delay the instant feedback this app is built around. */}
          {emptyKey ? (
            <motion.div
              key={emptyKey}
              initial={{ opacity: 0, y: reduce ? 0 : 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: reduce ? 0 : 0.16, ease: "easeOut" }}
            >
              {emptyNode}
            </motion.div>
          ) : null}

          <ul>
            {visibleResults.map((r) => {
              const id = `${r.type}-${r.tmdbId}`;
              return (
                <li key={id} className="cv px-4">
                  <MediaRow result={r} have={tracked.get(id)} onOpen={onOpen} />
                </li>
              );
            })}
          </ul>

          {results.length > 0 && page < totalPages ? (
            <div className="hidden px-4 py-6 text-center sm:block">
              {loadingMore ? (
                <p role="status" className="text-xs text-faint">
                  Loading more…
                </p>
              ) : (
                <Button
                  variant="ghost"
                  data-pull-allow-click
                  onClick={() => void loadMore()}
                  className="h-10 rounded-full border-0 bg-surface px-4 font-normal text-[13px] text-dim hover:bg-surface hover:text-dim active:bg-raised dark:hover:bg-surface"
                >
                  Load more
                </Button>
              )}
            </div>
          ) : null}
        </PullUpToLoad>
      )}
      </PullUpToLoad>

      <SearchFilterSheet
        open={filterOpen && !browsing}
        onClose={() => setFilterOpen(false)}
        filters={filters}
        onChange={setFilters}
        subtitle={`${visibleResults.length} of ${results.length} shown`}
      />
      <DiscoverFilterSheet
        open={discoverFilterOpen && browsing}
        onClose={() => setDiscoverFilterOpen(false)}
        filters={discoverFilters}
        onChange={setDiscoverFilters}
      />
    </div>
  );
}
