"use client";

import { useMemo, useState, type Dispatch, type SetStateAction } from "react";
import { buildWatchStats, type ActivityBucket, type StatsRange } from "@/lib/history-stats";
import { haptic } from "@/lib/toast";
import type { EpData, Item, TypeFilter } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerSwipeHandle,
  DrawerTitle,
} from "@/components/ui/drawer";
import { FilterToggle, type FilterOption } from "./FilterControls";
import { SettingDropdown } from "./SettingDropdown";
import {
  Empty,
  IconClose,
  IconExpandDown,
  IconExpandUp,
  IconNext,
  IconStats,
  Poster,
  Progress,
  SectionHeading,
  TypeTag,
} from "./ui";
import { SNAP_DRAWER_CONTENT_CLASS, useDrawerSnap } from "./useDrawerSnap";

const RANGE_OPTIONS: readonly FilterOption<StatsRange>[] = [
  { value: "7d", label: "Last 7 days" },
  { value: "30d", label: "Last 30 days" },
  { value: "all", label: "All time" },
];

const MEDIA_OPTIONS: readonly FilterOption<TypeFilter>[] = [
  { value: "all", label: "All" },
  { value: "tv", label: "TV" },
  { value: "anime", label: "Anime" },
  { value: "movie", label: "Movies" },
];

const WEEKDAY_HEADERS = (() => {
  const fmt = new Intl.DateTimeFormat(undefined, { weekday: "narrow" });
  return Array.from({ length: 7 }, (_, i) => fmt.format(new Date(2024, 0, 1 + i)));
})();

const SINCE_FMT = new Intl.DateTimeFormat(undefined, { month: "short", year: "numeric" });

function SeriesBarChart({
  series,
  selectedKey,
  onSelect,
}: {
  series: readonly ActivityBucket[];
  selectedKey: string | null;
  onSelect: (key: string) => void;
}) {
  let maxCount = 0;
  for (const b of series) {
    if (b.count > maxCount) maxCount = b.count;
  }

  return (
    <div
      role="group"
      aria-label="Activity bars"
      className="grid grid-cols-7 gap-1.5 pt-2"
    >
      {series.map((b) => {
        const isSelected = selectedKey === b.key;
        const pct =
          b.count === 0 || maxCount === 0
            ? 0
            : Math.max(16, Math.round((b.count / maxCount) * 100));
        return (
          <button
            key={b.key}
            type="button"
            aria-pressed={isSelected}
            aria-label={`${b.label}: ${b.count} watched`}
            onClick={() => {
              haptic(6);
              onSelect(b.key);
            }}
            className={cn(
              "flex min-h-[44px] flex-col items-center justify-end gap-1.5 rounded-xl px-1 py-1.5 transition-colors active:bg-surface",
              isSelected ? "bg-surface" : "",
            )}
          >
            <span
              className={cn(
                "text-[11px] tabular-nums leading-none",
                b.count === 0
                  ? "text-faint/50"
                  : isSelected
                    ? "font-semibold text-fg"
                    : b.isToday
                      ? "font-medium text-accent"
                      : "text-dim",
              )}
            >
              {b.count}
            </span>
            <span className="flex h-20 w-full items-end justify-center px-1">
              <span
                className={cn(
                  "block w-full rounded-[4px] transition-[background-color,opacity] duration-150",
                  b.count === 0
                    ? "h-[3px] bg-line"
                    : isSelected
                      ? "bg-fg"
                      : b.isToday
                        ? "bg-accent"
                        : "bg-accent/70",
                )}
                style={b.count > 0 ? { height: `${pct}%` } : undefined}
              />
            </span>
            <span
              className={cn(
                "truncate text-[11px] leading-none",
                isSelected
                  ? "font-semibold text-fg"
                  : b.isToday
                    ? "font-medium text-accent"
                    : "text-faint",
              )}
            >
              {b.shortLabel}
            </span>
          </button>
        );
      })}
    </div>
  );
}

function CalendarHeatmapGrid({
  series,
  leadingEmpty,
  selectedKey,
  onSelect,
}: {
  series: readonly ActivityBucket[];
  leadingEmpty: number;
  selectedKey: string | null;
  onSelect: (key: string) => void;
}) {
  let maxCount = 0;
  for (const b of series) {
    if (b.count > maxCount) maxCount = b.count;
  }

  return (
    <div className="pt-2">
      <div className="mb-1.5 grid grid-cols-7 gap-1.5 text-center text-[10px] font-medium text-faint">
        {WEEKDAY_HEADERS.map((label, idx) => (
          <span key={idx}>{label}</span>
        ))}
      </div>
      <div
        role="group"
        aria-label="30-day activity calendar"
        className="grid grid-cols-7 gap-1.5"
      >
        {Array.from({ length: leadingEmpty }, (_, idx) => (
          <div key={`empty-${idx}`} aria-hidden="true" className="h-11" />
        ))}
        {series.map((b) => {
          const isSelected = selectedKey === b.key;
          const ratio = maxCount > 0 ? b.count / maxCount : 0;
          const tone =
            b.count === 0
              ? "bg-surface/80 text-faint"
              : ratio >= 0.75
                ? "bg-accent font-semibold text-black"
                : ratio >= 0.45
                  ? "bg-accent/70 font-medium text-black"
                  : ratio >= 0.2
                    ? "bg-accent/40 text-fg"
                    : "bg-accent/20 text-fg";

          return (
            <button
              key={b.key}
              type="button"
              aria-pressed={isSelected}
              aria-label={`${b.label}: ${b.count} watched`}
              onClick={() => {
                haptic(6);
                onSelect(b.key);
              }}
              className={cn(
                "flex h-11 flex-col items-center justify-center rounded-xl tabular-nums transition-transform active:scale-95",
                tone,
                isSelected
                  ? "ring-2 ring-fg"
                  : b.isToday && b.count === 0
                    ? "border border-accent/60 text-accent"
                    : "",
              )}
            >
              <span className="text-[12px] leading-none">{b.dayNum}</span>
              {b.count > 0 ? (
                <span className="mt-0.5 text-[9px] leading-none opacity-80">
                  {b.count}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function WatchStatsPanel({
  items,
  eps,
  range,
  setRange,
  typeFilter,
  setTypeFilter,
  selectedKey,
  setSelectedKey,
  periodOpen,
  setPeriodOpen,
  expanded,
  setExpanded,
  onClose,
  onOpenTitle,
}: {
  items: readonly Item[];
  eps: Record<string, EpData>;
  range: StatsRange;
  setRange: Dispatch<SetStateAction<StatsRange>>;
  typeFilter: TypeFilter;
  setTypeFilter: Dispatch<SetStateAction<TypeFilter>>;
  selectedKey: string | null;
  setSelectedKey: Dispatch<SetStateAction<string | null>>;
  periodOpen: boolean;
  setPeriodOpen: Dispatch<SetStateAction<boolean>>;
  expanded: boolean;
  setExpanded: Dispatch<SetStateAction<boolean>>;
  onClose: () => void;
  onOpenTitle: (id: string) => void;
}) {
  const stats = useMemo(() => {
    // eslint-disable-next-line react-hooks/purity -- refreshed per store/filter/open change
    return buildWatchStats(items, eps, typeFilter, range, Date.now());
  }, [items, eps, typeFilter, range]);

  const selectedBucket = selectedKey
    ? stats.series.find((b) => b.key === selectedKey) ?? null
    : null;

  const headerSub =
    range === "all" && stats.firstWatchTs
      ? `${stats.totalAllTime} watched · since ${SINCE_FMT.format(stats.firstWatchTs)}`
      : `${stats.periodTotal} watched · ${stats.periodTitles} ${stats.periodTitles === 1 ? "title" : "titles"}`;

  const chartTitle =
    range === "7d"
      ? "Last 7 days"
      : range === "30d"
        ? "Last 30 days"
        : "Day of week";

  const chartCaption = selectedBucket
    ? `${selectedBucket.label} · ${selectedBucket.count} watched`
    : stats.peakDay
      ? `Peak ${stats.peakDay.label} · ${stats.peakDay.count}`
      : "No activity";

  const paceLabel =
    stats.activeDays > 0 ? stats.avgPerActiveDay.toFixed(1) : "0";

  return (
    <>
      <div className="pointer-events-auto absolute inset-x-0 top-0 z-10 rounded-t-[inherit] bg-surface/90 backdrop-blur-xl">
        <DrawerSwipeHandle />
        <DrawerHeader className="flex-row items-center justify-between gap-3 p-0 px-4 pt-1 pb-3 text-left md:gap-3 group-data-[swipe-axis=y]/drawer-popup:text-left">
          <div className="min-w-0 flex-1">
            <DrawerTitle className="truncate text-[18px] font-semibold leading-tight tracking-tight text-fg">
              Watch stats
            </DrawerTitle>
            <DrawerDescription className="mt-0.5 truncate text-xs text-dim">
              {headerSub}
            </DrawerDescription>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <Button
              variant="ghost"
              size="icon"
              type="button"
              onClick={() => setExpanded(!expanded)}
              aria-label={expanded ? "Collapse watch stats" : "Expand watch stats"}
              className="size-11 shrink-0 rounded-full text-dim hover:bg-transparent hover:text-fg active:bg-raised"
            >
              {expanded ? (
                <IconExpandDown className="size-5" />
              ) : (
                <IconExpandUp className="size-5" />
              )}
            </Button>
            <DrawerClose
              aria-label="Close"
              className="flex size-11 shrink-0 items-center justify-center rounded-full text-dim hover:text-fg active:bg-raised"
            >
              <IconClose className="size-5" />
            </DrawerClose>
          </div>
        </DrawerHeader>
      </div>

      <div className={`no-scrollbar flex min-h-0 flex-1 flex-col gap-4 overscroll-contain px-4 pt-[90px] pb-[calc(var(--app-bottom-inset,env(safe-area-inset-bottom))+28px)] scroll-pt-[90px] ${expanded ? "overflow-y-auto" : "overflow-y-hidden"}`}>
        <FilterToggle
          label="Media type"
          value={typeFilter}
          options={MEDIA_OPTIONS}
          variant="pill"
          columns={4}
          onChange={(next) => {
            haptic(8);
            setTypeFilter(next);
            setSelectedKey(null);
          }}
        />
        <div className={cn("shrink-0 rounded-2xl", !periodOpen && "overflow-hidden")}>
          <SettingDropdown
            label="Period"
            value={range}
            options={RANGE_OPTIONS}
            variant="compact"
            chevron="down"
            className="rounded-2xl border border-line bg-raised/60"
            onOpenChange={setPeriodOpen}
            onChange={(next) => {
              haptic(8);
              setRange(next);
              setSelectedKey(null);
            }}
          />
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div className="rounded-2xl border border-line bg-raised/60 px-4 py-3.5">
            <p className="text-[11px] font-medium uppercase tracking-wider text-faint">
              Streak
            </p>
            <p
              className={cn(
                "mt-1 text-xl font-semibold tabular-nums leading-tight",
                stats.currentStreak > 0 ? "text-accent" : "text-dim",
              )}
            >
              {stats.currentStreak}d
            </p>
            <p className="mt-0.5 truncate text-xs text-dim">
              {stats.watchedToday
                ? `${stats.todayCount} today`
                : stats.currentStreak > 0
                  ? "watch today"
                  : "no active run"}
            </p>
          </div>

          <div className="rounded-2xl border border-line bg-raised/60 px-4 py-3.5">
            <p className="text-[11px] font-medium uppercase tracking-wider text-faint">
              Best run
            </p>
            <p className="mt-1 text-xl font-semibold tabular-nums leading-tight text-fg">
              {stats.bestStreak}d
            </p>
            <p className="mt-0.5 truncate text-xs text-dim">longest streak</p>
          </div>

          <div className="rounded-2xl border border-line bg-raised/60 px-4 py-3.5">
            <p className="text-[11px] font-medium uppercase tracking-wider text-faint">
              Watched
            </p>
            <p className="mt-1 text-xl font-semibold tabular-nums leading-tight text-fg">
              {stats.periodTotal}
            </p>
            <p className="mt-0.5 truncate text-xs text-dim">
              {stats.periodEpisodes > 0 && stats.periodMovies > 0
                ? `${stats.periodEpisodes} ep · ${stats.periodMovies} mov`
                : stats.periodMovies > 0
                  ? `${stats.periodMovies} ${stats.periodMovies === 1 ? "movie" : "movies"}`
                  : `${stats.periodTitles} ${stats.periodTitles === 1 ? "title" : "titles"}`}
            </p>
          </div>

          <div className="rounded-2xl border border-line bg-raised/60 px-4 py-3.5">
            <p className="text-[11px] font-medium uppercase tracking-wider text-faint">
              Pace
            </p>
            <p className="mt-1 text-xl font-semibold tabular-nums leading-tight text-fg">
              {paceLabel}
            </p>
            <p className="mt-0.5 truncate text-xs text-dim">
              {stats.activeDays} active {stats.activeDays === 1 ? "day" : "days"}
            </p>
          </div>
        </div>

        {stats.periodTotal === 0 ? (
          <div className="rounded-2xl border border-line bg-raised/60 px-4 py-6">
            <Empty
              className="px-0 py-2"
              icon={<IconStats className="size-5 text-faint" />}
              title="Nothing watched in this view"
              hint="Try switching to All time or another media type."
            />
            {range !== "all" || typeFilter !== "all" ? (
              <div className="mt-3 flex justify-center">
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    haptic(8);
                    setRange("all");
                    setTypeFilter("all");
                    setSelectedKey(null);
                  }}
                  className="h-10 rounded-full border border-line bg-surface px-4 text-[13px] font-normal text-fg hover:bg-surface active:bg-raised"
                >
                  Show all time
                </Button>
              </div>
            ) : null}
          </div>
        ) : (
          <>
            <section className="rounded-2xl border border-line bg-raised/60 p-4">
              <div className="flex items-baseline justify-between gap-2">
                <SectionHeading as="h3">{chartTitle}</SectionHeading>
                <p className="truncate text-xs tabular-nums text-dim">
                  {chartCaption}
                </p>
              </div>

              {range === "30d" ? (
                <CalendarHeatmapGrid
                  series={stats.series}
                  leadingEmpty={stats.leadingEmpty}
                  selectedKey={selectedKey}
                  onSelect={(key) =>
                    setSelectedKey((prev) => (prev === key ? null : key))
                  }
                />
              ) : (
                <SeriesBarChart
                  series={stats.series}
                  selectedKey={selectedKey}
                  onSelect={(key) =>
                    setSelectedKey((prev) => (prev === key ? null : key))
                  }
                />
              )}
            </section>

            {typeFilter === "all" ? (
              <section className="rounded-2xl border border-line bg-raised/60 p-4">
                <div className="flex items-baseline justify-between gap-2">
                  <SectionHeading as="h3">Media mix</SectionHeading>
                  <span className="text-xs tabular-nums text-faint">
                    {stats.periodTitles} {stats.periodTitles === 1 ? "title" : "titles"}
                  </span>
                </div>
                <div className="mt-3 flex flex-col gap-3">
                  {stats.mediaBreakdown.map((row) => {
                    const pct = Math.round(row.share * 100);
                    return (
                      <div key={row.kind}>
                        <div className="mb-1.5 flex items-baseline justify-between gap-2 text-xs">
                          <span className="font-medium text-fg">{row.label}</span>
                          <span className="tabular-nums text-dim">
                            {row.count} watched · {pct}%
                          </span>
                        </div>
                        <Progress
                          value={row.share}
                          label={`${row.label} share`}
                          trackClassName="h-1 bg-surface"
                        />
                      </div>
                    );
                  })}
                </div>
              </section>
            ) : null}

            {stats.topTitles.length > 0 ? (
              <section className="rounded-2xl border border-line bg-raised/60 p-4">
                <div className="flex items-baseline justify-between gap-2 pb-1">
                  <SectionHeading as="h3">Most watched</SectionHeading>
                  <span className="text-xs text-faint">Tap to open</span>
                </div>
                <ul className="divide-y divide-line/80">
                  {stats.topTitles.map((entry) => {
                    const countLabel =
                      entry.item.type === "movie"
                        ? "Watched"
                        : `${entry.count} ${entry.count === 1 ? "episode" : "episodes"}`;
                    return (
                      <li key={entry.item.id}>
                        <button
                          type="button"
                          onClick={() => {
                            haptic(8);
                            onClose();
                            onOpenTitle(entry.item.id);
                          }}
                          aria-label={`${entry.item.title}. ${countLabel}. Open details`}
                          className="flex min-h-16 w-full items-center gap-3 py-2.5 text-left active:opacity-80"
                        >
                          <Poster
                            path={entry.item.poster}
                            title={entry.item.title}
                            w={40}
                            h={56}
                            frameClassName="rounded-xl border border-line bg-surface/90"
                          />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-[15px] font-medium text-fg">
                              {entry.item.title}
                            </p>
                            <div className="mt-0.5 flex items-center gap-2 text-xs text-dim">
                              <TypeTag
                                anime={entry.item.anime}
                                type={entry.item.type}
                              />
                              <span className="truncate tabular-nums">
                                {countLabel}
                              </span>
                            </div>
                            <div className="mt-1.5">
                              <Progress
                                value={entry.stats.progress}
                                label={`${entry.item.title} progress`}
                                trackClassName="h-1 bg-surface"
                              />
                            </div>
                          </div>
                          <IconNext className="size-4 shrink-0 text-faint" />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ) : null}
          </>
        )}
      </div>
    </>
    );
}

export default function WatchStatsDrawer({
  open,
  onClose,
  items,
  eps,
  initialTypeFilter,
  onOpenTitle,
}: {
  open: boolean;
  onClose: () => void;
  items: readonly Item[];
  eps: Record<string, EpData>;
  initialTypeFilter: TypeFilter;
  onOpenTitle: (id: string) => void;
}) {
  const [range, setRange] = useState<StatsRange>("30d");
  const [typeFilter, setTypeFilter] = useState<TypeFilter>(initialTypeFilter);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [periodOpen, setPeriodOpen] = useState(false);
  const [prevOpen, setPrevOpen] = useState(open);

  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open) {
      setTypeFilter(initialTypeFilter);
      setSelectedKey(null);
      setPeriodOpen(false);
    }
  }

  const { expanded, setExpanded, drawerPopupRef, onFocusCapture, drawerProps } =
    useDrawerSnap({
      open,
      onClose,
      onReopen: () => {
        setTypeFilter(initialTypeFilter);
        setSelectedKey(null);
      },
    });

  return (
    <Drawer {...drawerProps}>
      <DrawerContent
        ref={drawerPopupRef}
        onFocusCapture={onFocusCapture}
        className={SNAP_DRAWER_CONTENT_CLASS}
      >
        <WatchStatsPanel
          items={items}
          eps={eps}
          range={range}
          setRange={setRange}
          typeFilter={typeFilter}
          setTypeFilter={setTypeFilter}
          selectedKey={selectedKey}
          setSelectedKey={setSelectedKey}
          periodOpen={periodOpen}
          setPeriodOpen={setPeriodOpen}
          expanded={expanded}
          setExpanded={setExpanded}
          onClose={onClose}
          onOpenTitle={onOpenTitle}
        />
      </DrawerContent>
    </Drawer>
  );
}
