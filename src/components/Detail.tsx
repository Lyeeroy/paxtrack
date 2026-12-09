"use client";

import { memo, useCallback, useEffect, useMemo, useRef, useState, type Ref } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { quickWatch } from "@/lib/actions";
import { flatEps, formatEp, relDay, seasonStatsFor, statsFor, todayStr, type Ep } from "@/lib/episodes";
import { useFolders } from "@/lib/folders";
import { cachedInfo, loadInfo, type TitleInfo, refreshItem } from "@/lib/refresh";
import { STATUS_OPTIONS } from "@/lib/status";
import { isEdgeBackCompleted, shouldStartEdgeBack } from "@/lib/pointer";
import { markUpTo, removeItem, setItemFolder, setSeason, setStatus, toggleEpisode, unmarkFrom } from "@/lib/store";
import { haptic, showToast } from "@/lib/toast";
import type { EpData, Item } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import InfoDrawer from "./InfoDrawer";
import PullDownToOpen from "./PullDownToOpen";
import { useTapAgain } from "./useTapAgain";
import { IconArrowDown, IconBack, IconCheck, Poster, Progress, SectionHeading, SwipeRow, TypeTag } from "./ui";

// shadcn's Button base adds a border, padding, a font and a press translate.
// Neutralise those so Detail keeps its existing flat, token-styled buttons;
// call sites re-add the exact size, radius and press feedback they had before.
const flatButton =
  "border-0 bg-transparent p-0 text-inherit transition-none hover:bg-transparent hover:text-inherit active:not-aria-[haspopup]:translate-y-0";

const EpRow = memo(function EpRow({
  id,
  ep,
  watched,
  aired,
  isNext = false,
  buttonRef,
}: {
  id: string;
  ep: Ep;
  watched: boolean;
  aired: boolean;
  isNext?: boolean;
  buttonRef?: Ref<HTMLButtonElement>;
}) {
  return (
    <li className="cv border-b border-line/60">
      <SwipeRow
        onSwipeRight={() => {
          markUpTo(id, ep.key);
          showToast(`Marked up to ${formatEp(ep)}`);
        }}
        onSwipeLeft={() => {
          unmarkFrom(id, ep.key);
          showToast(`Cleared from ${formatEp(ep)}`);
        }}
        rightLabel="Mark up to here"
        leftLabel="Clear from here"
      >
        <button
          ref={buttonRef}
          onClick={() => {
            haptic(8);
            toggleEpisode(id, ep.key);
          }}
          aria-pressed={watched}
          aria-label={`${formatEp(ep)} ${ep.name}${ep.air ? ", " + ep.air : ""}${watched ? ", watched" : ""}${isNext ? ", up next" : ""}`}
          className={`flex min-h-[52px] w-full items-center gap-3 px-4 py-2 text-left active:bg-surface ${aired ? "" : "opacity-50"}`}
        >
          <span className={cn("w-8 shrink-0 text-center text-xs tabular-nums", isNext ? "font-medium text-accent" : "text-faint")}>{ep.e}</span>
          <span className="min-w-0 flex-1">
            <span className={`block truncate text-[14px] ${watched ? "text-dim" : "text-fg"}`}>{ep.name}</span>
            <span className="block truncate text-[11px] text-faint">
              {ep.air ? (aired ? relDay(ep.air) : `Airs ${relDay(ep.air)}`) : "TBA"}
              {isNext ? (
                <>
                  {" · "}
                  <span className="font-medium text-accent">Up next</span>
                </>
              ) : null}
            </span>
          </span>
          <span
            className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border ${
              watched ? "border-accent bg-accent text-black" : "border-line text-transparent"
            }`}
          >
            <IconCheck className="h-3.5 w-3.5" />
          </span>
        </button>
      </SwipeRow>
    </li>
  );
});

export default function Detail({
  item,
  data,
  items,
  infoOpen,
  onOpenInfo,
  onCloseInfo,
  onOpen,
  onClose,
  onUntrack,
}: {
  item: Item;
  data: EpData | undefined;
  items: Item[];
  infoOpen: boolean;
  onOpenInfo: () => void;
  onCloseInfo: () => void;
  onOpen: (id: string, preview?: Item) => void;
  onClose: () => void;
  onUntrack: (item: Item) => void;
}) {
  const [season, setSeasonSel] = useState<number | null>(null);
  const [hideWatched, setHideWatched] = useState(false);
  const { armed: confirm, arm: armRemove, disarm: disarmRemove } = useTapAgain<boolean>();
  const { armed: confirmUntrack, arm: armUntrack, disarm: disarmUntrack } = useTapAgain<boolean>();
  const [info, setInfo] = useState<TitleInfo | null>(() => cachedInfo(item.id));
  const [infoResolved, setInfoResolved] = useState(() => !!info);
  const edge = useRef<{ id: number; x: number; y: number } | null>(null);
  const stopEdgeWindow = useRef<(() => void) | null>(null);
  const suppressBackClick = useRef(false);
  const suppressTimer = useRef(0);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const seasonStripRef = useRef<HTMLDivElement | null>(null);
  const seasonTabRefs = useRef(new Map<number, HTMLButtonElement | null>());
  const didCenterSeasonRef = useRef(false);
  const nextEpRef = useRef<HTMLButtonElement | null>(null);

  const clearEdge = useCallback(() => {
    edge.current = null;
    stopEdgeWindow.current?.();
    stopEdgeWindow.current = null;
  }, []);

  useEffect(() => {
    if (infoOpen) clearEdge();
  }, [infoOpen, clearEdge]);

  useEffect(() => {
    return () => {
      clearEdge();
      window.clearTimeout(suppressTimer.current);
    };
  }, [clearEdge]);
  const today = todayStr();
  const reduce = useReducedMotion() ?? false;
  const folders = useFolders();
  const showFolders = folders.length > 0 && !item.preview && !item.deleted;

  useEffect(() => {
    let alive = true;
    const missingDates = item.releaseDate === undefined || (item.type === "tv" && item.lastAirDate === undefined);
    const stale = !item.refreshedAt || Date.now() - item.refreshedAt > 3600_000 || missingDates || !item.tvStatus;
    if ((item.type === "tv" && !data) || stale) {
      void refreshItem(item).then(() => {
        if (!alive) return;
        const c = cachedInfo(item.id);
        if (c) {
          setInfo(c);
          setInfoResolved(true);
        }
      });
    }
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item.id]);

  useEffect(() => {
    if (!infoOpen || info) return;
    let alive = true;
    void loadInfo(item).then((r) => {
      if (!alive) return;
      if (r) setInfo(r);
      setInfoResolved(true);
    });
    return () => {
      alive = false;
    };
  }, [infoOpen, info, item]);

  const openInfoFromPull = useCallback(async () => {
    onOpenInfo();
  }, [onOpenInfo]);

  const st = useMemo(() => statsFor(item, data, today), [item, data, today]);
  const eps = useMemo(() => flatEps(data), [data]);
  const seasonStats = useMemo(() => seasonStatsFor(item, data, today), [item, data, today]);
  const current = season ?? st.next?.s ?? st.upcoming?.s ?? seasonStats[seasonStats.length - 1]?.n ?? 1;
  const activeSeason = seasonStats.find((s) => s.n === current);
  const list = useMemo(() => eps.filter((e) => e.s === current), [eps, current]);
  const watchedInSeason = activeSeason?.watched ?? 0;
  const unwatchedInSeason = list.length - watchedInSeason;
  const seasonDone = activeSeason?.done ?? (list.length > 0 && watchedInSeason === list.length);
  const nextInSeason = st.next && st.next.s === current ? st.next : null;
  const nextIndex = nextInSeason ? list.findIndex((e) => e.key === nextInSeason.key) : -1;
  const visibleList = useMemo(
    () => (hideWatched ? list.filter((e) => !item.watched[e.key]) : list),
    [hideWatched, list, item.watched],
  );

  useEffect(() => {
    const strip = seasonStripRef.current;
    const btn = seasonTabRefs.current.get(current);
    if (!strip || !btn) return;
    const target = btn.offsetLeft - (strip.clientWidth - btn.clientWidth) / 2;
    const behavior: ScrollBehavior = !didCenterSeasonRef.current || reduce ? "auto" : "smooth";
    didCenterSeasonRef.current = true;
    strip.scrollTo({ left: Math.max(0, target), behavior });
  }, [current, reduce, seasonStats.length]);

  const jumpToNext = () => {
    const el = nextEpRef.current;
    if (!el) return;
    haptic(8);
    el.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "center" });
    el.focus({ preventScroll: true });
  };

  // {season}/{episode} in the Links page track the library's up-next position.
  // When there is no next episode, stay in the displayed season at the first
  // unwatched entry (or the last one if the season is already complete).
  const linkSeason = st.next?.s ?? current;
  const lastWatchedE = list.filter((e) => item.watched[e.key]).map((e) => e.e).pop() ?? 0;
  const lastE = list.length ? list[list.length - 1].e : 0;
  const linkEpisode = st.next?.e ?? list.find((e) => !item.watched[e.key])?.e ?? Math.min(lastWatchedE + 1 || 1, lastE || 1);

  const releaseDate = info?.releaseDate ?? item.releaseDate ?? null;
  const tvStatus = info?.status ?? item.tvStatus ?? null;
  const meta = [
    item.type === "movie" ? (releaseDate ? releaseDate.slice(0, 4) : "") : st.total ? `${st.total} episodes` : "",
    tvStatus ?? "",
  ].filter(Boolean);

  return (
    <div
      ref={scrollRef}
      data-edge-back
      className={`no-scrollbar anim-slide absolute inset-0 z-40 overflow-x-hidden bg-black ${infoOpen ? "overflow-y-hidden" : "overflow-y-auto overscroll-y-contain"}`}
      role="dialog"
      aria-label={item.title}
      aria-hidden={infoOpen || undefined}
      onPointerDownCapture={(e) => {
        const scroller = scrollRef.current;
        const target = e.target as Node | null;
        // InfoDrawer and GalleryLightbox render inside Detail's React tree via
        // portals; never intercept or consume their synthetic pointer events.
        if (infoOpen || !scroller || !target || !scroller.contains(target)) {
          return;
        }
        suppressBackClick.current = false;
        window.clearTimeout(suppressTimer.current);
        clearEdge();
        // The left-edge back gesture owns the first 24 px even over episode
        // rows, which are full-bleed. Otherwise SwipeRow claims the drag and
        // marks episodes instead of closing the detail view.
        if (
          shouldStartEdgeBack({
            clientX: e.clientX,
            isPrimary: e.isPrimary,
            pointerType: e.pointerType,
            button: e.button,
            blocked: infoOpen,
          })
        ) {
          const pointerId = e.pointerId;
          edge.current = { id: pointerId, x: e.clientX, y: e.clientY };

          const finishEdge = (clientX: number, clientY: number) => {
            const s = edge.current;
            if (!s || s.id !== pointerId) return;
            clearEdge();
            if (isEdgeBackCompleted(s, { x: clientX, y: clientY })) {
              // SwipeRow never saw pointer-down, so its own dragged-click guard
              // stays off; suppress the click that would toggle the episode below.
              suppressBackClick.current = true;
              window.clearTimeout(suppressTimer.current);
              suppressTimer.current = window.setTimeout(() => {
                suppressBackClick.current = false;
              }, 250);
              onClose();
            }
          };

          const onWindowMove = (ev: PointerEvent) => {
            if (ev.pointerId === pointerId && ev.pointerType === "mouse" && ev.buttons === 0) {
              clearEdge();
            }
          };
          const onWindowUp = (ev: PointerEvent) => {
            if (ev.pointerId === pointerId) finishEdge(ev.clientX, ev.clientY);
          };
          const onWindowCancel = (ev: PointerEvent) => {
            if (ev.pointerId === pointerId) clearEdge();
          };
          const onWindowEscape = () => clearEdge();
          const onVisibilityChange = () => {
            if (document.visibilityState === "hidden") clearEdge();
          };

          window.addEventListener("pointermove", onWindowMove, { passive: true });
          window.addEventListener("pointerup", onWindowUp, true);
          window.addEventListener("pointercancel", onWindowCancel, true);
          window.addEventListener("blur", onWindowEscape);
          window.addEventListener("pagehide", onWindowEscape);
          document.addEventListener("visibilitychange", onVisibilityChange);
          stopEdgeWindow.current = () => {
            window.removeEventListener("pointermove", onWindowMove);
            window.removeEventListener("pointerup", onWindowUp, true);
            window.removeEventListener("pointercancel", onWindowCancel, true);
            window.removeEventListener("blur", onWindowEscape);
            window.removeEventListener("pagehide", onWindowEscape);
            document.removeEventListener("visibilitychange", onVisibilityChange);
          };
          e.stopPropagation();
        }
      }}
      onPointerCancel={(e) => {
        if (edge.current?.id === e.pointerId) clearEdge();
      }}
      onClickCapture={(e) => {
        const scroller = scrollRef.current;
        const target = e.target as Node | null;
        if (!scroller || !target || !scroller.contains(target)) return;
        if (suppressBackClick.current) {
          suppressBackClick.current = false;
          window.clearTimeout(suppressTimer.current);
          e.preventDefault();
          e.stopPropagation();
        }
      }}
    >
      <PullDownToOpen
        canLoad={!infoOpen}
        onLoad={openInfoFromPull}
        resetKey={infoOpen ? "open" : "closed"}
        scrollRef={scrollRef}
        actionLabel="open details"
        busyLabel="Opening details"
      >
        <div className="mx-auto w-full min-w-0 max-w-xl pb-[calc(var(--app-bottom-inset,env(safe-area-inset-bottom))+32px)]">
          <div className="sticky top-0 z-10 flex items-center bg-black/90 px-2 pt-[env(safe-area-inset-top)]">
            <Button
              variant="ghost"
              onClick={onClose}
              aria-label="Back"
              className={cn(flatButton, "flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-fg has-data-[icon=inline-start]:pl-0 hover:text-fg active:bg-surface")}
            >
              <IconBack className="size-6" data-icon="inline-start" />
            </Button>
            <p className="min-w-0 flex-1 truncate pr-4 text-sm text-dim">{item.title}</p>
          </div>
  
          <div className="flex min-w-0 gap-4 px-4 pt-2">
            <Button
              variant="ghost"
              onClick={onOpenInfo}
              aria-haspopup="dialog"
              aria-expanded={infoOpen}
              aria-label={`Details for ${item.title}`}
              className={cn(flatButton, "h-auto shrink-0 rounded-md aria-expanded:bg-transparent aria-expanded:text-inherit active:opacity-80")}
            >
              <Poster path={item.poster} title={item.title} w={80} h={120} />
            </Button>
            <div className="min-w-0 flex-1 pt-1">
              <h1 className="min-w-0 text-xl font-semibold leading-tight">
                <Button
                  variant="ghost"
                  onClick={onOpenInfo}
                  aria-haspopup="dialog"
                  aria-expanded={infoOpen}
                  className={cn(
                    flatButton,
                    "inline-block h-auto max-w-full whitespace-normal break-words rounded-none text-left text-xl font-semibold leading-tight aria-expanded:bg-transparent aria-expanded:text-inherit active:opacity-80",
                  )}
                >
                  {item.title}
                </Button>
              </h1>
              <div className="mt-1.5 flex flex-wrap items-center gap-x-2 text-xs text-dim">
                <TypeTag anime={item.anime} type={item.type} />
                {meta.map((m) => (
                  <Badge
                    key={m}
                    variant="ghost"
                    className="inline h-auto w-auto overflow-visible rounded-none border-0 bg-transparent p-0 text-xs font-normal text-dim transition-none hover:bg-transparent hover:text-dim"
                  >
                    · {m}
                  </Badge>
                ))}
              </div>
              <p className="mt-1 text-[11px] text-faint">Tap for details · drag up to expand</p>
              <div className="mt-4">
                <div className="mb-1.5 flex justify-between gap-2 text-xs text-dim">
                  <span className="truncate tabular-nums">
                    {item.type === "movie"
                      ? item.watched.m
                        ? "Watched"
                        : "Not watched"
                      : `${st.watched} / ${st.aired || st.total} watched${st.backlog > 0 ? ` · ${st.backlog} left` : ""}`}
                  </span>
                  <span className="shrink-0 tabular-nums">{Math.round(st.progress * 100)}%</span>
                </div>
                <Progress value={st.progress} label="Watch progress" />
              </div>
            </div>
          </div>
  
          <div role="radiogroup" aria-label="Status" className="mt-5 grid grid-cols-4 gap-1 px-4">
            {STATUS_OPTIONS.map((s) => {
              const active = !item.preview && item.status === s.id;
              const armed = active && confirmUntrack;
              return (
                <button
                  key={s.id}
                  role="radio"
                  aria-checked={active}
                  onClick={() => {
                    if (active && st.watched > 0 && !confirmUntrack) {
                      armUntrack(true);
                      return;
                    }
                    disarmUntrack();
                    if (active) onUntrack(item);
                    else setStatus(item.id, s.id);
                  }}
                  className={`h-10 rounded-lg text-[13px] ${
                    armed ? "bg-danger/15 text-danger" : active ? "bg-fg font-medium text-black" : "bg-surface text-dim active:bg-raised"
                  }`}
                >
                  {armed ? "Tap again" : s.label}
                </button>
              );
            })}
          </div>
          <AnimatePresence mode="wait" initial={false}>
            {showFolders ? (
              <motion.div
                key="detail-folders-bar"
                initial={{ opacity: 0, height: 0, y: reduce ? 0 : -6 }}
                animate={{ opacity: 1, height: "auto", y: 0 }}
                exit={{ opacity: 0, height: 0, y: reduce ? 0 : -6 }}
                transition={{ duration: reduce ? 0 : 0.16, ease: "easeOut" }}
                className="overflow-hidden"
              >
                <div
                  role="group"
                  aria-label="Folder"
                  className="no-scrollbar flex gap-1.5 overflow-x-auto overscroll-x-contain px-4 pt-2.5"
                >
                  {folders.map((folder) => {
                    const selected = item.folderId === folder.id;
                    return (
                      <button
                        key={folder.id}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => {
                          haptic(8);
                          setItemFolder(item.id, selected ? undefined : folder.id);
                        }}
                        className={cn(
                          "h-9 shrink-0 whitespace-nowrap rounded-full px-3.5 text-[13px] transition-colors active:scale-95",
                          selected
                            ? "bg-accent font-medium text-black"
                            : "bg-surface text-dim active:bg-raised",
                        )}
                      >
                        {folder.name}
                      </button>
                    );
                  })}
                </div>
              </motion.div>
            ) : null}
          </AnimatePresence>
          {confirmUntrack && st.watched > 0 ? (
            <p role="status" className="px-4 pt-2 text-center text-xs text-danger">
              Removing this title deletes your watch history
              {item.type === "movie" ? "" : ` · ${st.watched} episode${st.watched === 1 ? "" : "s"} watched`}. Tap the active status again to confirm.
            </p>
          ) : null}
  
          <div className="px-4 pt-3">
            {item.type === "movie" ? (
              <Button
                variant="ghost"
                onClick={() => toggleEpisode(item.id, "m")}
                className={cn(
                  flatButton,
                  "h-12 w-full rounded-xl text-[15px] font-semibold active:opacity-80",
                  item.watched.m
                    ? "bg-surface text-accent hover:bg-surface hover:text-accent"
                    : "bg-accent text-black hover:bg-accent hover:text-black",
                )}
              >
                {item.watched.m ? "Watched · tap to undo" : "Mark as watched"}
              </Button>
            ) : (
              <Button
                variant="ghost"
                onClick={() => quickWatch(item, data)}
                disabled={!st.next}
                className={cn(
                  flatButton,
                  "h-12 w-full rounded-xl bg-accent text-[15px] font-semibold text-black hover:bg-accent hover:text-black active:opacity-80 disabled:bg-surface disabled:font-normal disabled:text-dim disabled:opacity-100",
                )}
              >
                {!data
                  ? "Loading episodes…"
                  : st.next
                    ? `Watch ${formatEp(st.next)}`
                    : st.upcoming?.air
                      ? `Next: ${formatEp(st.upcoming)} · ${relDay(st.upcoming.air)}`
                      : "All caught up"}
              </Button>
            )}
          </div>
  
          {item.type === "tv" ? (
            <>
              {seasonStats.length ? (
                <div ref={seasonStripRef} className="no-scrollbar mt-5 flex gap-1.5 overflow-x-auto px-4" role="tablist" aria-label="Seasons">
                  {seasonStats.map((s) => (
                    <Button
                      key={s.n}
                      ref={(el) => {
                        if (el) seasonTabRefs.current.set(s.n, el);
                        else seasonTabRefs.current.delete(s.n);
                      }}
                      variant="ghost"
                      role="tab"
                      aria-selected={s.n === current}
                      onClick={() => setSeasonSel(s.n)}
                      className={cn(
                        flatButton,
                        "h-9 shrink-0 whitespace-nowrap rounded-full px-3.5 text-[13px]",
                        s.n === current
                          ? "bg-raised hover:bg-raised"
                          : "active:bg-surface",
                        s.done
                          ? "text-accent hover:text-accent"
                          : s.n === current
                            ? "text-fg hover:text-fg"
                            : "text-dim hover:text-dim",
                      )}
                    >
                      <span>Season {s.n}</span>
                      {s.done ? (
                        <span className="sr-only">, completed</span>
                      ) : s.watched > 0 ? (
                        <span className="ml-1.5 tabular-nums text-[11px] text-dim">{s.watched}/{s.total}</span>
                      ) : null}
                    </Button>
                  ))}
                </div>
              ) : null}
  
              {list.length ? (
                <div className="mt-2">
                  <div className="flex items-center justify-between gap-2 px-4 pb-1.5 pt-2">
                    <SectionHeading className="shrink-0 font-normal tabular-nums">
                      {watchedInSeason} / {list.length}
                    </SectionHeading>
                    <div className="flex flex-wrap items-center justify-end gap-1.5">
                      {!hideWatched && nextInSeason && nextIndex >= 4 ? (
                        <Button
                          variant="ghost"
                          type="button"
                          onClick={jumpToNext}
                          aria-label={`Jump to next episode ${formatEp(nextInSeason)}`}
                          className={cn(
                            flatButton,
                            "h-9 shrink-0 gap-1 whitespace-nowrap rounded-full bg-surface px-3 text-xs text-accent hover:bg-surface hover:text-accent active:bg-raised",
                          )}
                        >
                          <span className="tabular-nums">E{nextInSeason.e}</span>
                          <IconArrowDown className="size-3.5" />
                        </Button>
                      ) : null}
                      {(watchedInSeason > 0 && unwatchedInSeason > 0) || hideWatched ? (
                        <Button
                          variant="ghost"
                          type="button"
                          aria-pressed={hideWatched}
                          onClick={() => {
                            haptic(8);
                            setHideWatched((v) => !v);
                          }}
                          className={cn(
                            flatButton,
                            "h-9 shrink-0 whitespace-nowrap rounded-full px-3 text-xs active:scale-95",
                            hideWatched
                              ? "bg-fg font-medium text-black hover:bg-fg hover:text-black"
                              : "bg-surface text-dim hover:bg-surface hover:text-fg active:bg-raised",
                          )}
                        >
                          Hide watched
                        </Button>
                      ) : null}
                      <Button
                        variant="ghost"
                        type="button"
                        onClick={() => setSeason(item.id, current, !seasonDone)}
                        className={cn(flatButton, "h-9 shrink-0 whitespace-nowrap rounded-full px-3 text-xs text-accent hover:text-accent active:bg-surface")}
                      >
                        {seasonDone ? "Clear season" : "Mark season"}
                      </Button>
                    </div>
                  </div>
                  {visibleList.length ? (
                    <>
                      <ul>
                        {visibleList.map((e) => {
                          const isNext = nextInSeason?.key === e.key;
                          return (
                            <EpRow
                              key={e.key}
                              id={item.id}
                              ep={e}
                              watched={!!item.watched[e.key]}
                              aired={!!e.air && e.air <= today}
                              isNext={isNext}
                              buttonRef={isNext ? nextEpRef : undefined}
                            />
                          );
                        })}
                      </ul>
                      <p className="px-6 pt-4 text-center text-[11px] text-faint">Tap to toggle · swipe → mark up to here · ← clear from here</p>
                    </>
                  ) : (
                    <div className="px-6 py-10 text-center">
                      <p className="text-sm text-dim">All {list.length} episodes in Season {current} are watched.</p>
                      <Button
                        variant="ghost"
                        type="button"
                        onClick={() => setHideWatched(false)}
                        className={cn(flatButton, "mt-3 h-10 rounded-full bg-surface px-4 text-[13px] text-fg hover:bg-surface active:bg-raised")}
                      >
                        Show watched episodes
                      </Button>
                    </div>
                  )}
                </div>
              ) : data ? (
                <p className="px-6 py-10 text-center text-sm text-dim">No episode data yet.</p>
              ) : (
                <p className="px-6 py-10 text-center text-sm text-dim">Episodes load when you&apos;re online.</p>
              )}
            </>
          ) : null}
  
          <div className="px-4 pt-10">
            <Button
              variant="ghost"
              onClick={() => {
                if (!confirm) {
                  armRemove(true);
                  return;
                }
                disarmRemove();
                removeItem(item.id);
                showToast(`${item.title} removed`);
                onClose();
              }}
              className={cn(
                flatButton,
                "h-11 w-full rounded-xl text-sm active:bg-surface",
                confirm
                  ? "bg-danger/15 text-danger hover:bg-danger/15 hover:text-danger"
                  : "text-faint hover:text-faint",
              )}
            >
              {confirm ? "Tap again to remove" : "Remove from library"}
            </Button>
          </div>
        </div>
      </PullDownToOpen>

      <InfoDrawer
        item={item}
        items={items}
        info={info}
        infoResolved={infoResolved}
        open={infoOpen}
        onClose={onCloseInfo}
        onOpenTitle={onOpen}
        season={linkSeason}
        episode={linkEpisode}
      />
    </div>
  );
}
