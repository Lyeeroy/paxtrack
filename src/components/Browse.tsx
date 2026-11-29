"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";
import { discoverCacheKey, discoverQuery, filtersActive, type DiscoverFilters } from "@/lib/discover";
import type { Item, SearchResult } from "@/lib/types";
import {
  flattenPages,
  nextSharedPage,
  pageLimit,
  sharedDepth,
  uniqueResults,
  UNLIMITED_PAGES,
  type PagedResults,
} from "@/lib/paged";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import MediaRow from "./MediaRow";
import PullUpToLoad from "./PullUpToLoad";
import { Empty } from "./ui";

type Category = "discover" | "trending" | "popular" | "top-rated" | "in-cinema";

const SHELVES: { key: Category; label: string; hint: string }[] = [
  { key: "discover", label: "Discover", hint: "Fresh finds" },
  { key: "trending", label: "Trending", hint: "This week" },
  { key: "popular", label: "Popular", hint: "Most watched" },
  { key: "top-rated", label: "Top rated", hint: "Best rated" },
  { key: "in-cinema", label: "In cinema", hint: "Now playing" },
];

type Column = { category: Category; key: string; query: string };

/** Page slots per column, kept across search-query changes and tab switches. */
const cache = new Map<string, PagedResults>();
/** One request per column:page, shared by the pull and the button. */
const inflight = new Map<string, Promise<void>>();

/** Column margin; must match `mr-2.5` in the markup. */
const GAP = 10;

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
  pagerRef,
  onSettleTab,
  isActive = true,
}: {
  items: Item[];
  onOpen: (id: string, preview?: Item) => void;
  /** Active Discover filters: a non-default set turns the carousel into one full-width list. */
  discoverFilters: DiscoverFilters;
  /** The page's vertical scroller, so the pull reads the right edge. */
  scrollRef: RefObject<HTMLElement | null>;
  pagerRef?: RefObject<HTMLDivElement | null>;
  onSettleTab?: (target: number, releaseVx: number) => void;
  isActive?: boolean;
}) {
  const [, bump] = useReducer((n: number) => n + 1, 0);
  const [active, setActive] = useState(0);
  const [portalReady, setPortalReady] = useState(false);
  /* eslint-disable-next-line react-hooks/set-state-in-effect -- the portal needs the DOM */
  useEffect(() => setPortalReady(true), []);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const colRefs = useRef<(HTMLDivElement | null)[]>([]);
  const tracked = new Map(items.map((i) => [i.id, i]));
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

  const step = () => (colRefs.current[0]?.offsetWidth ?? 0) + GAP;

  // The browser owns the fling and the snap, so all this needs is the current
  // page for the dots. No pointer handlers, no rAF, no velocity estimation.
  const onScroll = () => {
    const vp = viewportRef.current;
    const s = step();
    if (!vp || s <= 0) return;
    const index = Math.max(0, Math.min(SHELVES.length - 1, Math.round(vp.scrollLeft / s)));
    setActive((prev) => (prev === index ? prev : index));
  };

  const jumpTo = (index: number) => {
    const vp = viewportRef.current;
    if (!vp) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // Snap-stop: always can trap a programmatic multi-column jump at the first
    // page. Relax it for this scroll and restore it when the scroll ends.
    const cols = Array.from(vp.querySelectorAll<HTMLElement>("[data-snap-col]"));
    cols.forEach((c) => (c.style.scrollSnapStop = "normal"));
    let done = false;
    const restore = () => {
      if (done) return;
      done = true;
      cols.forEach((c) => (c.style.scrollSnapStop = ""));
      vp.removeEventListener("scrollend", restore);
      window.clearTimeout(timer);
    };
    const timer = window.setTimeout(restore, 800);
    vp.addEventListener("scrollend", restore);
    vp.scrollTo({ left: index * step(), behavior: reduced ? "auto" : "smooth" });
    if (reduced) restore();
    setActive(index);
  };

  // The track and the tab pager are both horizontal scrollers, so a drag that
  // reaches the first/last column chains into the pager natively. No touch
  // handlers here: a JS side-flick used to fight the chained native scroll.

  const openFromRow = useCallback(
    (id: string, preview?: Item) => {
      onOpen(id, preview);
    },
    [onOpen],
  );

  // All columns request the same next page, but a filtered Discover can have
  // fewer total pages: it simply stops there instead of freezing the others.
  // Each column reveals the pages it actually has, never a gap.
  const shelves = columns.map((c) => cache.get(c.key));
  // The four unfiltered columns stay in lockstep; filtered Discover reveals its
  // own committed pages because its total page count can be shorter.
  const staticDepth = sharedDepth(shelves.slice(1));
  const next = nextSharedPage(shelves);
  const loading = next !== null && columns.some((c) => inflight.has(keyOf(c.key, next)));
  const canPull = next !== null && !loading;
  const filterOn = filtersActive(discoverFilters);
  const onSettleRef = useRef(onSettleTab);
  useEffect(() => {
    onSettleRef.current = onSettleTab;
  }, [onSettleTab]);

  // Nested snap-mandatory tracks don't reliably chain overscroll out to the
  // outer tab pager on mobile. Only attach this edge-escape listener on the
  // first/last column so middle columns stay 100% pure compositor scroll-snap.
  useEffect(() => {
    const el = viewportRef.current;
    const pager = pagerRef?.current;
    const settle = onSettleRef.current;
    if (filterOn || !el || !pager || !settle) return;
    if (active !== 0 && active !== SHELVES.length - 1) return;

    let suppressClick = 0;
    let drag: {
      id: number;
      x: number;
      y: number;
      left: number;
      claimLeft: number;
      claimX: number;
      lastX: number;
      lastT: number;
      vx: number;
      active: boolean;
      eligible: boolean;
      edge: "left" | "right" | "both";
    } | null = null;

    const onStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) {
        drag = null;
        return;
      }
      const atLeft = el.scrollLeft <= 2;
      const atRight = el.scrollLeft >= el.scrollWidth - el.clientWidth - 2;
      if (!atLeft && !atRight) {
        drag = null;
        return;
      }
      const t = e.touches[0];
      drag = {
        id: t.identifier,
        x: t.clientX,
        y: t.clientY,
        left: pager.scrollLeft,
        claimLeft: pager.scrollLeft,
        claimX: t.clientX,
        lastX: t.clientX,
        lastT: e.timeStamp,
        vx: 0,
        active: false,
        eligible: true,
        edge: atLeft && atRight ? "both" : atLeft ? "left" : "right",
      };
    };

    const onMove = (e: TouchEvent) => {
      const d = drag;
      if (!d || e.touches.length !== 1) return;
      const t = e.touches[0];
      if (t.identifier !== d.id) return;
      const dx = t.clientX - d.x;
      const dy = t.clientY - d.y;

      if (!d.active) {
        if (!d.eligible) return;
        const absX = Math.abs(dx);
        const absY = Math.abs(dy);
        if (absX < 8 && absY < 8) return;
        if (absX <= absY * 1.15) {
          d.eligible = false;
          return;
        }
        if (d.edge === "left" && dx < 0) {
          d.eligible = false;
          return;
        }
        if (d.edge === "right" && dx > 0) {
          d.eligible = false;
          return;
        }
        if (!e.cancelable) {
          d.eligible = false;
          return;
        }
        d.active = true;
        pager.style.scrollSnapType = "none";
        d.claimLeft = pager.scrollLeft;
        d.claimX = d.x;
        d.lastX = t.clientX;
        d.lastT = e.timeStamp;
      }

      if (e.cancelable) e.preventDefault();
      const dt = Math.max(1, e.timeStamp - d.lastT);
      d.vx = (t.clientX - d.lastX) / dt;
      d.lastX = t.clientX;
      d.lastT = e.timeStamp;
      const max = pager.scrollWidth - pager.clientWidth;
      pager.scrollLeft = Math.max(0, Math.min(max, d.claimLeft - (t.clientX - d.claimX)));
    };

    const finish = (cancelled: boolean) => {
      const d = drag;
      drag = null;
      if (!d?.active) return;
      suppressClick = Date.now() + 350;
      const width = pager.clientWidth;
      if (width <= 0) {
        pager.style.scrollSnapType = "";
        return;
      }
      const pages = Math.max(1, Math.round(pager.scrollWidth / width));
      const from = Math.max(0, Math.min(pages - 1, Math.round(d.left / width)));
      let target = from;
      const travel = d.lastX - d.x;
      if (Math.abs(travel) > width / 2) target = from + (travel < 0 ? 1 : -1);
      else if (Math.abs(d.vx) > 0.35 && Math.abs(travel) > 12) target = from + (d.vx < 0 ? 1 : -1);
      target = Math.max(0, Math.min(pages - 1, cancelled ? from : target));
      onSettleRef.current?.(target, cancelled ? 0 : d.vx);
    };

    const onEnd = () => finish(false);
    const onCancel = () => finish(true);
    const onClick = (e: MouseEvent) => {
      if (Date.now() < suppressClick) {
        e.preventDefault();
        e.stopPropagation();
      }
    };

    el.addEventListener("touchstart", onStart, { passive: true });
    el.addEventListener("touchmove", onMove, { passive: false });
    el.addEventListener("touchend", onEnd, { passive: true });
    el.addEventListener("touchcancel", onCancel, { passive: true });
    el.addEventListener("click", onClick, true);
    return () => {
      el.removeEventListener("touchstart", onStart);
      el.removeEventListener("touchmove", onMove);
      el.removeEventListener("touchend", onEnd);
      el.removeEventListener("touchcancel", onCancel);
      el.removeEventListener("click", onClick, true);
    };
  }, [active, filterOn, pagerRef]);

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

  // With filters on, Discover is the only thing on screen: one plain result
  // list instead of the five-column carousel.
  const discoverColumn = columns.find((c) => c.category === "discover")!;
  const discoverShelf = cache.get(discoverColumn.key);
  // No app-side page cap: pull keeps going until TMDB says the feed is done.
  const discoverList = flattenPages(discoverShelf, UNLIMITED_PAGES);
  const discoverNext = nextSharedPage([discoverShelf], UNLIMITED_PAGES);
  const discoverLoading = discoverNext !== null && inflight.has(keyOf(discoverColumn.key, discoverNext));
  const loadDiscover = useCallback(async () => {
    const column = columns.find((c) => c.category === "discover")!;
    const page = nextSharedPage([cache.get(column.key)], UNLIMITED_PAGES);
    if (page === null) return;
    await loadPage(column, page);
  }, [columns, loadPage]);

  if (filterOn) {
    return (
      <PullUpToLoad
        canLoad={discoverNext !== null && !discoverLoading}
        onLoad={loadDiscover}
        resetKey={discoverColumn.key}
        scrollRef={scrollRef}
      >
        <div className="pt-1">
          <p className="px-4 pb-2 text-[11px] font-medium uppercase tracking-wider text-faint">Discover · filtered</p>
          {!discoverShelf?.pages[1] ? (
            <div className="px-4">
              <SkeletonRows count={6} />
            </div>
          ) : discoverList.length ? (
            <ul>
              {discoverList.map((r, i) => {
                const id = `${r.type}-${r.tmdbId}`;
                return (
                  <li key={`${i}-${id}`} className="cv px-4">
                    <MediaRow result={r} have={tracked.get(id)} onOpen={openFromRow} />
                  </li>
                );
              })}
            </ul>
          ) : (
            <Empty title="No matches" hint="Try changing your filters." />
          )}
          {discoverNext !== null && discoverShelf?.pages[1] ? (
            <div className="hidden px-4 py-6 text-center sm:block">
              {discoverLoading ? (
                <p role="status" className="text-xs text-faint">
                  Loading more…
                </p>
              ) : (
                <Button
                  variant="ghost"
                  data-pull-allow-click
                  onClick={() => void loadDiscover()}
                  className="h-10 rounded-full border-0 bg-surface px-4 font-normal text-[13px] text-dim hover:bg-surface hover:text-dim active:bg-raised dark:hover:bg-surface"
                >
                  Load more
                </Button>
              )}
            </div>
          ) : null}
        </div>
      </PullUpToLoad>
    );
  }

  return (
    <PullUpToLoad canLoad={canPull} onLoad={loadShared} resetKey={active} scrollRef={scrollRef}>
      <div className="pt-3">
        <div
          ref={viewportRef}
          data-swipe
          className="browse-viewport no-scrollbar flex snap-x snap-mandatory scroll-pl-4 select-none overflow-x-auto overscroll-x-auto"
          style={{ touchAction: "pan-x pan-y" }}
          onScroll={onScroll}
          role="group"
          aria-label="Browse categories"
        >
          <div className="w-4 shrink-0" aria-hidden />
          {SHELVES.map((s, index) => {
            const shelf = cache.get(columns[index].key);
            const list = flattenPages(shelf, s.key === "discover" ? pageLimit(shelf) : staticDepth);
            const initial = !shelf?.pages[1];
            return (
              <div
                key={s.key}
                data-snap-col
                ref={(el) => {
                  colRefs.current[index] = el;
                }}
                className="mr-2.5 w-[82%] shrink-0 snap-start snap-always"
              >
                <div className="flex items-baseline justify-between pb-2 pr-3">
                  <h2 className="text-[11px] font-medium uppercase tracking-wider text-faint">{s.label}</h2>
                  <span className="text-[10px] text-faint">{s.hint}</span>
                </div>
                {initial ? (
                  <SkeletonRows count={6} />
                ) : list.length ? (
                  list.map((r, index) => {
                    const id = `${r.type}-${r.tmdbId}`;
                    // TMDB repeats titles across pages, so the id alone is not
                    // unique here. Pages only append, making the position stable.
                    return <MediaRow key={`${index}-${id}`} result={r} have={tracked.get(id)} onOpen={openFromRow} />;
                  })
                ) : (
                  <p className="py-8 text-xs text-faint">Nothing to show right now</p>
                )}
                {/* Equal skeletons in every column while the shared page arrives. */}
                {loading && !initial ? <SkeletonRows count={6} /> : null}
              </div>
            );
          })}
          {/* No trailing spacer: the track ends at the last column, so a swipe
              there hits the edge and delegates to the next tab immediately. */}
        </div>

        {/* One control for all columns, outside the carousel — no per-column buttons. */}
        {next !== null ? (
          <div className="hidden px-4 py-3 text-center sm:block">
            {loading ? (
              <p role="status" className="text-xs text-faint">
                Loading more…
              </p>
            ) : (
              <Button
                variant="ghost"
                data-pull-allow-click
                onClick={() => void loadShared()}
                className="h-10 rounded-full border-0 bg-surface px-4 font-normal text-[13px] text-dim hover:bg-surface hover:text-dim active:bg-raised dark:hover:bg-surface"
              >
                Load more
              </Button>
            )}
          </div>
        ) : null}

        {portalReady && isActive
          ? createPortal(
              <div className="browse-dots pointer-events-none fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom)+76px)] z-20 flex justify-center">
          <div className="pointer-events-auto flex items-center gap-1.5 rounded-full bg-black/70 px-3 py-1.5 backdrop-blur-sm">
            {SHELVES.map((s, i) => (
              <button
                key={s.key}
                onClick={() => jumpTo(i)}
                aria-label={`Show ${s.label}`}
                aria-current={i === active ? "true" : undefined}
                className={`h-1.5 rounded-full transition-all duration-150 ${i === active ? "w-4 bg-accent" : "w-1.5 bg-faint"}`}
              />
            ))}
          </div>
        </div>,
              document.body,
            )
          : null}
      </div>
    </PullUpToLoad>
  );
}
