"use client";

import { memo, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { motion, useReducedMotion } from "motion/react";
import { formatEp, relDay, statsFor } from "@/lib/episodes";
import { quickUnwatch, quickWatch } from "@/lib/actions";
import {
  countByStatus,
  filterLibraryItems,
  sortLibraryItems,
  TYPE_FILTER_OPTIONS,
} from "@/lib/library-filter";
import { STATUS_OPTIONS } from "@/lib/status";
import { haptic } from "@/lib/toast";
import type { EpData, Item, Status, TypeFilter } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Empty, IconCheck, IconClose, IconFilterList, IconPlus, IconSearch, Poster, Progress, ScreenHeader, SwipeRow, TypeTag } from "./ui";

let lastFilter: Status = "watching";

const Card = memo(function Card({ item, data, onOpen }: { item: Item; data: EpData | undefined; onOpen: (id: string) => void }) {
  const st = statsFor(item, data);
  let sub: string;
  if (item.type === "movie") {
    sub = item.watched.m ? "Watched" : item.releaseDate && st.aired === 0 ? `Releases ${relDay(item.releaseDate)}` : "Not watched";
  } else if (!data) {
    sub = "Loading episodes…";
  } else if (st.next) {
    sub = `Next ${formatEp(st.next)}${st.backlog > 1 ? ` · ${st.backlog} behind` : ""}`;
  } else if (st.upcoming?.air) {
    sub = `${formatEp(st.upcoming)} · ${relDay(st.upcoming.air)}`;
  } else {
    sub = st.watched >= st.total && st.total > 0 ? "Caught up" : "No episodes";
  }
  const canWatch = item.type === "movie" ? !item.watched.m && st.aired > 0 : !!st.next;
  const count = item.type === "movie" ? "" : `${st.watched}/${st.aired || st.total}`;

  return (
    <li className="cv border-b border-line/60">
      <SwipeRow
        onSwipeRight={() => quickWatch(item, data)}
        onSwipeLeft={() => quickUnwatch(item, data)}
        rightLabel="+1 watched"
        leftLabel="Undo last"
      >
        <div className="flex items-center gap-3 px-4 py-2.5">
          <button onClick={() => onOpen(item.id)} className="flex min-w-0 flex-1 items-center gap-3 text-left" aria-label={`${item.title}. ${sub}. Open details`}>
            <Poster path={item.poster} title={item.title} />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <p className="truncate text-[15px] font-medium">{item.title}</p>
              </div>
              <div className="mt-0.5 flex items-center gap-2 text-xs text-dim">
                <TypeTag anime={item.anime} type={item.type} />
                <span className="truncate">{sub}</span>
                {count ? <span className="ml-auto shrink-0 tabular-nums text-faint">{count}</span> : null}
              </div>
              <div className="mt-2">
                <Progress value={st.progress} label={`${item.title} progress`} />
              </div>
            </div>
          </button>
          <button
            onClick={() => quickWatch(item, data)}
            disabled={!canWatch}
            aria-label={item.type === "movie" ? `Mark ${item.title} watched` : `Mark next episode of ${item.title} watched`}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-line text-accent active:bg-raised disabled:text-faint disabled:opacity-40"
          >
            {item.type === "movie" && item.watched.m ? <IconCheck /> : <IconPlus />}
          </button>
        </div>
      </SwipeRow>
    </li>
  );
});

export default function Library({
  items,
  eps,
  onOpen,
  goSearch,
}: {
  items: Item[];
  eps: Record<string, EpData>;
  onOpen: (id: string) => void;
  goSearch: () => void;
}) {
  const [filter, setFilterState] = useState<Status>(lastFilter);
  const [filterOpen, setFilterOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState<TypeFilter>("all");
  const inputRef = useRef<HTMLInputElement | null>(null);
  const reduce = useReducedMotion() ?? false;

  const setFilter = (f: Status) => {
    // Remember the last filter across tab switches.
    // eslint-disable-next-line react-hooks/globals
    lastFilter = f;
    setFilterState(f);
  };

  const hasItems = items.length > 0;
  const barVisible = filterOpen && hasItems;
  const activeQuery = hasItems ? query : "";
  const activeType = hasItems ? typeFilter : "all";
  const filterActive = activeQuery.trim().length > 0 || activeType !== "all";

  const closeFilterBar = () => {
    setFilterOpen(false);
    setQuery("");
    setTypeFilter("all");
  };

  const toggleFilterBar = () => {
    if (barVisible) {
      closeFilterBar();
      return;
    }
    // Commit synchronously so mobile Safari treats focus() as a user gesture
    // and opens the keyboard on the first tap.
    flushSync(() => setFilterOpen(true));
    inputRef.current?.focus();
  };

  const resetFilters = () => {
    setQuery("");
    setTypeFilter("all");
    if (barVisible) inputRef.current?.focus();
  };

  const filteredItems = useMemo(
    () => filterLibraryItems(items, activeQuery, activeType),
    [items, activeQuery, activeType],
  );

  const counts = useMemo(() => countByStatus(filteredItems), [filteredItems]);

  const list = useMemo(
    () => sortLibraryItems(filteredItems.filter((i) => i.status === filter), eps),
    [filteredItems, eps, filter],
  );

  const activeStatusLabel = STATUS_OPTIONS.find((f) => f.id === filter)?.label ?? "";
  const otherMatches = filterActive
    ? STATUS_OPTIONS.filter((s) => s.id !== filter && counts[s.id] > 0)
    : [];

  const headerSub = filterActive
    ? `${filteredItems.length} of ${items.length} ${items.length === 1 ? "title" : "titles"}`
    : `${items.length} ${items.length === 1 ? "title" : "titles"}`;

  return (
    <div>
      <ScreenHeader
        title="Library"
        sub={headerSub}
        right={
          hasItems ? (
            <Button
              variant="ghost"
              type="button"
              onClick={toggleFilterBar}
              aria-label={barVisible ? "Close library filter" : "Filter library"}
              aria-expanded={barVisible}
              aria-controls="library-filter-bar"
              className={cn(
                "-mb-1 -mt-3.5 flex size-11 shrink-0 items-center justify-center rounded-full border-0 bg-transparent p-0 hover:bg-transparent active:scale-95 active:bg-transparent aria-expanded:bg-transparent dark:hover:bg-transparent",
                barVisible || filterActive
                  ? "text-accent hover:text-accent aria-expanded:text-accent"
                  : "text-dim hover:text-fg",
              )}
            >
              <IconFilterList className="size-5 translate-y-[5px]" />
            </Button>
          ) : null
        }
      />

      {barVisible ? (
        <motion.div
          id="library-filter-bar"
          initial={{ opacity: 0, y: reduce ? 0 : -6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: reduce ? 0 : 0.16, ease: "easeOut" }}
        >
          <div className="px-4 pb-2.5 pt-1">
            <label className="flex h-11 items-center gap-2 overflow-hidden rounded-xl bg-surface px-3 text-dim focus-within:ring-1 focus-within:ring-accent/60">
              <IconSearch className="h-5 w-5 shrink-0" />
              <Input
                ref={inputRef}
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Escape") {
                    e.stopPropagation();
                    if (query) setQuery("");
                    else closeFilterBar();
                  } else if (e.key === "Enter") {
                    inputRef.current?.blur();
                  }
                }}
                placeholder="Filter your library"
                aria-label="Filter your library"
                enterKeyHint="search"
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                className="h-full min-w-0 flex-1 rounded-none border-0 bg-transparent px-0 py-0 text-[16px] text-fg outline-none placeholder:text-faint focus-visible:border-transparent focus-visible:ring-0 md:text-[16px] dark:bg-transparent"
              />
              {query ? (
                <Button
                  variant="ghost"
                  type="button"
                  onClick={() => {
                    setQuery("");
                    inputRef.current?.focus();
                  }}
                  aria-label="Clear library filter"
                  className="-mr-2.5 flex size-11 shrink-0 items-center justify-center rounded-full border-0 bg-transparent p-0 text-dim hover:bg-transparent hover:text-fg active:bg-raised dark:hover:bg-transparent"
                >
                  <IconClose className="size-5" />
                </Button>
              ) : null}
            </label>
          </div>
          <div
            role="radiogroup"
            aria-label="Filter by type"
            className="no-scrollbar flex gap-1.5 overflow-x-auto overscroll-x-contain px-4 pb-2"
          >
            {TYPE_FILTER_OPTIONS.map((opt) => {
              const selected = typeFilter === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => {
                    haptic(8);
                    setTypeFilter(opt.value);
                  }}
                  className={cn(
                    "h-9 shrink-0 whitespace-nowrap rounded-full px-3.5 text-[13px] transition-colors active:scale-95",
                    selected ? "bg-accent font-medium text-black" : "bg-surface text-dim active:bg-raised",
                  )}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </motion.div>
      ) : null}

      <div
        role="tablist"
        aria-label="Filter by status"
        className="no-scrollbar flex gap-1.5 overflow-x-auto overscroll-x-contain px-4 pb-3 pt-1"
      >
        {STATUS_OPTIONS.map((f) => (
          <button
            key={f.id}
            role="tab"
            aria-selected={filter === f.id}
            onClick={() => setFilter(f.id)}
            className={`h-9 shrink-0 whitespace-nowrap rounded-full px-3.5 text-[13px] active:scale-95 ${
              filter === f.id ? "bg-fg font-medium text-black" : "bg-surface text-dim active:bg-raised"
            }`}
          >
            {f.label}
            <span className={`ml-1.5 tabular-nums ${filter === f.id ? "text-black/50" : "text-faint"}`}>{counts[f.id]}</span>
          </button>
        ))}
      </div>

      {list.length ? (
        <>
          <ul>
            {list.map((i) => (
              <Card key={i.id} item={i} data={eps[i.id]} onOpen={onOpen} />
            ))}
          </ul>
          <p className="px-6 py-6 text-center text-[11px] text-faint">Swipe → to mark next episode · ← to undo</p>
        </>
      ) : (
        <div>
          <Empty
            title={
              !hasItems
                ? "Your library is empty"
                : filterActive
                  ? `No matches in ${activeStatusLabel}`
                  : `Nothing in ${activeStatusLabel}`
            }
            hint={
              !hasItems
                ? "Search for a show, anime or movie to start tracking."
                : filterActive
                  ? otherMatches.length
                    ? "Matches found in another status below."
                    : "Try a different title or type filter."
                  : undefined
            }
          />
          {!hasItems ? (
            <div className="flex justify-center">
              <Button onClick={goSearch} className="h-11 rounded-full bg-fg px-6 text-sm font-medium text-black hover:bg-fg active:opacity-80">
                Find something to watch
              </Button>
            </div>
          ) : filterActive ? (
            <div className="flex flex-wrap justify-center gap-2 px-4">
              {otherMatches.map((s) => (
                <Button
                  key={s.id}
                  type="button"
                  onClick={() => setFilter(s.id)}
                  className="h-10 rounded-full bg-fg px-4 text-[13px] font-medium text-black hover:bg-fg active:opacity-80"
                >
                  Show in {s.label} ({counts[s.id]})
                </Button>
              ))}
              <Button
                type="button"
                variant="ghost"
                onClick={resetFilters}
                className="h-10 rounded-full border border-line bg-surface px-4 text-[13px] font-normal text-dim hover:bg-surface hover:text-dim active:bg-raised"
              >
                Reset filter
              </Button>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
