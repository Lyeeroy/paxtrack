"use client";

import { memo, useCallback, useMemo, useRef, useState, type RefObject } from "react";
import { flushSync } from "react-dom";
import { motion, useReducedMotion } from "motion/react";
import { addDays, parseLocalDate, relDay, todayStr } from "@/lib/episodes";
import {
  buildHistory,
  countHistoryByDay,
  filterHistoryEntries,
  type HistoryEntry,
} from "@/lib/history";
import { TYPE_FILTER_OPTIONS } from "@/lib/library-filter";
import { useStoreWhen } from "@/lib/store";
import { haptic } from "@/lib/toast";
import type { EpData, Item, TypeFilter } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import PullDownToOpen from "./PullDownToOpen";
import WatchStatsDrawer from "./WatchStatsDrawer";
import {
  Empty,
  IconClose,
  IconFilterList,
  IconSearch,
  IconStats,
  Poster,
  ScreenHeader,
  SectionHeading,
  TypeTag,
} from "./ui";

const TIME_FMT = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });
const DAY_FMT = new Intl.DateTimeFormat(undefined, {
  weekday: "short",
  month: "short",
  day: "numeric",
});

const dayHeaderCache = new Map<string, string>();
function fullDayLabel(day: string): string {
  let label = dayHeaderCache.get(day);
  if (label === undefined) {
    label = DAY_FMT.format(parseLocalDate(day));
    dayHeaderCache.set(day, label);
  }
  return label;
}

const HistoryRow = memo(function HistoryRow({
  entry,
  dayHeader,
  dayCount,
  isToday,
  onOpen,
}: {
  entry: HistoryEntry;
  dayHeader: string | null;
  dayCount: number;
  isToday: boolean;
  onOpen: (id: string) => void;
}) {
  const date = new Date(entry.ts);
  const timeLabel = TIME_FMT.format(date);

  return (
    <li className="cv">
      {dayHeader !== null ? (
        <div className="flex items-baseline justify-between px-4 pb-1 pt-4">
          <SectionHeading as="h2" tone={isToday ? "accent" : "faint"}>
            {dayHeader}
          </SectionHeading>
          <span className="text-[11px] tabular-nums text-faint">{dayCount} watched</span>
        </div>
      ) : null}
      <button
        type="button"
        onClick={() => onOpen(entry.id)}
        aria-label={`${entry.title}. ${entry.label}, ${timeLabel}. Open details`}
        className="flex min-h-[56px] w-full items-center gap-3 border-b border-line/60 px-4 py-2 text-left active:bg-surface"
      >
        <Poster path={entry.poster} title={entry.title} w={36} h={52} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[15px] font-medium">{entry.title}</p>
          <div className="mt-0.5 flex items-center gap-2 text-xs text-dim">
            <TypeTag anime={entry.anime} type={entry.type} />
            <span className="truncate">{entry.label}</span>
          </div>
        </div>
        <time
          className="shrink-0 text-xs tabular-nums text-faint"
          dateTime={date.toISOString()}
        >
          {timeLabel}
        </time>
      </button>
    </li>
  );
});

export default function History({
  active,
  onOpen,
  scrollRef,
}: {
  active: boolean;
  onOpen: (id: string) => void;
  scrollRef: RefObject<HTMLElement | null>;
}) {
  const { items, eps } = useStoreWhen(active);
  const [limit, setLimit] = useState(60);
  const [filterOpen, setFilterOpen] = useState(false);
  const [statsOpen, setStatsOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState<TypeFilter>("all");
  const inputRef = useRef<HTMLInputElement | null>(null);
  const reduce = useReducedMotion() ?? false;

  const { entries, total, week } = useMemo(() => {
    // The weekly count is intentionally computed when this view renders; a
    // store change (or the first visit) refreshes it.
    // eslint-disable-next-line react-hooks/purity
    return buildHistory(items, eps, Date.now());
  }, [items, eps]);

  const hasHistory = total > 0;
  const barVisible = filterOpen && hasHistory;
  const activeQuery = hasHistory ? query : "";
  const activeType = hasHistory ? typeFilter : "all";
  const filterActive = activeQuery.trim().length > 0 || activeType !== "all";

  const filteredEntries = useMemo(
    () => filterHistoryEntries(entries, activeQuery, activeType),
    [entries, activeQuery, activeType],
  );

  const { dayCounts, filteredWatchCount } = useMemo(() => {
    const counts = countHistoryByDay(filteredEntries);
    let watchedSum = 0;
    for (const c of counts.values()) watchedSum += c;
    return { dayCounts: counts, filteredWatchCount: watchedSum };
  }, [filteredEntries]);

  const closeFilterBar = () => {
    setFilterOpen(false);
    setQuery("");
    setTypeFilter("all");
    setLimit(60);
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
    setLimit(60);
    if (barVisible) inputRef.current?.focus();
  };


  const openStatsFromPull = useCallback(async () => {
    setStatsOpen(true);
  }, []);

  const today = todayStr();
  const yesterday = addDays(today, -1);
  const shown = filteredEntries.slice(0, limit);
  const headerSub = total
    ? filterActive
      ? `${filteredWatchCount} of ${total} watched`
      : `${total} watched · ${week} this week`
    : undefined;

  return (
    <div className="flex min-h-full flex-col">
      <PullDownToOpen
        className="flex flex-1 flex-col"
        canLoad={hasHistory && !statsOpen}
        onLoad={openStatsFromPull}
        resetKey={statsOpen ? "open" : "closed"}
        scrollRef={scrollRef}
        actionLabel="open watch stats"
        busyLabel="Opening stats"
        allowTyping
      >
        <ScreenHeader
          title="History"
          sub={headerSub}
          right={
            hasHistory ? (
              <div className="flex items-center gap-0.5">
                <Button
                  variant="ghost"
                  type="button"
                  onClick={() => {
                    haptic(8);
                    setStatsOpen(true);
                  }}
                  aria-label="Open watch stats"
                  aria-haspopup="dialog"
                  aria-expanded={statsOpen}
                  className={cn(
                    "-mb-1 -mt-3.5 flex size-11 shrink-0 items-center justify-center rounded-full border-0 bg-transparent p-0 hover:bg-transparent active:scale-95 active:bg-transparent aria-expanded:bg-transparent dark:hover:bg-transparent",
                    statsOpen
                      ? "text-accent hover:text-accent aria-expanded:text-accent"
                      : "text-dim hover:text-fg",
                  )}
                >
                  <IconStats className="size-5 translate-y-[5px]" />
                </Button>
                <Button
                  variant="ghost"
                  type="button"
                  onClick={toggleFilterBar}
                  aria-label={barVisible ? "Close history filter" : "Filter history"}
                  aria-expanded={barVisible}
                  aria-controls="history-filter-bar"
                  className={cn(
                    "-mb-1 -mt-3.5 flex size-11 shrink-0 items-center justify-center rounded-full border-0 bg-transparent p-0 hover:bg-transparent active:scale-95 active:bg-transparent aria-expanded:bg-transparent dark:hover:bg-transparent",
                    barVisible || filterActive
                      ? "text-accent hover:text-accent aria-expanded:text-accent"
                      : "text-dim hover:text-fg",
                  )}
                >
                  <IconFilterList className="size-5 translate-y-[5px]" />
                </Button>
              </div>
            ) : null
          }
        />

      {barVisible ? (
        <motion.div
          id="history-filter-bar"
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
                placeholder="Filter your history"
                aria-label="Filter your history"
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
                  aria-label="Clear history filter"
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

      {!hasHistory ? (
        <Empty
          title="Nothing watched yet"
          hint="Episodes you mark as watched appear here."
        />
      ) : !shown.length ? (
        <div>
          <Empty
            title="No matching history"
            hint="Try a different title, episode, or type filter."
          />
          <div className="flex justify-center px-4">
            <Button
              type="button"
              variant="ghost"
              onClick={resetFilters}
              className="h-10 rounded-full border border-line bg-surface px-4 text-[13px] font-normal text-dim hover:bg-surface hover:text-dim active:bg-raised"
            >
              Reset filter
            </Button>
          </div>
        </div>
      ) : (
        <>
          <ul>
            {shown.map((e, i) => {
              const showHeader = i === 0 || e.day !== shown[i - 1].day;
              const dayHeader = showHeader
                ? e.day === today || e.day === yesterday
                  ? relDay(e.day, today)
                  : fullDayLabel(e.day)
                : null;
              return (
                <HistoryRow
                  key={e.uid}
                  entry={e}
                  dayHeader={dayHeader}
                  dayCount={dayCounts.get(e.day) ?? e.count}
                  isToday={e.day === today}
                  onOpen={onOpen}
                />
              );
            })}
          </ul>
          {filteredEntries.length > limit ? (
            <div className="flex justify-center pt-6">
              <Button
                type="button"
                onClick={() => setLimit((n) => n + 100)}
                className="h-10 rounded-full border border-line bg-transparent px-5 font-normal text-dim hover:bg-transparent active:bg-raised"
              >
                Show more · {filteredEntries.length - limit} left
              </Button>
            </div>
          ) : null}
        </>
      )}
      </PullDownToOpen>

      <WatchStatsDrawer
        open={statsOpen}
        onClose={() => setStatsOpen(false)}
        items={items}
        eps={eps}
        initialTypeFilter={activeType}
        onOpenTitle={onOpen}
      />
    </div>
  );
}
