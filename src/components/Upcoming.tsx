"use client";

import { memo, useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { motion, useReducedMotion } from "motion/react";
import { quickUnwatch, quickWatchKey } from "@/lib/actions";
import { formatEpKey, todayStr } from "@/lib/episodes";
import { TYPE_FILTER_OPTIONS } from "@/lib/library-filter";
import { setNotificationsEnabled } from "@/lib/notify";
import { haptic } from "@/lib/toast";
import type { EpData, Item, TypeFilter } from "@/lib/types";
import { buildUpcoming, filterUpcoming, type FreshRow, type SoonRow } from "@/lib/upcoming";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useNotificationSettings } from "./useNotificationSettings";
import {
  Empty,
  IconClose,
  IconFilterList,
  IconPlus,
  IconSearch,
  Poster,
  ScreenHeader,
  SectionHeading,
  SwipeRow,
  TypeTag,
} from "./ui";

const NOTIF_BANNER_DISMISSED_KEY = "tracker:upcoming-notif-dismissed";

const FreshItemRow = memo(function FreshItemRow({
  row,
  data,
  onOpen,
}: {
  row: FreshRow;
  data: EpData | undefined;
  onOpen: (id: string) => void;
}) {
  const detailLabel = row.epName ? `${row.label} · ${row.epName}` : row.label;
  const markAction =
    row.epKey === "m"
      ? `Mark ${row.item.title} watched`
      : `Mark ${formatEpKey(row.epKey)} of ${row.item.title} watched`;

  return (
    <li className="cv">
      <SwipeRow
        onSwipeRight={() => quickWatchKey(row.item, row.epKey)}
        onSwipeLeft={() => quickUnwatch(row.item, data)}
        rightLabel="+1 watched"
        leftLabel="Undo last"
      >
        <div className="flex items-center gap-3 px-4 py-1.5">
          <button
            type="button"
            onClick={() => onOpen(row.item.id)}
            className="flex min-w-0 flex-1 items-center gap-3 rounded-md text-left active:bg-white/[0.05]"
            aria-label={`${row.item.title}. ${detailLabel}, ${row.relDate}. Open details`}
          >
            <Poster path={row.item.poster} title={row.item.title} w={36} h={52} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[15px] font-semibold text-white">{row.item.title}</p>
              <div className="mt-0.5 flex items-center gap-2 text-xs text-dim">
                <TypeTag anime={row.item.anime} type={row.item.type} />
                <span className="truncate">{detailLabel}</span>
                <span className="ml-auto shrink-0 text-dim">{row.relDate}</span>
              </div>
            </div>
          </button>
          <button
            type="button"
            onClick={() => {
              haptic();
              quickWatchKey(row.item, row.epKey);
            }}
            aria-label={markAction}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/20 text-accent transition-transform active:scale-[0.97] active:bg-white/10"
          >
            <IconPlus />
          </button>
        </div>
      </SwipeRow>
    </li>
  );
});

const SoonItemRow = memo(function SoonItemRow({
  row,
  relDate,
  onOpen,
}: {
  row: SoonRow;
  relDate: string;
  onOpen: (id: string) => void;
}) {
  const detailLabel =
    row.sameDayCount > 1
      ? `${row.label} +${row.sameDayCount - 1} more`
      : row.epName
        ? `${row.label} · ${row.epName}`
        : row.label;
  const statusLabel = row.item.status === "planned" ? "Planned" : "Watching";

  return (
    <li className="cv">
      <Button
        type="button"
        onClick={() => onOpen(row.item.id)}
        aria-label={`${row.item.title}. ${detailLabel}, ${relDate}, ${statusLabel}. Open details`}
        className="flex h-auto w-full items-center gap-3 rounded-none border-0 bg-transparent px-4 py-1.5 text-left font-normal text-inherit hover:bg-transparent active:bg-white/[0.04]"
      >
        <Poster path={row.item.poster} title={row.item.title} w={36} h={52} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[15px] font-semibold text-white">{row.item.title}</p>
          <div className="mt-0.5 flex items-center gap-2 text-xs text-dim">
            <TypeTag anime={row.item.anime} type={row.item.type} />
            <span className="truncate">{detailLabel}</span>
            <span className="ml-auto shrink-0">{statusLabel}</span>
          </div>
        </div>
      </Button>
    </li>
  );
});

export default function Upcoming({
  items,
  eps,
  onOpen,
}: {
  items: Item[];
  eps: Record<string, EpData>;
  onOpen: (id: string) => void;
}) {
  const { notif, setNotif, supported, denied } = useNotificationSettings();
  const [bannerDismissed, setBannerDismissed] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState<TypeFilter>("all");
  const inputRef = useRef<HTMLInputElement | null>(null);
  const reduce = useReducedMotion() ?? false;
  const today = todayStr();

  useEffect(() => {
    try {
      // Sync dismissed prompt preference after mount without SSR mismatch.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (localStorage.getItem(NOTIF_BANNER_DISMISSED_KEY) === "1") setBannerDismissed(true);
    } catch {
      /* ignore */
    }
  }, []);

  const upcoming = useMemo(() => buildUpcoming(items, eps, today), [items, eps, today]);
  const totalCount = upcoming.fresh.length + upcoming.soonCount;
  const hasUpcoming = totalCount > 0;
  const barVisible = filterOpen && hasUpcoming;
  const activeQuery = hasUpcoming ? query : "";
  const activeType = hasUpcoming ? typeFilter : "all";
  const filterActive = activeQuery.trim().length > 0 || activeType !== "all";

  const visible = useMemo(
    () => filterUpcoming(upcoming, activeQuery, activeType),
    [upcoming, activeQuery, activeType],
  );
  const visibleCount = visible.fresh.length + visible.soonCount;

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

  const dismissBanner = () => {
    haptic(8);
    setBannerDismissed(true);
    try {
      localStorage.setItem(NOTIF_BANNER_DISMISSED_KEY, "1");
    } catch {
      /* ignore */
    }
  };

  const headerSub = !hasUpcoming
    ? "Releases for what you track"
    : filterActive
      ? `${visibleCount} of ${totalCount} ${totalCount === 1 ? "release" : "releases"}`
      : upcoming.fresh.length > 0 && upcoming.soonCount > 0
        ? `${upcoming.fresh.length} new · ${upcoming.soonCount} coming up`
        : upcoming.fresh.length > 0
          ? `${upcoming.fresh.length} new to watch`
          : `${upcoming.soonCount} coming up`;

  return (
    <div className="bg-gradient-to-b from-emerald-950/60 via-transparent to-transparent bg-[length:100%_280px] bg-no-repeat">
      <ScreenHeader
        title="Upcoming"
        sub={headerSub}
        right={
          hasUpcoming ? (
            <Button
              variant="ghost"
              type="button"
              onClick={toggleFilterBar}
              aria-label={barVisible ? "Close upcoming filter" : "Filter upcoming"}
              aria-expanded={barVisible}
              aria-controls="upcoming-filter-bar"
              className={cn(
                "-mb-1 -mt-3.5 flex size-11 shrink-0 items-center justify-center rounded-full border-0 bg-transparent p-0 hover:bg-transparent active:scale-[0.97] active:bg-transparent aria-expanded:bg-transparent dark:hover:bg-transparent",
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
          id="upcoming-filter-bar"
          initial={{ opacity: 0, y: reduce ? 0 : -6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: reduce ? 0 : 0.16, ease: "easeOut" }}
        >
          <div className="px-4 pb-2.5 pt-1">
            <label className="flex h-11 items-center gap-2 overflow-hidden rounded-full bg-raised px-3.5 text-dim focus-within:ring-1 focus-within:ring-accent/60">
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
                placeholder="Filter upcoming"
                aria-label="Filter upcoming"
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
                  aria-label="Clear upcoming filter"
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
                    "h-9 shrink-0 whitespace-nowrap rounded-full px-3.5 text-xs transition-colors active:scale-[0.97]",
                    selected
                      ? "bg-accent font-semibold text-black hover:bg-accent-hover"
                      : "bg-chip font-semibold text-white active:bg-raised",
                  )}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </motion.div>
      ) : null}

      {supported && !notif && !denied && !bannerDismissed ? (
        <div className="mx-4 mb-3 mt-1 flex h-11 items-center overflow-hidden rounded-2xl bg-raised">
          <Button
            type="button"
            variant="ghost"
            onClick={async () => setNotif(await setNotificationsEnabled(true))}
            className="flex h-full min-w-0 flex-1 items-center justify-between gap-2 rounded-none border-0 bg-transparent pl-4 pr-2 font-normal text-dim hover:bg-transparent hover:text-dim active:bg-raised dark:hover:bg-transparent"
          >
            <span className="truncate">Turn on release alerts</span>
            <span className="shrink-0 font-medium text-accent">Enable</span>
          </Button>
          <Button
            type="button"
            variant="ghost"
            onClick={dismissBanner}
            aria-label="Dismiss release alert prompt"
            className="flex size-11 shrink-0 items-center justify-center rounded-none border-0 bg-transparent p-0 text-faint hover:bg-transparent hover:text-dim active:bg-raised dark:hover:bg-transparent"
          >
            <IconClose className="size-4" />
          </Button>
        </div>
      ) : null}

      {visible.fresh.length ? (
        <section>
          <div className="flex items-baseline justify-between px-4 pb-1 pt-3">
            <SectionHeading as="h2" tone="accent">
              New to watch
            </SectionHeading>
            <span className="text-[11px] tabular-nums text-faint">
              {visible.fresh.length} ready
            </span>
          </div>
          <ul>
            {visible.fresh.map((r) => (
              <FreshItemRow
                key={r.item.id}
                row={r}
                data={eps[r.item.id]}
                onOpen={onOpen}
              />
            ))}
          </ul>
        </section>
      ) : null}

      {visible.groups.map((g) => (
        <section key={g.date}>
          <div className="flex items-baseline justify-between px-4 pb-1 pt-4">
            <SectionHeading as="h2">{g.relDate}</SectionHeading>
            {g.daysUntil >= 2 ? (
              <span className="text-[11px] tabular-nums text-faint">
                in {g.daysUntil}d
              </span>
            ) : null}
          </div>
          <ul>
            {g.rows.map((r) => (
              <SoonItemRow
                key={r.item.id}
                row={r}
                relDate={g.relDate}
                onOpen={onOpen}
              />
            ))}
          </ul>
        </section>
      ))}

      {visible.fresh.length ? (
        <p className="px-6 py-6 text-center text-[11px] text-faint">
          Swipe → to mark watched · ← to undo
        </p>
      ) : null}

      {!hasUpcoming ? (
        <Empty
          title="Nothing scheduled"
          hint="Episodes and movie releases for titles in Watching or Planned will show up here."
        />
      ) : !visibleCount ? (
        <div>
          <Empty
            title="No matching releases"
            hint="Try a different title, episode, or type filter."
          />
          <div className="flex justify-center px-4">
            <Button
              type="button"
              variant="ghost"
              onClick={resetFilters}
              className="h-10 rounded-full border-0 bg-chip px-4 text-xs font-semibold text-white hover:bg-chip hover:text-white active:bg-raised"
            >
              Reset filter
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
