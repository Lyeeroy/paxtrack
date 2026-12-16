"use client";

import { useCallback, useEffect, useMemo, useRef, useState, memo, type CSSProperties, type Ref } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { quickWatch } from "@/lib/actions";
import { flatEps, formatEp, relDay, seasonStatsFor, statsFor, todayStr, type Ep } from "@/lib/episodes";
import { useFolders } from "@/lib/folders";
import { cachedPosterPalette, loadPosterPalette, type PosterPalette } from "@/lib/poster-color";
import { cachedInfo, loadInfo, type TitleInfo, refreshItem } from "@/lib/refresh";
import { STATUS_OPTIONS } from "@/lib/status";
import { getSnapshot, markUpTo, removeItem, restoreItem, restoreWatched, setItemFolder, setSeason, setStatus, toggleEpisode, unmarkFrom, unwatchKeys } from "@/lib/store";
import { SWIPE_LOCK_X, isEdgeBackStart, shouldCommitEdgeBack, type SwipeLock } from "@/lib/swipe";
import { copyText } from "@/lib/clipboard";
import { haptic, showToast } from "@/lib/toast";
import type { EpData, Item, Status } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import InfoDrawer, { type InfoDrawerPage } from "./InfoDrawer";
import PullDownToOpen from "./PullDownToOpen";
import { useTapAgain } from "./useTapAgain";
import { IconArrowDown, IconBack, IconCheck, IconInfo, IconPlay, IconTrash, Poster, Progress, SectionHeading, SwipeRow, TypeTag } from "./ui";

type EdgeDrag = {
  mode: "touch" | "pointer";
  id: number;
  x: number;
  y: number;
  lastY: number;
  lock: SwipeLock;
  dx: number;
  maxMove: number;
  startTime: number;
  target: EventTarget | null;
  prevented: boolean;
};

// shadcn's Button base adds a border, padding, a font and a press translate.
// Neutralise those so Detail keeps its existing flat, token-styled buttons;
// call sites re-add the exact size, radius and press feedback they had before.
const flatButton =
  "border-0 bg-transparent p-0 text-inherit transition-none hover:bg-transparent hover:text-inherit active:not-aria-[haspopup]:translate-y-0";

const EpRow = memo(function EpRow({
  ep,
  watched,
  aired,
  isNext = false,
  buttonRef,
  onToggle,
  onMarkUpTo,
  onUnmarkFrom,
}: {
  ep: Ep;
  watched: boolean;
  aired: boolean;
  isNext?: boolean;
  buttonRef?: Ref<HTMLButtonElement>;
  onToggle: (ep: Ep) => void;
  onMarkUpTo: (ep: Ep) => void;
  onUnmarkFrom: (ep: Ep) => void;
}) {
  return (
    <li className="cv">
      <SwipeRow
        onSwipeRight={() => onMarkUpTo(ep)}
        onSwipeLeft={() => onUnmarkFrom(ep)}
        rightLabel="Mark up to here"
        leftLabel="Clear from here"
      >
        <button
          ref={buttonRef}
          onClick={() => onToggle(ep)}
          aria-pressed={watched}
          aria-label={`${formatEp(ep)} ${ep.name}${ep.air ? ", " + ep.air : ""}${watched ? ", watched" : ""}${isNext ? ", up next" : ""}`}
          className={`flex min-h-[52px] w-full items-center gap-3 px-4 py-2 text-left active:bg-white/[0.04] ${aired ? "" : "opacity-50"}`}
        >
          <span className={cn("w-8 shrink-0 text-center text-xs tabular-nums", isNext ? "font-bold text-accent" : "text-dim")}>{ep.e}</span>
          <span className="min-w-0 flex-1">
            <span className={`block truncate text-[14px] ${watched ? "text-dim" : "font-medium text-white"}`}>{ep.name}</span>
            <span className="block truncate text-[11px] text-dim">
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
            className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border ${
              watched ? "border-accent bg-accent text-black" : "border-white/25 text-transparent"
            }`}
          >
            <IconCheck className="h-4 w-4" />
          </span>
        </button>
      </SwipeRow>
    </li>
  );
});

const EPISODE_SKELETON_WIDTHS = ["w-44", "w-56", "w-40", "w-52", "w-48", "w-36"] as const;

function DetailEpisodesSkeleton() {
  return (
    <div aria-hidden="true">
      <div className="no-scrollbar mt-5 flex gap-1.5 overflow-hidden px-4">
        <Skeleton className="h-9 w-24 shrink-0 rounded-full bg-chip" />
        <Skeleton className="h-9 w-24 shrink-0 rounded-full bg-chip" />
        <Skeleton className="h-9 w-24 shrink-0 rounded-full bg-chip" />
      </div>
      <div className="mt-2">
        <div className="flex items-center justify-between gap-2 px-4 pb-2 pt-3">
          <Skeleton className="h-3.5 w-12 rounded bg-surface" />
          <Skeleton className="h-3.5 w-20 rounded bg-surface" />
        </div>
        <ul>
          {EPISODE_SKELETON_WIDTHS.map((widthClass, i) => (
            <li key={i} className="flex min-h-[52px] items-center gap-3 px-4 py-2">
              <div className="w-8 shrink-0">
                <Skeleton className="mx-auto h-3 w-4 rounded bg-surface" />
              </div>
              <div className="min-w-0 flex-1 space-y-1.5">
                <Skeleton className={cn("h-3.5 max-w-[75%] rounded bg-surface", widthClass)} />
                <Skeleton className="h-2.5 w-20 rounded bg-surface" />
              </div>
              <Skeleton className="h-6 w-6 shrink-0 rounded-full bg-surface" />
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

export default function Detail({
  item,
  data,
  items,
  infoOpen,
  initialInfoPage = "info",
  onInfoPageChange,
  onOpenInfo,
  onCloseInfo,
  onOpen,
  onClose,
  onEdgeBack,
  onUntrack,
}: {
  item: Item;
  data: EpData | undefined;
  items: Item[];
  infoOpen: boolean;
  initialInfoPage?: InfoDrawerPage;
  onInfoPageChange?: (page: InfoDrawerPage) => void;
  onOpenInfo: (page?: InfoDrawerPage) => void;
  onCloseInfo: () => void;
  onOpen: (id: string, preview?: Item) => void;
  onClose: () => void;
  onEdgeBack?: () => void;
  onUntrack: (item: Item) => void;
}) {
  const [season, setSeasonSel] = useState<number | null>(null);
  const [hideWatched, setHideWatched] = useState(false);
  const [pastHero, setPastHero] = useState(false);
  const { armed: confirm, arm: armRemove, disarm: disarmRemove } = useTapAgain<boolean>();
  const { armed: confirmUntrack, arm: armUntrack, disarm: disarmUntrack } = useTapAgain<boolean>();
  const [info, setInfo] = useState<TitleInfo | null>(() => cachedInfo(item.id));
  const [infoResolved, setInfoResolved] = useState(() => !!info);
  const [episodesResolved, setEpisodesResolved] = useState(
    () => !(item.type === "tv" && !data) || (typeof navigator !== "undefined" && !navigator.onLine),
  );
  const [loadedPalette, setLoadedPalette] = useState<{ path: string; palette: PosterPalette | null } | null>(null);
  const palette = item.poster
    ? (cachedPosterPalette(item.poster) ?? (loadedPalette?.path === item.poster ? loadedPalette.palette : null))
    : null;
  const [infoInitialPage, setInfoInitialPage] = useState<InfoDrawerPage>(initialInfoPage);
  const edge = useRef<EdgeDrag | null>(null);
  const edgeSpringTimer = useRef<number | undefined>(undefined);
  const closingOut = useRef(false);
  const closingCleanup = useRef<(() => void) | null>(null);
  const suppressBackClick = useRef(false);
  const suppressClickTimer = useRef<number | undefined>(undefined);
  const suppressNativeClickUntil = useRef(0);
  const allowingSyntheticClick = useRef(false);
  const cleanupPointer = useRef<(() => void) | null>(null);
  const onEdgeBackRef = useRef(onEdgeBack ?? onClose);
  const onCloseInfoRef = useRef(onCloseInfo);
  const infoOpenRef = useRef(infoOpen);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const headerRef = useRef<HTMLDivElement | null>(null);
  const seasonStripRef = useRef<HTMLDivElement | null>(null);
  const seasonTabRefs = useRef(new Map<number, HTMLButtonElement | null>());
  const didCenterSeasonRef = useRef(false);
  const nextEpRef = useRef<HTMLButtonElement | null>(null);
  const today = todayStr();
  const reduce = useReducedMotion() ?? false;
  const folders = useFolders();
  const inLibrary = !item.preview && !item.deleted;
  const showFolders = folders.length > 0 && inLibrary;

  useEffect(() => {
    onEdgeBackRef.current = onEdgeBack ?? onClose;
    onCloseInfoRef.current = onCloseInfo;
    infoOpenRef.current = infoOpen;
  });

  const clearEdgeSpring = useCallback(() => {
    if (edgeSpringTimer.current !== undefined) {
      window.clearTimeout(edgeSpringTimer.current);
      edgeSpringTimer.current = undefined;
    }
  }, []);

  const getDrawerElements = useCallback(
    () => ({
      popup: document.querySelector<HTMLElement>('[data-slot="drawer-popup"]'),
      overlay: document.querySelector<HTMLElement>('[data-slot="drawer-overlay"]'),
    }),
    [],
  );

  const resetEdgeTransform = useCallback(
    (immediate: boolean) => {
      clearEdgeSpring();
      const el = scrollRef.current;
      const { popup, overlay } = getDrawerElements();
      const reduced = immediate || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const hasAnyTransform =
        !!el?.style.transform ||
        !!el?.style.opacity ||
        !!popup?.style.translate ||
        !!popup?.style.opacity ||
        !!overlay?.style.opacity;
      if (reduced || !hasAnyTransform) {
        if (el) {
          el.style.transition = "";
          el.style.transform = "";
          el.style.opacity = "";
          el.style.willChange = "";
        }
        if (popup) {
          popup.style.transition = "";
          popup.style.translate = "";
          popup.style.opacity = "";
        }
        if (overlay) {
          overlay.style.transition = "";
          overlay.style.opacity = "";
        }
        return;
      }
      if (el && (el.style.transform || el.style.opacity)) {
        el.style.transition = "transform 160ms ease-out, opacity 160ms ease-out";
        el.style.transform = "translate3d(0, 0, 0)";
        el.style.opacity = "1";
      }
      if (popup && (popup.style.translate || popup.style.opacity)) {
        popup.style.transition = "translate 160ms ease-out, opacity 160ms ease-out";
        popup.style.translate = "0px 0";
        popup.style.opacity = "1";
      }
      if (overlay && overlay.style.opacity) {
        overlay.style.transition = "opacity 160ms ease-out";
        overlay.style.opacity = "";
      }
      edgeSpringTimer.current = window.setTimeout(() => {
        edgeSpringTimer.current = undefined;
        if (el) {
          el.style.transition = "";
          el.style.transform = "";
          el.style.opacity = "";
          el.style.willChange = "";
        }
        if (popup) {
          popup.style.transition = "";
          popup.style.translate = "";
          popup.style.opacity = "";
        }
        if (overlay) {
          overlay.style.transition = "";
          overlay.style.opacity = "";
        }
      }, 180);
    },
    [clearEdgeSpring, getDrawerElements],
  );

  const armSuppressBackClick = useCallback(() => {
    suppressBackClick.current = true;
    window.clearTimeout(suppressClickTimer.current);
    suppressClickTimer.current = window.setTimeout(() => {
      suppressBackClick.current = false;
    }, 200);
  }, []);

  const commitEdgeClose = useCallback(
    (currentDx: number) => {
      if (closingOut.current) return;
      const el = scrollRef.current;
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (!el || reduced) {
        onEdgeBackRef.current();
        return;
      }

      closingOut.current = true;
      clearEdgeSpring();
      const { popup, overlay } = getDrawerElements();
      const startX = Math.max(0, currentDx);
      const width = el.clientWidth || window.innerWidth || 360;
      const startOpacity = String(Math.max(0, 1 - startX / width));
      if (!el.style.transform) {
        el.style.transform = `translate3d(${startX}px, 0, 0)`;
      }
      if (!el.style.opacity) {
        el.style.opacity = startOpacity;
      }
      el.style.willChange = "transform, opacity";
      el.style.pointerEvents = "none";
      if (infoOpenRef.current && popup) {
        if (!popup.style.translate) popup.style.translate = `${startX}px 0`;
        if (!popup.style.opacity) popup.style.opacity = startOpacity;
        popup.style.pointerEvents = "none";
      }
      if (infoOpenRef.current && overlay) {
        overlay.style.pointerEvents = "none";
      }
      void el.offsetWidth;

      let timer = 0;
      const onEnd = (ev: TransitionEvent) => {
        if (ev.target === el && ev.propertyName === "transform") finish();
      };
      const cleanup = () => {
        el.removeEventListener("transitionend", onEnd);
        window.clearTimeout(timer);
        closingCleanup.current = null;
      };
      const finish = () => {
        if (!closingCleanup.current) return;
        cleanup();
        onEdgeBackRef.current();
      };

      closingCleanup.current = cleanup;
      el.addEventListener("transitionend", onEnd);
      el.style.transition = "transform 160ms cubic-bezier(0.22, 1, 0.36, 1), opacity 160ms ease-out";
      el.style.transform = "translate3d(100%, 0, 0)";
      el.style.opacity = "0";
      if (infoOpenRef.current && popup) {
        popup.style.transition = "translate 160ms cubic-bezier(0.22, 1, 0.36, 1), opacity 160ms ease-out";
        popup.style.translate = "100% 0";
        popup.style.opacity = "0";
      }
      if (infoOpenRef.current && overlay) {
        overlay.style.transition = "opacity 160ms ease-out";
        overlay.style.opacity = "0";
      }
      timer = window.setTimeout(finish, 180);
    },
    [clearEdgeSpring, getDrawerElements],
  );

  // Register capture-phase non-passive touchstart & touchmove on document while
  // Detail is mounted so iOS Safari's swipe-back is blocked even when InfoDrawer
  // is portaled above Detail, and the back gesture dismisses both cleanly.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;

    const findTouch = (list: TouchList, id: number) => {
      for (let i = 0; i < list.length; i++) {
        if (list[i].identifier === id) return list[i];
      }
      return null;
    };

    const isBlockedByLightbox = (target: EventTarget | null) =>
      (target instanceof Element && !!target.closest("[data-gallery-lightbox]")) ||
      !!document.querySelector("[data-gallery-lightbox]");

    const applyHorizontalDrag = (shown: number) => {
      const width = el.clientWidth || window.innerWidth || 360;
      const opacity = String(Math.max(0, 1 - shown / width));
      el.style.transform = `translate3d(${shown}px, 0, 0)`;
      el.style.opacity = opacity;
      if (infoOpenRef.current) {
        const { popup, overlay } = getDrawerElements();
        if (popup) {
          popup.style.transition = "none";
          popup.style.translate = `${shown}px 0`;
          popup.style.opacity = opacity;
        }
        if (overlay) {
          overlay.style.transition = "none";
          overlay.style.opacity = String(Math.max(0, 1 - shown / 280));
        }
      }
    };

    const onTouchStart = (e: TouchEvent) => {
      if (closingOut.current || e.touches.length !== 1 || isBlockedByLightbox(e.target)) {
        if (!closingOut.current && edge.current?.mode === "touch") {
          edge.current = null;
          resetEdgeTransform(false);
        }
        return;
      }
      const t = e.touches[0];
      if (!isEdgeBackStart(t.clientX)) return;

      if (e.cancelable) e.preventDefault();
      e.stopPropagation();
      clearEdgeSpring();
      suppressBackClick.current = false;
      edge.current = {
        mode: "touch",
        id: t.identifier,
        x: t.clientX,
        y: t.clientY,
        lastY: t.clientY,
        lock: 0,
        dx: 0,
        maxMove: 0,
        startTime: performance.now(),
        target: e.target,
        prevented: e.defaultPrevented,
      };
    };

    const onTouchMove = (e: TouchEvent) => {
      const s = edge.current;
      if (!s || s.mode !== "touch") return;
      if (closingOut.current || e.touches.length !== 1) {
        edge.current = null;
        if (!closingOut.current) resetEdgeTransform(false);
        return;
      }
      const t = findTouch(e.touches, s.id);
      if (!t) return;
      if (e.cancelable) e.preventDefault();
      e.stopPropagation();

      const dx = t.clientX - s.x;
      const dy = t.clientY - s.y;
      s.maxMove = Math.max(s.maxMove, Math.hypot(dx, dy));

      if (s.lock === 0) {
        if (dx > SWIPE_LOCK_X && dx > Math.abs(dy)) {
          s.lock = 1;
          el.style.transition = "none";
          el.style.willChange = "transform, opacity";
        } else if (Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx)) {
          s.lock = 2;
        }
      }

      if (s.lock === 1) {
        const shown = Math.max(0, dx);
        s.dx = shown;
        applyHorizontalDrag(shown);
      } else if (s.lock === 2) {
        const scroller =
          infoOpenRef.current && s.target instanceof Element
            ? s.target.closest<HTMLElement>('[role="tabpanel"]')
            : el;
        if (scroller) scroller.scrollTop += s.lastY - t.clientY;
      }
      s.lastY = t.clientY;
    };

    const onTouchEnd = (e: TouchEvent) => {
      const s = edge.current;
      if (!s || s.mode !== "touch") return;
      const t = findTouch(e.changedTouches, s.id);
      if (!t) return;
      edge.current = null;
      e.stopPropagation();

      const dx = t.clientX - s.x;
      const dy = t.clientY - s.y;
      const maxMove = Math.max(s.maxMove, Math.hypot(dx, dy));

      if (shouldCommitEdgeBack(dx, dy, performance.now() - s.startTime, s.lock)) {
        armSuppressBackClick();
        commitEdgeClose(dx);
        return;
      }

      resetEdgeTransform(false);

      if (s.prevented && s.lock === 0 && maxMove < 10 && s.target instanceof Element) {
        const target = s.target.closest<HTMLElement>("button, a, [role='button'], [role='radio'], [role='tab']");
        if (target && !target.hasAttribute("disabled")) {
          allowingSyntheticClick.current = true;
          suppressNativeClickUntil.current = Date.now() + 400;
          try {
            target.click();
          } finally {
            allowingSyntheticClick.current = false;
          }
        } else if (infoOpenRef.current && s.target.closest('[data-slot="drawer-overlay"]')) {
          suppressNativeClickUntil.current = Date.now() + 400;
          onCloseInfoRef.current();
        }
      }
    };

    const onTouchCancel = (e: TouchEvent) => {
      const s = edge.current;
      if (!s || s.mode !== "touch") return;
      if (!findTouch(e.changedTouches, s.id)) return;
      edge.current = null;
      if (!closingOut.current) resetEdgeTransform(false);
    };

    const onPointerDown = (e: PointerEvent) => {
      if (e.pointerType === "touch" || closingOut.current || isBlockedByLightbox(e.target)) return;
      if (e.pointerType === "mouse" && e.button !== 0) return;
      suppressBackClick.current = false;
      if (!isEdgeBackStart(e.clientX)) return;

      cleanupPointer.current?.();
      clearEdgeSpring();
      edge.current = {
        mode: "pointer",
        id: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        lastY: e.clientY,
        lock: 0,
        dx: 0,
        maxMove: 0,
        startTime: performance.now(),
        target: e.target,
        prevented: false,
      };
      e.stopPropagation();

      const onMove = (ev: PointerEvent) => {
        const s = edge.current;
        if (!s || s.mode !== "pointer" || s.id !== ev.pointerId) return;
        const dx = ev.clientX - s.x;
        const dy = ev.clientY - s.y;
        s.maxMove = Math.max(s.maxMove, Math.hypot(dx, dy));
        if (s.lock === 0) {
          if (dx > SWIPE_LOCK_X && dx > Math.abs(dy)) {
            s.lock = 1;
            el.style.transition = "none";
            el.style.willChange = "transform, opacity";
          } else if (Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx)) {
            s.lock = 2;
          }
        }
        if (s.lock === 1) {
          const shown = Math.max(0, dx);
          s.dx = shown;
          applyHorizontalDrag(shown);
        }
      };

      const onUp = (ev: PointerEvent) => {
        const s = edge.current;
        if (!s || s.mode !== "pointer" || s.id !== ev.pointerId) return;
        cleanupPointer.current?.();
        edge.current = null;
        const dx = ev.clientX - s.x;
        const dy = ev.clientY - s.y;
        if (shouldCommitEdgeBack(dx, dy, performance.now() - s.startTime, s.lock)) {
          armSuppressBackClick();
          commitEdgeClose(dx);
          return;
        }
        resetEdgeTransform(false);
      };

      const onCancel = (ev: PointerEvent) => {
        const s = edge.current;
        if (!s || s.mode !== "pointer" || s.id !== ev.pointerId) return;
        cleanupPointer.current?.();
        edge.current = null;
        if (!closingOut.current) resetEdgeTransform(false);
      };

      window.addEventListener("pointermove", onMove, { passive: true });
      window.addEventListener("pointerup", onUp);
      window.addEventListener("pointercancel", onCancel);
      cleanupPointer.current = () => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("pointercancel", onCancel);
        cleanupPointer.current = null;
      };
    };

    const onClickCapture = (e: MouseEvent) => {
      if (suppressBackClick.current) {
        suppressBackClick.current = false;
        window.clearTimeout(suppressClickTimer.current);
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      if (!allowingSyntheticClick.current && Date.now() < suppressNativeClickUntil.current) {
        suppressNativeClickUntil.current = 0;
        e.preventDefault();
        e.stopPropagation();
      }
    };

    document.addEventListener("touchstart", onTouchStart, { passive: false, capture: true });
    document.addEventListener("touchmove", onTouchMove, { passive: false, capture: true });
    document.addEventListener("touchend", onTouchEnd, { passive: true, capture: true });
    document.addEventListener("touchcancel", onTouchCancel, { passive: true, capture: true });
    document.addEventListener("pointerdown", onPointerDown, { capture: true });
    document.addEventListener("click", onClickCapture, { capture: true });
    return () => {
      document.removeEventListener("touchstart", onTouchStart, { capture: true });
      document.removeEventListener("touchmove", onTouchMove, { capture: true });
      document.removeEventListener("touchend", onTouchEnd, { capture: true });
      document.removeEventListener("touchcancel", onTouchCancel, { capture: true });
      document.removeEventListener("pointerdown", onPointerDown, { capture: true });
      document.removeEventListener("click", onClickCapture, { capture: true });
      cleanupPointer.current?.();
      closingCleanup.current?.();
      clearEdgeSpring();
      window.clearTimeout(suppressClickTimer.current);
    };
  }, [armSuppressBackClick, clearEdgeSpring, commitEdgeClose, getDrawerElements, resetEdgeTransform]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const isAppleStandalone = (window.navigator as { standalone?: boolean }).standalone === true;
    const isStandalone =
      isAppleStandalone ||
      window.matchMedia("(display-mode: standalone)").matches ||
      window.matchMedia("(display-mode: fullscreen)").matches;
    const isIOSWebKit = typeof CSS !== "undefined" && CSS.supports?.("-webkit-touch-callout", "none");
    if (isStandalone || !isIOSWebKit) return;

    const sync = () => {
      el.style.touchAction = el.scrollHeight > el.clientHeight + 1 ? "" : "pan-x";
    };
    sync();
    const ro = new ResizeObserver(sync);
    ro.observe(el);
    if (el.firstElementChild) ro.observe(el.firstElementChild);
    return () => {
      ro.disconnect();
      el.style.touchAction = "";
    };
  }, []);

  useEffect(() => {
    let alive = true;
    const missingDates = item.releaseDate === undefined || (item.type === "tv" && item.lastAirDate === undefined);
    const stale = !item.refreshedAt || Date.now() - item.refreshedAt > 3600_000 || missingDates || !item.tvStatus;
    if ((item.type === "tv" && !data) || stale) {
      void refreshItem(item)
        .then(() => {
          if (!alive) return;
          const c = cachedInfo(item.id);
          if (c) {
            setInfo(c);
            setInfoResolved(true);
          }
        })
        .finally(() => {
          if (alive) setEpisodesResolved(true);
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

  useEffect(() => {
    const scroller = scrollRef.current;
    const header = headerRef.current;
    if (!scroller || !header) return;
    let past = false;
    const syncHeaderBg = () => {
      const alpha = Math.min(0.92, Math.max(0, (scroller.scrollTop - 16) / 80) * 0.92);
      header.style.backgroundColor = alpha > 0.01 ? `rgba(18, 18, 18, ${alpha.toFixed(3)})` : "transparent";
      // Past the hero (poster + CTA zone), the sticky header gains its
      // compact Watch Next pill — see the header render below. The threshold
      // adapts to short pages whose max scrollTop never reaches 340px.
      const maxScroll = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
      const threshold = Math.min(340, Math.max(160, maxScroll * 0.35));
      const next = scroller.scrollTop > threshold;
      if (next !== past) {
        past = next;
        setPastHero(next);
      }
    };
    syncHeaderBg();
    scroller.addEventListener("scroll", syncHeaderBg, { passive: true });
    return () => scroller.removeEventListener("scroll", syncHeaderBg);
  }, []);

  useEffect(() => {
    const path = item.poster;
    if (!path || cachedPosterPalette(path) !== undefined) return;
    let alive = true;
    void loadPosterPalette(path).then((next) => {
      if (alive) setLoadedPalette({ path, palette: next });
    });
    return () => {
      alive = false;
    };
  }, [item.poster]);

  const openInfoPage = useCallback(
    (page: InfoDrawerPage = "info") => {
      setInfoInitialPage(page);
      onOpenInfo(page);
    },
    [onOpenInfo],
  );

  const openInfoFromPull = useCallback(async () => {
    openInfoPage("info");
  }, [openInfoPage]);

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
    const behavior: ScrollBehavior = !didCenterSeasonRef.current || reduce ? "instant" : "smooth";
    didCenterSeasonRef.current = true;
    strip.scrollTo({ left: Math.max(0, target), behavior });
  }, [current, reduce, seasonStats.length]);

  const jumpToNext = () => {
    const el = nextEpRef.current;
    if (!el) return;
    haptic(8);
    el.scrollIntoView({ behavior: reduce ? "instant" : "smooth", block: "center" });
    el.focus({ preventScroll: true });
  };

  // Watched toggles toast with Undo: Undo replays the inverse toggle and
  // restores the pre-toggle status (auto-status may have flipped it).
  const prevStatusOf = (): Status | undefined => (item.preview ? undefined : item.status);
  const undoToggle = (key: string, prevStatus: Status | undefined) => () => {
    toggleEpisode(item.id, key);
    if (prevStatus && item.status !== prevStatus) setStatus(item.id, prevStatus);
  };
  const handleToggleEp = (ep: Ep) => {
    haptic(8);
    const was = !!item.watched[ep.key];
    const prevStatus = prevStatusOf();
    toggleEpisode(item.id, ep.key);
    showToast(was ? `Removed ${formatEp(ep)}` : `${formatEp(ep)} watched`, undoToggle(ep.key, prevStatus));
  };
  const handleToggleMovie = () => {
    haptic(8);
    const was = !!item.watched.m;
    const prevStatus = prevStatusOf();
    toggleEpisode(item.id, "m");
    showToast(was ? `${item.title} · Unwatched` : `${item.title} · Watched`, undoToggle("m", prevStatus));
  };
  const handleMarkUpTo = (ep: Ep) => {
    const prev = { ...item.watched };
    const prevStatus = prevStatusOf();
    markUpTo(item.id, ep.key);
    const after = getSnapshot().items.find((i) => i.id === item.id)?.watched ?? {};
    const added = Object.keys(after).filter((k) => !(k in prev));
    showToast(`Marked up to ${formatEp(ep)}`, () => {
      unwatchKeys(item.id, added);
      if (prevStatus) setStatus(item.id, prevStatus);
    });
  };
  const handleUnmarkFrom = (ep: Ep) => {
    const prev = { ...item.watched };
    const prevStatus = prevStatusOf();
    unmarkFrom(item.id, ep.key);
    showToast(`Cleared from ${formatEp(ep)}`, () => restoreWatched(item.id, prev, prevStatus));
  };
  const handleSetSeason = () => {
    const prev = { ...item.watched };
    const prevStatus = prevStatusOf();
    const turningOn = !seasonDone;
    setSeason(item.id, current, turningOn);
    if (turningOn) {
      const after = getSnapshot().items.find((i) => i.id === item.id)?.watched ?? {};
      const added = Object.keys(after).filter((k) => !(k in prev));
      showToast(`Season ${current} watched`, () => {
        unwatchKeys(item.id, added);
        if (prevStatus) setStatus(item.id, prevStatus);
      });
    } else {
      showToast(`Season ${current} cleared`, () => restoreWatched(item.id, prev, prevStatus));
    }
  };

  // {season}/{episode} in the Links page track the library's up-next position.
  // When there is no next episode, stay in the displayed season at the first
  // unwatched entry (or the last one if the season is already complete).
  const linkSeason = st.next?.s ?? current;
  const lastWatchedE = list.filter((e) => item.watched[e.key]).map((e) => e.e).pop() ?? 0;
  const lastE = list.length ? list[list.length - 1].e : 0;
  const linkEpisode = st.next?.e ?? list.find((e) => !item.watched[e.key])?.e ?? Math.min(lastWatchedE + 1 || 1, lastE || 1);

  const loadingEpisodes = item.type === "tv" && !data && !episodesResolved;
  const releaseDate = info?.releaseDate ?? item.releaseDate ?? null;
  const tvStatus = info?.status ?? item.tvStatus ?? null;
  const meta = [
    item.type === "movie" ? (releaseDate ? releaseDate.slice(0, 4) : "") : st.total ? `${st.total} episodes` : "",
    tvStatus ?? "",
  ].filter(Boolean);

  const gradientStyle = useMemo<CSSProperties | undefined>(() => {
    if (!palette) return undefined;
    // Mute the extracted poster colour toward charcoal so the ambient wash
    // reads soft/moody (Spotify-style) instead of a saturated flat block.
    const muted = palette.primary.map((c) => Math.round(c * 0.62 + 18 * 0.38)) as [number, number, number];
    const [r, g, b] = muted;
    return {
      top: "-160px",
      height: "calc(env(safe-area-inset-top) + 540px)",
      backgroundImage: `linear-gradient(to bottom, rgb(${r}, ${g}, ${b}) 0px, rgb(${r}, ${g}, ${b}) 160px, rgba(${r}, ${g}, ${b}, 0.94) calc(160px + (100% - 160px) * 0.18), rgba(${r}, ${g}, ${b}, 0.62) calc(160px + (100% - 160px) * 0.45), rgba(${r}, ${g}, ${b}, 0.24) calc(160px + (100% - 160px) * 0.72), rgba(18, 18, 18, 0) 100%)`,
    };
  }, [palette]);

  return (
    <div
      ref={scrollRef}
      data-edge-back
      className={`no-scrollbar anim-slide absolute inset-0 z-40 overflow-x-hidden overscroll-x-none bg-bg ${infoOpen ? "overflow-y-hidden" : "overflow-y-auto overscroll-y-contain"}`}
      role="dialog"
      aria-label={item.title}
      aria-hidden={infoOpen || undefined}
    >
      <div
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute inset-x-0 top-[-160px] z-0 h-[calc(env(safe-area-inset-top)+540px)] bg-gradient-to-b from-emerald-950/60 via-emerald-950/25 to-transparent transition-opacity duration-300 ease-out motion-reduce:transition-none",
          palette ? "opacity-0" : "opacity-100",
        )}
      />
      <div
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute inset-x-0 z-0 transition-opacity duration-300 ease-out motion-reduce:transition-none",
          palette ? "opacity-100" : "opacity-0",
        )}
        style={gradientStyle}
      />
      <PullDownToOpen
        className="relative z-[1] min-h-full"
        canLoad={!infoOpen}
        onLoad={openInfoFromPull}
        resetKey={infoOpen ? "open" : "closed"}
        scrollRef={scrollRef}
        actionLabel="open details"
        busyLabel="Opening details"
      >
        <div className="relative z-[1] mx-auto w-full min-w-0 max-w-xl pb-[calc(var(--app-bottom-inset,env(safe-area-inset-bottom))+32px)]">
          <div
            ref={headerRef}
            className="sticky top-0 z-10 flex items-center px-2 pt-[calc(env(safe-area-inset-top)+19px)] backdrop-blur-md"
          >
            <Button
              variant="ghost"
              onClick={onClose}
              aria-label="Back"
              className={cn(flatButton, "flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-fg has-data-[icon=inline-start]:pl-0 hover:text-fg active:bg-surface")}
            >
              <IconBack className="size-6" data-icon="inline-start" />
            </Button>
            <p className={cn("min-w-0 flex-1 truncate pr-2 text-sm", palette ? "text-fg/80" : "text-dim")}>{item.title}</p>
            <Button
              variant="ghost"
              type="button"
              onClick={() => (item.type === "movie" ? handleToggleMovie() : quickWatch(item, data))}
              disabled={item.type === "movie" ? !!item.watched.m : !st.next}
              tabIndex={pastHero ? 0 : -1}
              aria-hidden={!pastHero}
              aria-label={item.type === "movie" ? `Mark ${item.title} watched` : `Watch next episode of ${item.title}`}
              className={cn(
                flatButton,
                "mr-1 flex h-9 shrink-0 items-center gap-1.5 overflow-hidden rounded-full bg-accent px-3.5 text-xs font-semibold text-black transition-[max-width,opacity] duration-200 hover:bg-accent-hover hover:text-black active:scale-[0.97] disabled:bg-chip disabled:text-dim disabled:opacity-100",
                pastHero ? "max-w-[150px] opacity-100" : "pointer-events-none max-w-0 opacity-0",
              )}
            >
              <IconPlay className="size-3.5 shrink-0" />
              <span className="whitespace-nowrap">{item.type === "movie" ? "Watch" : "Watch Next"}</span>
            </Button>
            <div className="flex shrink-0 items-center">
              {inLibrary ? (
                <Button
                  variant="ghost"
                  type="button"
                  onClick={() => {
                    if (!inLibrary) return;
                    disarmRemove();
                    disarmUntrack();
                    onUntrack(item);
                  }}
                  aria-label={`Remove ${item.title} from library`}
                  className={cn(
                    flatButton,
                    "flex h-12 w-12 shrink-0 items-center justify-center rounded-full hover:text-danger active:scale-[0.97] active:bg-surface active:text-danger dark:hover:bg-transparent",
                    palette ? "text-fg/75" : "text-dim",
                  )}
                >
                  <IconTrash className="size-5" />
                </Button>
              ) : null}
              <Button
                variant="ghost"
                type="button"
                onClick={() => openInfoPage("info")}
                aria-haspopup="dialog"
                aria-expanded={infoOpen}
                aria-label={`Info for ${item.title}`}
                className={cn(
                  flatButton,
                  "flex h-12 w-12 shrink-0 items-center justify-center rounded-full active:scale-[0.97] active:bg-surface aria-expanded:bg-transparent dark:hover:bg-transparent",
                  infoOpen
                    ? "text-accent hover:text-accent aria-expanded:text-accent"
                    : palette
                      ? "text-fg/75 hover:text-fg"
                      : "text-dim hover:text-fg",
                )}
              >
                <IconInfo className="size-5" />
              </Button>
            </div>
          </div>
  
          <div className="flex min-w-0 gap-4 px-4 pt-2">
            <Button
              variant="ghost"
              onClick={() => openInfoPage("gallery")}
              aria-haspopup="dialog"
              aria-expanded={infoOpen}
              aria-label={`Gallery for ${item.title}`}
              className={cn(
                flatButton,
                "h-auto shrink-0 self-start rounded-md shadow-[0_14px_34px_rgba(0,0,0,0.55)] aria-expanded:bg-transparent aria-expanded:text-inherit active:opacity-80",
              )}
            >
              <Poster path={item.poster} title={item.title} w={80} h={120} />
            </Button>
            <div className="min-w-0 flex-1 pt-1">
              <h1 className="min-w-0 text-[22px] font-bold leading-tight text-white">
                <Button
                  variant="ghost"
                  onClick={() => void copyText(item.title, "Title copied", "Could not copy title")}
                  aria-label={`Copy title: ${item.title}`}
                  className={cn(
                    flatButton,
                    "inline-block h-auto max-w-full whitespace-normal break-words rounded-none text-left text-[22px] font-bold leading-tight text-white active:opacity-80",
                  )}
                >
                  {item.title}
                </Button>
              </h1>
              <div className={cn("mt-1.5 flex flex-wrap items-center gap-x-2 text-xs", palette ? "text-fg/75" : "text-dim")}>
                <TypeTag anime={item.anime} type={item.type} />
                {meta.length ? (
                  meta.map((m) => (
                    <Badge
                      key={m}
                      variant="ghost"
                      className={cn(
                        "inline h-auto w-auto overflow-visible rounded-none border-0 bg-transparent p-0 text-xs font-normal transition-none hover:bg-transparent",
                        palette ? "text-fg/75 hover:text-fg/75" : "text-dim hover:text-dim",
                      )}
                    >
                      · {m}
                    </Badge>
                  ))
                ) : loadingEpisodes ? (
                  <Skeleton aria-hidden="true" className={cn("h-3.5 w-28 rounded", palette ? "bg-white/15" : "bg-surface")} />
                ) : null}
              </div>
              <p className={cn("mt-1 text-[11px]", palette ? "text-fg/75" : "text-dim")}>Tap title to copy · poster for gallery</p>
              <div className="mt-4">
                <div className={cn("mb-1.5 flex justify-between gap-2 text-xs", palette ? "text-fg/75" : "text-dim")}>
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
  
          <div role="radiogroup" aria-label="Status" className="mt-5 grid grid-cols-4 gap-1.5 px-4">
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
                  className={cn(
                    "h-9 rounded-full border border-transparent text-xs backdrop-blur-md transition-[background-color,border-color,color,transform] duration-150 active:scale-[0.97]",
                    armed
                      ? "border-danger/35 bg-danger/20 font-semibold text-danger active:bg-danger/25"
                      : active
                        ? "bg-white font-semibold text-black shadow-[0_4px_14px_rgba(0,0,0,0.35)] hover:bg-white/90 active:bg-white/90"
                        : "bg-chip/90 font-semibold text-white active:bg-raised",
                  )}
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
                          "h-9 shrink-0 whitespace-nowrap rounded-full px-3.5 text-xs backdrop-blur-sm transition-colors active:scale-[0.97]",
                          selected
                            ? "bg-accent font-semibold text-black hover:bg-accent-hover active:bg-accent-hover"
                            : "bg-chip/90 font-semibold text-white active:bg-raised",
                        )}
                      >
                        {folder.name}
                      </button>
                    );
                  })}
                  <span aria-hidden="true" className="w-2 shrink-0" />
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
                onClick={handleToggleMovie}
                className={cn(
                  flatButton,
                  "h-12 w-full rounded-full text-[15px] font-bold transition-transform active:scale-[0.97]",
                  item.watched.m
                    ? "bg-chip text-accent hover:bg-chip hover:text-accent"
                    : "bg-accent text-black hover:bg-accent-hover hover:text-black",
                )}
              >
                {item.watched.m ? "Watched · tap to undo" : "Mark as watched"}
              </Button>
            ) : loadingEpisodes ? (
              <div aria-busy="true" className="w-full">
                <p role="status" className="sr-only">Loading episodes…</p>
                <Skeleton aria-hidden="true" className="h-12 w-full rounded-full bg-raised" />
              </div>
            ) : (
              <Button
                variant="ghost"
                onClick={() => quickWatch(item, data)}
                disabled={!st.next}
                className={cn(
                  flatButton,
                  "h-12 w-full rounded-full bg-accent text-[15px] font-bold text-black transition-transform hover:bg-accent-hover hover:text-black active:scale-[0.97] disabled:bg-chip disabled:font-semibold disabled:text-dim disabled:opacity-100",
                )}
              >
                {st.next ? <IconPlay className="size-[18px] shrink-0" /> : null}
                {!data
                  ? "No episodes available"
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
                <div ref={seasonStripRef} className="no-scrollbar mt-5 flex gap-1.5 overflow-x-auto overscroll-x-contain px-4" role="tablist" aria-label="Seasons">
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
                        "h-9 shrink-0 whitespace-nowrap rounded-full px-2.5 text-xs transition-colors active:scale-[0.97]",
                        s.n === current
                          ? "bg-accent font-semibold text-black hover:bg-accent-hover hover:text-black"
                          : s.done
                            ? "bg-chip font-semibold text-accent hover:text-accent active:bg-raised"
                            : "bg-chip font-semibold text-white hover:text-white active:bg-raised",
                      )}
                    >
                      <span>Season {s.n}</span>
                      {s.done ? (
                        <span className="sr-only">, completed</span>
                      ) : s.watched > 0 ? (
                        <span className={cn("ml-1.5 tabular-nums text-[11px]", s.n === current ? "text-black/60" : "text-dim")}>{s.watched}/{s.total}</span>
                      ) : null}
                    </Button>
                  ))}
                  <span aria-hidden="true" className="w-2 shrink-0" />
                </div>
              ) : null}
  
              {list.length ? (
                <div className="mt-2">
                  <div className="flex items-center justify-between gap-2 px-4 pb-1.5 pt-2">
                    <SectionHeading className="shrink-0 font-normal tabular-nums">
                      {watchedInSeason} / {list.length}
                    </SectionHeading>
                    <div className="flex flex-wrap items-center justify-end gap-1">
                      {!hideWatched && nextInSeason && nextIndex >= 4 ? (
                        <Button
                          variant="ghost"
                          type="button"
                          onClick={jumpToNext}
                          aria-label={`Jump to next episode ${formatEp(nextInSeason)}`}
                          className={cn(
                            flatButton,
                            "h-9 shrink-0 gap-1 whitespace-nowrap rounded-full px-2.5 text-xs font-semibold text-accent hover:text-accent active:bg-surface",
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
                            "h-9 shrink-0 whitespace-nowrap rounded-full px-2.5 text-xs font-semibold active:bg-surface",
                            hideWatched
                              ? "font-medium text-accent hover:text-accent"
                              : "text-dim hover:text-fg",
                          )}
                        >
                          Hide watched
                        </Button>
                      ) : null}
                      <Button
                        variant="ghost"
                        type="button"
                        onClick={handleSetSeason}
                        className={cn(flatButton, "h-9 shrink-0 whitespace-nowrap rounded-full px-2.5 text-xs font-semibold text-accent hover:text-accent active:bg-surface")}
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
                              ep={e}
                              watched={!!item.watched[e.key]}
                              aired={!!e.air && e.air <= today}
                              isNext={isNext}
                              buttonRef={isNext ? nextEpRef : undefined}
                              onToggle={handleToggleEp}
                              onMarkUpTo={handleMarkUpTo}
                              onUnmarkFrom={handleUnmarkFrom}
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
                        className={cn(flatButton, "mt-3 h-10 rounded-full bg-chip px-4 text-xs font-semibold text-white hover:bg-chip active:bg-raised")}
                      >
                        Show watched episodes
                      </Button>
                    </div>
                  )}
                </div>
              ) : loadingEpisodes ? (
                <DetailEpisodesSkeleton />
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
                showToast(`${item.title} removed`, () => restoreItem(item));
                onClose();
              }}
              className={cn(
                flatButton,
                "h-11 w-full rounded-full text-sm font-medium active:bg-white/[0.04]",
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
        initialPage={infoInitialPage}
        onPageChange={onInfoPageChange}
        onClose={onCloseInfo}
        onOpenTitle={onOpen}
        season={linkSeason}
        episode={linkEpisode}
      />
    </div>
  );
}
