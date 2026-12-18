"use client";

import { memo, useCallback, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { flushSync } from "react-dom";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { formatEp, relDay, statsFor } from "@/lib/episodes";
import { quickUnwatch, quickWatch } from "@/lib/actions";
import { backdropUrl } from "@/lib/gallery";
import { setActiveFolderId, useActiveFolderId, useFolders } from "@/lib/folders";
import {
  countByFolder,
  countByStatus,
  filterByFolder,
  filterLibraryItems,
  sortLibraryItems,
  TYPE_FILTER_OPTIONS,
} from "@/lib/library-filter";
import { useLibraryPrefs, type LibraryEpisodeDisplay } from "@/lib/library-prefs";
import { STATUS_OPTIONS } from "@/lib/status";
import { haptic } from "@/lib/toast";
import type { EpData, Item, Status, TypeFilter } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import FolderDrawer from "./FolderDrawer";
import PullDownToOpen from "./PullDownToOpen";
import {
  Empty,
  IconClose,
  IconFilterList,
  IconFolder,
  IconSearch,
  ScreenHeader,
  SectionHeading,
  SwipeRow,
} from "./ui";

let lastFilter: Status = "watching";

const Card = memo(function Card({
  item,
  data,
  episodeDisplay,
  onOpen,
}: {
  item: Item;
  data: EpData | undefined;
  episodeDisplay: LibraryEpisodeDisplay;
  onOpen: (id: string) => void;
}) {
  const st = statsFor(item, data);
  const leftSuffix = st.backlog > 0 ? ` · ${st.backlog} left` : "";
  let sub: string;
  let subNode: ReactNode;
  if (item.type === "movie") {
    sub = item.watched.m ? "Watched" : item.releaseDate && st.aired === 0 ? `Releases ${relDay(item.releaseDate)}` : "Not watched";
    subNode = sub;
  } else if (!data) {
    sub = "Loading episodes…";
    subNode = sub;
  } else if (episodeDisplay === "last") {
    if (st.lastWatched) {
      sub = `Last seen ${formatEp(st.lastWatched)}${leftSuffix}`;
      subNode = (
        <>
          Last seen <span className="text-fg/90">{formatEp(st.lastWatched)}</span>
          {st.backlog > 0 ? (
            <>
              {" · "}
              <span className="text-accent">{st.backlog} left</span>
            </>
          ) : null}
        </>
      );
    } else if (st.total === 0) {
      sub = "No episodes";
      subNode = sub;
    } else if (st.upcoming?.air && st.aired === 0) {
      sub = `${formatEp(st.upcoming)} · ${relDay(st.upcoming.air)}`;
      subNode = sub;
    } else {
      sub = "Not started";
      subNode = sub;
    }
  } else if (st.next) {
    sub = `Next ${formatEp(st.next)}${leftSuffix}`;
    subNode = (
      <>
        Next <span className="text-fg/90">{formatEp(st.next)}</span>
        {st.backlog > 0 ? (
          <>
            {" · "}
            <span className="text-accent">{st.backlog} left</span>
          </>
        ) : null}
      </>
    );
  } else if (st.upcoming?.air) {
    sub = `${formatEp(st.upcoming)} · ${relDay(st.upcoming.air)}`;
    subNode = sub;
  } else {
    sub = st.watched >= st.total && st.total > 0 ? "Caught up" : "No episodes";
    subNode = sub;
  }
  const caughtUp = st.backlog === 0;
  const count = `${st.watched}/${st.aired || st.total}`;
  const backdrop = backdropUrl(item.backdrop, 300);
  const compactSub = caughtUp ? `${sub} · ${item.anime ? "Anime" : item.type === "tv" ? "TV" : "Movie"}` : sub;

  return (
    <li className="cv overflow-hidden rounded-2xl">
      {caughtUp ? (
        <div className="relative flex h-[64px] items-center justify-between gap-3 overflow-hidden rounded-2xl border border-line/80 bg-surface/75 px-3.5">
          <button onClick={() => onOpen(item.id)} className="min-w-0 flex-1 text-left">
            <p className="truncate text-[15px] font-medium text-fg">{item.title}</p>
            <p className="mt-0.5 truncate text-xs text-dim">{compactSub}</p>
          </button>
          <span className="shrink-0 text-xs tabular-nums text-dim">{count}</span>
        </div>
      ) : (
        <SwipeRow
          onSwipeRight={() => quickWatch(item, data)}
          onSwipeLeft={() => quickUnwatch(item, data)}
          rightLabel="+1 ep"
          leftLabel="-1 ep"
          reveal="solid"
          contentClassName="bg-surface"
        >
          <div className="relative h-[74px] overflow-hidden rounded-2xl border border-line bg-surface">
            {backdrop ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={backdrop}
                alt=""
                aria-hidden
                loading="lazy"
                decoding="async"
                draggable={false}
                className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-35"
              />
            ) : null}
            <div
              aria-hidden
              className="pointer-events-none absolute inset-0 bg-linear-to-r from-surface via-surface/90 to-transparent"
            />
            <div className="relative z-10 flex h-full items-center gap-3 px-3.5">
              <button
                onClick={() => onOpen(item.id)}
                className="flex h-full min-w-0 flex-1 items-center text-left"
                aria-label={`${item.title}. ${sub}. Open details`}
              >
                <div className="min-w-0">
                  <p className="truncate text-[15px] font-semibold text-fg">{item.title}</p>
                  <p className="mt-0.5 truncate text-xs text-dim">{subNode}</p>
                </div>
              </button>
              <span className="shrink-0 rounded-full bg-black/65 px-2.5 py-1 text-[11px] font-medium tabular-nums text-fg backdrop-blur-sm">
                {count}
              </span>
            </div>
            <div
              role="progressbar"
              aria-label={`${item.title} progress`}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(st.progress * 100)}
              className="absolute inset-x-0 bottom-0 h-[2.5px] bg-raised"
            >
              <div className="h-full origin-left bg-accent transition-transform duration-300" style={{ transform: `scaleX(${st.progress})` }} />
            </div>
          </div>
        </SwipeRow>
      )}
    </li>
  );
});

export default function Library({
  items,
  eps,
  onOpen,
  goSearch,
  scrollRef,
}: {
  items: Item[];
  eps: Record<string, EpData>;
  onOpen: (id: string) => void;
  goSearch: () => void;
  scrollRef: RefObject<HTMLElement | null>;
}) {
  const [filter, setFilterState] = useState<Status>(lastFilter);
  const folderId = useActiveFolderId();
  const [folderDrawerOpen, setFolderDrawerOpen] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState<TypeFilter>("all");
  const inputRef = useRef<HTMLInputElement | null>(null);
  const folderStripRef = useRef<HTMLDivElement | null>(null);
  const activeFolderBtnRef = useRef<HTMLButtonElement | null>(null);
  const reduce = useReducedMotion() ?? false;
  const folders = useFolders();
  const { sort, episodeDisplay } = useLibraryPrefs();

  const validFolderIds = useMemo(() => new Set(folders.map((f) => f.id)), [folders]);
  const selectedFolderId = folderId && validFolderIds.has(folderId) ? folderId : null;
  const activeFolder = selectedFolderId ? folders.find((f) => f.id === selectedFolderId) ?? null : null;

  useEffect(() => {
    const strip = folderStripRef.current;
    const btn = activeFolderBtnRef.current;
    if (!strip || !btn || !selectedFolderId) return;
    const stripRect = strip.getBoundingClientRect();
    const btnRect = btn.getBoundingClientRect();
    if (btnRect.left < stripRect.left || btnRect.right > stripRect.right) {
      strip.scrollLeft += btnRect.left - stripRect.left - (stripRect.width - btnRect.width) / 2;
    }
  }, [selectedFolderId]);

  const setFilter = (f: Status) => {
    // Remember the last filter across tab switches.
    // eslint-disable-next-line react-hooks/globals
    lastFilter = f;
    setFilterState(f);
  };

  const setFolder = (id: string | null) => {
    haptic(8);
    setActiveFolderId(id);
  };

  const openFoldersFromPull = useCallback(async () => {
    setFolderDrawerOpen(true);
  }, []);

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

  const folderItems = useMemo(
    () => filterByFolder(filteredItems, selectedFolderId, validFolderIds),
    [filteredItems, selectedFolderId, validFolderIds],
  );

  const counts = useMemo(() => countByStatus(folderItems), [folderItems]);
  const folderCounts = useMemo(
    () => countByFolder(filteredItems, folders, filter),
    [filteredItems, folders, filter],
  );

  const list = useMemo(
    () => sortLibraryItems(folderItems.filter((i) => i.status === filter), eps, undefined, sort),
    [folderItems, eps, filter, sort],
  );

  const { readyList, caughtUpList } = useMemo(() => {
    if (filter !== "watching" || sort !== "smart" || !list.length) {
      return { readyList: list, caughtUpList: [] as Item[] };
    }
    const ready: Item[] = [];
    const caughtUp: Item[] = [];
    for (const item of list) {
      if (statsFor(item, eps[item.id]).backlog > 0) ready.push(item);
      else caughtUp.push(item);
    }
    return { readyList: ready, caughtUpList: caughtUp };
  }, [filter, sort, list, eps]);
  const splitWatching = readyList.length > 0 && caughtUpList.length > 0;

  const activeStatusLabel = STATUS_OPTIONS.find((f) => f.id === filter)?.label ?? "";
  const otherMatches = filterActive
    ? STATUS_OPTIONS.filter((s) => s.id !== filter && counts[s.id] > 0)
    : [];

  const otherFolderMatches = useMemo(() => {
    if (!filterActive || !folders.length) return [];
    const matches: { id: string | null; label: string; count: number; status: Status }[] = [];
    if (selectedFolderId !== null) {
      const rootItems = filterByFolder(filteredItems, null, validFolderIds);
      if (rootItems.length > 0) {
        const rootStatus =
          rootItems.some((i) => i.status === filter)
            ? filter
            : STATUS_OPTIONS.find((s) => rootItems.some((i) => i.status === s.id))?.id ?? filter;
        matches.push({ id: null, label: "Library", count: rootItems.length, status: rootStatus });
      }
    }
    for (const f of folders) {
      if (f.id === selectedFolderId) continue;
      const inFolder = filteredItems.filter((i) => i.folderId === f.id);
      if (inFolder.length > 0) {
        const folderStatus =
          inFolder.some((i) => i.status === filter)
            ? filter
            : STATUS_OPTIONS.find((s) => inFolder.some((i) => i.status === s.id))?.id ?? filter;
        matches.push({ id: f.id, label: f.name, count: inFolder.length, status: folderStatus });
      }
    }
    return matches;
  }, [filterActive, folders, selectedFolderId, filteredItems, validFolderIds, filter]);

  const hasItemsInOtherFolders =
    folders.length > 0 &&
    selectedFolderId === null &&
    items.some((i) => i.status === filter && i.folderId && validFolderIds.has(i.folderId));

  const headerSub = activeFolder
    ? filterActive
      ? `${folderItems.length} of ${items.length} ${items.length === 1 ? "title" : "titles"}`
      : `${activeFolder.name} · ${folderItems.length} ${folderItems.length === 1 ? "title" : "titles"}`
    : filterActive || folderItems.length !== items.length
      ? `${folderItems.length} of ${items.length} ${items.length === 1 ? "title" : "titles"}`
      : `${items.length} ${items.length === 1 ? "title" : "titles"}`;

  return (
    <div className="flex min-h-full flex-col">
      <PullDownToOpen
        className="flex flex-1 flex-col"
        canLoad={!folderDrawerOpen}
        onLoad={openFoldersFromPull}
        resetKey={folderDrawerOpen ? "open" : "closed"}
        scrollRef={scrollRef}
        actionLabel="manage folders"
        busyLabel="Opening folders"
        allowTyping
      >
        <ScreenHeader
          title="Library"
          sub={headerSub}
          right={
            <div className="flex items-center gap-0.5">
              <Button
                variant="ghost"
                type="button"
                onClick={() => setFolderDrawerOpen(true)}
                aria-label="Manage folders"
                aria-haspopup="dialog"
                aria-expanded={folderDrawerOpen}
                className={cn(
                  "-mb-1 -mt-3.5 flex size-11 shrink-0 items-center justify-center rounded-full border-0 bg-transparent p-0 hover:bg-transparent active:scale-95 active:bg-transparent aria-expanded:bg-transparent dark:hover:bg-transparent",
                  folderDrawerOpen
                    ? "text-accent hover:text-accent aria-expanded:text-accent"
                    : "text-dim hover:text-fg",
                )}
              >
                <IconFolder className="size-5 translate-y-[5px]" />
              </Button>
              {hasItems ? (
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
              ) : null}
            </div>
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
          className={cn(
            "no-scrollbar flex gap-1.5 overflow-x-auto overscroll-x-contain px-4 pt-1",
            folders.length ? "pb-2" : "pb-3",
          )}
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

        <AnimatePresence mode="wait" initial={false}>
          {folders.length > 0 ? (
            <motion.div
              key="library-folders-bar"
              initial={{ opacity: 0, height: 0, y: reduce ? 0 : -6 }}
              animate={{ opacity: 1, height: "auto", y: 0 }}
              exit={{ opacity: 0, height: 0, y: reduce ? 0 : -6 }}
              transition={{ duration: reduce ? 0 : 0.16, ease: "easeOut" }}
              className="overflow-hidden"
            >
              <div
                ref={folderStripRef}
                role="group"
                aria-label="Folders"
                className="no-scrollbar flex gap-1.5 overflow-x-auto overscroll-x-contain px-4 pb-3 pt-0.5"
              >
                {folders.map((folder) => {
                  const selected = selectedFolderId === folder.id;
                  const count = folderCounts[folder.id] ?? 0;
                  return (
                    <button
                      ref={selected ? activeFolderBtnRef : undefined}
                      key={folder.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => setFolder(selected ? null : folder.id)}
                      className={cn(
                        "h-9 shrink-0 whitespace-nowrap rounded-full px-3.5 text-[13px] transition-colors active:scale-95",
                        selected
                          ? "bg-accent font-medium text-black"
                          : "bg-surface text-dim active:bg-raised",
                      )}
                    >
                      {folder.name}
                      <span className={cn("ml-1.5 tabular-nums", selected ? "text-black/50" : "text-faint")}>
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>
            </motion.div>
          ) : null}
        </AnimatePresence>

        {list.length ? (
          <>
            {splitWatching ? (
              <>
                <section>
                  <div className="flex items-center justify-between px-4 pb-2 pt-2">
                    <SectionHeading as="h2" tone="accent">Ready to watch · {readyList.length}</SectionHeading>
                    <span className="text-[10.5px] text-faint">Swipe ↔ ep</span>
                  </div>
                  <ul className="space-y-2 px-4">
                    {readyList.map((i) => (
                      <Card key={i.id} item={i} data={eps[i.id]} episodeDisplay={episodeDisplay} onOpen={onOpen} />
                    ))}
                  </ul>
                </section>
                <section>
                  <SectionHeading as="h2" className="px-4 pb-2 pt-5 text-dim">
                    Caught up · {caughtUpList.length}
                  </SectionHeading>
                  <ul className="space-y-2 px-4">
                    {caughtUpList.map((i) => (
                      <Card key={i.id} item={i} data={eps[i.id]} episodeDisplay={episodeDisplay} onOpen={onOpen} />
                    ))}
                  </ul>
                </section>
              </>
            ) : (
              <ul className="space-y-2 px-4">
                {list.map((i) => (
                  <Card key={i.id} item={i} data={eps[i.id]} episodeDisplay={episodeDisplay} onOpen={onOpen} />
                ))}
              </ul>
            )}
            <p className="px-6 py-6 text-center text-[11px] text-faint">Swipe → to mark next episode · ← to undo</p>
          </>
        ) : (
          <div>
            <Empty
              title={
                !hasItems
                  ? "Your library is empty"
                  : filterActive
                    ? `No matches in ${activeFolder ? `${activeFolder.name} · ` : ""}${activeStatusLabel}`
                    : activeFolder
                      ? `Nothing in ${activeFolder.name} · ${activeStatusLabel}`
                      : `Nothing in ${activeStatusLabel}`
              }
              hint={
                !hasItems
                  ? "Search for a show, anime or movie to start tracking."
                  : filterActive
                    ? otherMatches.length || otherFolderMatches.length
                      ? "Matches found elsewhere below."
                      : "Try a different title or type filter."
                    : activeFolder && folderItems.length === 0
                      ? "Open a title and tap this folder to move it here."
                      : hasItemsInOtherFolders
                        ? "Titles moved to folders appear under their folder pill."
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
                {otherFolderMatches.map((m) => (
                  <Button
                    key={m.id ?? "root"}
                    type="button"
                    onClick={() => {
                      setFolder(m.id);
                      setFilter(m.status);
                    }}
                    className="h-10 rounded-full bg-fg px-4 text-[13px] font-medium text-black hover:bg-fg active:opacity-80"
                  >
                    Show in {m.label} ({m.count})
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
      </PullDownToOpen>

      <FolderDrawer
        open={folderDrawerOpen}
        onClose={() => setFolderDrawerOpen(false)}
        items={items}
      />
    </div>
  );
}
