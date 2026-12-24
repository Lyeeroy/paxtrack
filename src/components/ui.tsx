"use client";

import { useCallback, useEffect, useRef, type ReactNode } from "react";
import {
  SWIPE_SUPPRESS_CLICK,
  SWIPE_THRESHOLD,
  clampSwipeOffset,
  clampSwipeReveal,
  isEdgeBackStart,
  nextSwipeLock,
  swipeHintOpacity,
  swipeOutcome,
  swipeRevealOutcome,
  swipeVisualTransform,
  type SwipeLock,
  type SwipeRevealSide,
} from "@/lib/swipe";
import { backdropUrl } from "@/lib/gallery";
import { haptic } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Empty as EmptyRoot, EmptyDescription, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Progress as ProgressRoot, ProgressIndicator, ProgressTrack } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import type { LucideIcon } from "lucide-react";
import {
  LayoutGrid,
  CalendarDays,
  Search as SearchIcon,
  History,
  SlidersHorizontal,
  ListFilter,
  Plus,
  Minus,
  Check,
  ChevronLeft,
  X,
  Download,
  Copy,
  Upload,
  Info,
  Cast,
  MonitorPlay,
  Link2,
  ChevronUp,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  Images,
  ArrowDown,
  CornerDownRight,
  ChevronsUpDown,
  Pencil,
  Star,
  Folder,
  Compass,
  ChartColumn,
  Trash2,
  Play,
  Bookmark,
  Lock,
  LogOut,
} from "lucide-react";

type IconProps = { className?: string };
function appIcon(Icon: LucideIcon, strokeWidth = 1.8) {
  return function AppIcon({ className }: IconProps) {
    return <Icon className={className} strokeWidth={strokeWidth} aria-hidden="true" />;
  };
}

export const IconLibrary = appIcon(LayoutGrid);
export const IconCalendar = appIcon(CalendarDays);
export const IconSearch = appIcon(SearchIcon);
export const IconHistory = appIcon(History);
export const IconSettings = appIcon(SlidersHorizontal);
export const IconFilterList = appIcon(ListFilter);
export const IconPlus = appIcon(Plus);
export const IconMinus = appIcon(Minus, 2.4);
export const IconCheck = appIcon(Check, 2.4);
export const IconBack = appIcon(ChevronLeft);
export const IconNext = appIcon(ChevronRight);
export const IconClose = appIcon(X);
export const IconDownload = appIcon(Download);
export const IconCopy = appIcon(Copy);
export const IconUpload = appIcon(Upload);
export const IconInfo = appIcon(Info);
export const IconCast = appIcon(Cast);
export const IconGallery = appIcon(Images);
export const IconWatch = appIcon(MonitorPlay);
export const IconLink = appIcon(Link2);
export const IconExpandUp = appIcon(ChevronUp);
export const IconExpandDown = appIcon(ChevronDown);
export const IconExternal = appIcon(ExternalLink);
export const IconArrowDown = appIcon(ArrowDown);
export const IconSwap = appIcon(ChevronsUpDown);
export const IconPencil = appIcon(Pencil);
export const IconStar = appIcon(Star);
export const IconFolder = appIcon(Folder);
export const IconCornerDownRight = appIcon(CornerDownRight);
export const IconSimilar = appIcon(Compass);
export const IconStats = appIcon(ChartColumn);
export const IconTrash = appIcon(Trash2);
export const IconPlay = appIcon(Play);
export const IconBookmark = appIcon(Bookmark);
export const IconLock = appIcon(Lock);
export const IconLogout = appIcon(LogOut);

function findChangedTouch(list: TouchList, id: number) {
  for (let i = 0; i < list.length; i++) {
    if (list[i].identifier === id) return list[i];
  }
  return null;
}

export function posterUrl(path: string | null, w: 92 | 154 | 185 = 154) {
  return path ? `https://image.tmdb.org/t/p/w${w}${path}` : null;
}

export function Poster({
  path,
  title,
  w = 44,
  h = 64,
  className,
  frameClassName,
}: {
  path: string | null;
  title: string;
  w?: number;
  h?: number;
  className?: string;
  /** Extra classes for the clipping frame (radius, ring), not the image itself. */
  frameClassName?: string;
}) {
  // A 92 px TMDB image is plenty for the 32–44 px list thumbnails; w154 is for
  // the detail hero. Smaller files mean less decode work while scrolling.
  const src = posterUrl(path, w <= 60 ? 92 : 154);
  return (
    <div className={cn("shrink-0 overflow-hidden rounded-md bg-raised", frameClassName)} style={{ width: w, height: h }}>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt=""
          width={w}
          height={h}
          loading="lazy"
          decoding="async"
          draggable={false}
          className={cn("h-full w-full select-none object-cover [-webkit-user-drag:none]", className)}
        />
      ) : (
        <div className="flex h-full w-full items-center justify-center text-xs text-faint" aria-hidden>
          {title.slice(0, 1)}
        </div>
      )}
    </div>
  );
}

/** Decorative w300 TMDB backdrop + functional legibility scrim for a media row. */
export function RowBackdrop({
  path,
  opacity = "opacity-35",
}: {
  path: string | null | undefined;
  opacity?: "opacity-35" | "opacity-20";
}) {
  const src = backdropUrl(path, 300);
  if (!src) return null;
  return (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt=""
        aria-hidden
        loading="lazy"
        decoding="async"
        draggable={false}
        className={cn("pointer-events-none absolute inset-0 h-full w-full object-cover", opacity)}
      />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-linear-to-r from-surface via-surface/90 to-transparent"
      />
    </>
  );
}

export function Progress({
  value,
  label,
  trackClassName,
}: {
  value: number;
  label?: string;
  /** Overrides the default 3 px `bg-line` track treatment (Watch stats uses `h-1 bg-surface`). */
  trackClassName?: string;
}) {
  return (
    <ProgressRoot
      value={Math.round(value * 100)}
      aria-label={label ?? "Progress"}
      className="block w-full"
    >
      <ProgressTrack
        className={cn(
          "relative h-[3px] w-full overflow-hidden rounded-full bg-line",
          trackClassName,
        )}
      >
        <ProgressIndicator
          className="h-full origin-left rounded-full bg-accent transition-transform duration-300"
          style={{ width: "100%", transform: `scaleX(${value})` }}
        />
      </ProgressTrack>
    </ProgressRoot>
  );
}

export function TypeTag({ anime, type }: { anime: boolean; type: "tv" | "movie" }) {
  return (
    <Badge
      variant="ghost"
      className="h-auto w-auto rounded-none border-0 bg-transparent p-0 text-[10px] font-medium uppercase tracking-wider text-faint hover:bg-transparent hover:text-faint dark:hover:bg-transparent"
    >
      {anime ? "Anime" : type === "tv" ? "TV" : "Movie"}
    </Badge>
  );
}

export function ScreenHeader({ title, right, sub }: { title: string; right?: ReactNode; sub?: string }) {
  return (
    <header className="flex items-start justify-between px-4 pb-2 pt-[calc(env(safe-area-inset-top)+30px)]">
      <div>
        <h1 className="text-[26px] font-semibold leading-none tracking-tight">{title}</h1>
        {sub ? <p className="mt-1.5 text-xs text-dim">{sub}</p> : null}
      </div>
      {right}
    </header>
  );
}

/** Placeholder rows matching MediaRow geometry, shared across Browse and InfiniteScroll. */
export function SkeletonRows({ count, surface = "page" }: { count: number; surface?: "page" | "drawer" }) {
  const card = surface === "drawer" ? "bg-raised" : "bg-surface";
  const bone = surface === "drawer" ? "bg-surface" : "bg-raised";
  return (
    <div aria-hidden="true" className="space-y-2">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className={cn("flex items-center gap-3.5 rounded-2xl border border-line px-3 py-2", card)}>
          <Skeleton className={cn("h-[66px] w-[46px] shrink-0 rounded-lg", bone)} />
          <div className="flex flex-1 flex-col gap-2">
            <Skeleton className={cn("h-3 w-3/4 rounded", bone)} />
            <Skeleton className={cn("h-2.5 w-1/2 rounded", bone)} />
            <Skeleton className={cn("h-2.5 w-2/3 rounded", bone)} />
          </div>
        </div>
      ))}
    </div>
  );
}

/** Tap/keyboard fallback when idle (sm+) or paused after repeated errors (all screens). */
export function LoadMoreControl({
  paused = false,
  onClick,
  className,
}: {
  paused?: boolean;
  onClick: () => void;
  className?: string;
}) {
  return (
    <div className={cn(paused ? "block px-4 py-6 text-center" : "hidden px-4 py-6 text-center sm:block", className)}>
      {paused ? (
        <p className="mb-3 text-xs text-dim">Couldn&apos;t load the next page.</p>
      ) : null}
      <Button
        variant="ghost"
        data-pull-allow-click
        onClick={onClick}
        className="h-10 rounded-full border-0 bg-surface px-4 font-normal text-[13px] text-dim hover:bg-surface hover:text-dim active:bg-raised dark:hover:bg-surface"
      >
        {paused ? "Try again" : "Load more"}
      </Button>
    </div>
  );
}

/** The app's small uppercase section label. */
export function SectionHeading({
  children,
  tone = "faint",
  className,
  as: Tag = "p",
}: {
  children: ReactNode;
  tone?: "faint" | "accent";
  className?: string;
  as?: "p" | "h2" | "h3";
}) {
  return (
    <Tag
      className={cn(
        "text-[11px] font-medium uppercase tracking-wider",
        tone === "accent" ? "text-accent" : "text-faint",
        className,
      )}
    >
      {children}
    </Tag>
  );
}

export function Empty({ title, hint, icon, className }: { title: string; hint?: string; icon?: ReactNode; className?: string }) {
  return (
    <EmptyRoot
      className={cn(
        "w-full flex-none flex-col gap-0 rounded-none border-0 p-0 px-8 py-20 text-center text-wrap",
        icon ? "flex items-center" : "block",
        className,
      )}
    >
      {icon ? <EmptyMedia className="mb-1.5">{icon}</EmptyMedia> : null}
      <EmptyTitle className="font-normal tracking-normal text-[15px] text-dim">{title}</EmptyTitle>
      {hint ? <EmptyDescription className="mt-1.5 text-xs text-faint">{hint}</EmptyDescription> : null}
    </EmptyRoot>
  );
}

/**
 * Horizontal swipe gesture row. Drag is applied straight to the DOM (no React
 * re-renders while dragging) so it stays at 60fps on low-end devices.
 */
export function SwipeRow({
  children,
  onSwipeRight,
  onSwipeLeft,
  rightLabel,
  leftLabel,
  leftTone = "warn",
  reveal = "soft",
  contentClassName = "bg-black",
}: {
  children: ReactNode;
  onSwipeRight?: () => void;
  onSwipeLeft?: () => void;
  rightLabel?: string;
  leftLabel?: string;
  leftTone?: "warn" | "danger";
  reveal?: "soft" | "solid";
  contentClassName?: string;
}) {
  const content = useRef<HTMLDivElement>(null);
  const bgR = useRef<HTMLDivElement>(null);
  const bgL = useRef<HTMLDivElement>(null);
  const callbacks = useRef({ onSwipeRight, onSwipeLeft });
  const dragTimer = useRef(0);
  const cleanupWindow = useRef<(() => void) | null>(null);
  const st = useRef<{
    mode: "idle" | "touch" | "pointer";
    x: number;
    y: number;
    id: number;
    lock: SwipeLock;
    dx: number;
    dragged: boolean;
  }>({ mode: "idle", x: 0, y: 0, id: -1, lock: 0, dx: 0, dragged: false });

  useEffect(() => {
    callbacks.current = { onSwipeRight, onSwipeLeft };
  }, [onSwipeRight, onSwipeLeft]);

  useEffect(() => {
    const el = content.current;
    if (!el) return;

    const reset = () => {
      el.style.transition = "transform 180ms ease-out";
      el.style.transform = "";
      el.style.touchAction = "";
      el.style.willChange = "";
      if (bgR.current) bgR.current.style.opacity = "0";
      if (bgL.current) bgL.current.style.opacity = "0";
    };

    const applyMove = (dx: number, prevLock: SwipeLock) => {
      if (prevLock === 0) {
        el.style.transition = "none";
        el.style.touchAction = "none";
        el.style.willChange = "transform";
      }
      const { onSwipeRight: canR, onSwipeLeft: canL } = callbacks.current;
      const d = clampSwipeOffset(dx, !!canR, !!canL);
      st.current.dx = d;
      if (Math.abs(d) > 0) st.current.dragged = true;
      const shown = swipeVisualTransform(d);
      el.style.transform = `translate3d(${shown}px,0,0)`;
      const o = String(swipeHintOpacity(d));
      if (bgR.current) bgR.current.style.opacity = d > 0 ? o : "0";
      if (bgL.current) bgL.current.style.opacity = d < 0 ? o : "0";
    };

    const finish = () => {
      const s = st.current;
      cleanupWindow.current?.();
      const outcome = swipeOutcome(s.dx, s.lock);
      if (s.lock === 1) {
        if (outcome === "right") {
          haptic();
          callbacks.current.onSwipeRight?.();
        } else if (outcome === "left") {
          haptic();
          callbacks.current.onSwipeLeft?.();
        }
        reset();
        dragTimer.current = window.setTimeout(() => {
          st.current.dragged = false;
        }, 150);
      }
      s.mode = "idle";
      s.id = -1;
      s.lock = 0;
    };

    // Register non-passive touchmove on mount so iOS WebKit includes this row in
    // its non-passive touch region before touchstart, and evaluate the lock
    // synchronously inside touchmove so vertical scroll cannot fire pointercancel.
    const onTouchStart = (ev: TouchEvent) => {
      if (ev.touches.length !== 1) {
        if (st.current.mode === "touch") finish();
        return;
      }
      const t = ev.touches[0];
      if (isEdgeBackStart(t.clientX) && el.closest("[data-edge-back]")) return;
      cleanupWindow.current?.();
      window.clearTimeout(dragTimer.current);
      st.current = {
        mode: "touch",
        x: t.clientX,
        y: t.clientY,
        id: t.identifier,
        lock: 0,
        dx: 0,
        dragged: false,
      };
    };

    const onTouchMove = (ev: TouchEvent) => {
      const s = st.current;
      if (s.mode !== "touch" || s.lock === 2) return;
      if (ev.touches.length !== 1) {
        finish();
        return;
      }
      const t = ev.touches[0];
      if (t.identifier !== s.id) return;
      const dx = t.clientX - s.x;
      const dy = t.clientY - s.y;
      const prevLock = s.lock;
      s.lock = nextSwipeLock(dx, dy, s.lock);
      if (s.lock !== 1) return;
      if (ev.cancelable) ev.preventDefault();
      applyMove(dx, prevLock);
    };

    const onTouchEnd = (ev: TouchEvent) => {
      const s = st.current;
      if (s.mode !== "touch") return;
      const t = findChangedTouch(ev.changedTouches, s.id);
      if (!t) return;
      if (s.lock === 0) {
        const dx = t.clientX - s.x;
        const dy = t.clientY - s.y;
        if (Math.abs(dx) >= SWIPE_THRESHOLD && Math.abs(dx) > Math.abs(dy)) {
          const { onSwipeRight: canR, onSwipeLeft: canL } = callbacks.current;
          s.lock = 1;
          s.dx = clampSwipeOffset(dx, !!canR, !!canL);
          s.dragged = Math.abs(s.dx) > 0;
        } else if (Math.abs(dx) > SWIPE_SUPPRESS_CLICK) {
          s.dragged = true;
          dragTimer.current = window.setTimeout(() => {
            st.current.dragged = false;
          }, 150);
        }
      }
      finish();
    };

    const onTouchCancel = (ev: TouchEvent) => {
      const s = st.current;
      if (s.mode !== "touch") return;
      if (!findChangedTouch(ev.changedTouches, s.id)) return;
      finish();
    };

    el.addEventListener("touchstart", onTouchStart, { passive: true });
    el.addEventListener("touchmove", onTouchMove, { passive: false });
    el.addEventListener("touchend", onTouchEnd, { passive: true });
    el.addEventListener("touchcancel", onTouchCancel, { passive: true });

    return () => {
      el.removeEventListener("touchstart", onTouchStart);
      el.removeEventListener("touchmove", onTouchMove);
      el.removeEventListener("touchend", onTouchEnd);
      el.removeEventListener("touchcancel", onTouchCancel);
      cleanupWindow.current?.();
      window.clearTimeout(dragTimer.current);
    };
  }, []);

  return (
    <div data-swipe data-base-ui-swipe-ignore="x" className="relative overflow-hidden">
      {onSwipeRight ? (
        <div
          ref={bgR}
          aria-hidden
          className={cn(
            "absolute inset-0 flex items-center opacity-0",
            reveal === "solid"
              ? "bg-accent pl-4 text-xs font-semibold text-black"
              : "bg-accent/15 px-5 text-sm font-medium text-accent",
          )}
        >
          {rightLabel}
        </div>
      ) : null}
      {onSwipeLeft ? (
        <div
          ref={bgL}
          aria-hidden
          className={cn(
            "absolute inset-0 flex items-center justify-end opacity-0",
            reveal === "solid"
              ? "bg-accent pr-4 text-xs font-semibold text-black"
              : leftTone === "danger"
                ? "bg-danger/15 px-5 text-sm font-medium text-danger"
                : "bg-warn/15 px-5 text-sm font-medium text-warn",
          )}
        >
          {leftLabel}
        </div>
      ) : null}
      <div
        ref={content}
        className={cn("swipe-y relative select-none", contentClassName)}
        onDragStart={(e) => e.preventDefault()}
        onClickCapture={(e) => {
          if (st.current.dragged) {
            st.current.dragged = false;
            e.preventDefault();
            e.stopPropagation();
          }
        }}
        onPointerDown={(e) => {
          if (e.pointerType === "touch") return;
          if (e.pointerType === "mouse" && e.button !== 0) return;
          if (isEdgeBackStart(e.clientX) && e.currentTarget.closest("[data-edge-back]")) return;
          cleanupWindow.current?.();
          window.clearTimeout(dragTimer.current);
          st.current = {
            mode: "pointer",
            x: e.clientX,
            y: e.clientY,
            id: e.pointerId,
            lock: 0,
            dx: 0,
            dragged: false,
          };

          const el = content.current;
          const reset = () => {
            if (el) {
              el.style.transition = "transform 180ms ease-out";
              el.style.transform = "";
              el.style.touchAction = "";
              el.style.willChange = "";
            }
            if (bgR.current) bgR.current.style.opacity = "0";
            if (bgL.current) bgL.current.style.opacity = "0";
          };

          const finish = (pointerId: number) => {
            const s = st.current;
            if (s.mode !== "pointer" || s.id !== pointerId) return;
            cleanupWindow.current?.();
            const outcome = swipeOutcome(s.dx, s.lock);
            if (s.lock === 1) {
              if (outcome === "right") {
                haptic();
                callbacks.current.onSwipeRight?.();
              } else if (outcome === "left") {
                haptic();
                callbacks.current.onSwipeLeft?.();
              }
              reset();
              dragTimer.current = window.setTimeout(() => {
                st.current.dragged = false;
              }, 150);
            }
            s.mode = "idle";
            s.id = -1;
            s.lock = 0;
          };

          const onMove = (ev: PointerEvent) => {
            const s = st.current;
            if (s.mode !== "pointer" || s.id !== ev.pointerId || s.lock === 2) return;
            const dx = ev.clientX - s.x;
            const dy = ev.clientY - s.y;
            const prevLock = s.lock;
            s.lock = nextSwipeLock(dx, dy, s.lock);
            if (s.lock !== 1) return;
            if (prevLock === 0 && el) {
              el.style.transition = "none";
              el.style.willChange = "transform";
            }
            const { onSwipeRight: canR, onSwipeLeft: canL } = callbacks.current;
            const d = clampSwipeOffset(dx, !!canR, !!canL);
            s.dx = d;
            if (Math.abs(d) > 0) s.dragged = true;
            const shown = swipeVisualTransform(d);
            if (el) el.style.transform = `translate3d(${shown}px,0,0)`;
            const o = String(swipeHintOpacity(d));
            if (bgR.current) bgR.current.style.opacity = d > 0 ? o : "0";
            if (bgL.current) bgL.current.style.opacity = d < 0 ? o : "0";
          };

          const onUp = (ev: PointerEvent) => {
            const s = st.current;
            if (s.mode !== "pointer" || s.id !== ev.pointerId) return;
            if (s.lock === 0) {
              const dx = ev.clientX - s.x;
              const dy = ev.clientY - s.y;
              if (Math.abs(dx) >= SWIPE_THRESHOLD && Math.abs(dx) > Math.abs(dy)) {
                const { onSwipeRight: canR, onSwipeLeft: canL } = callbacks.current;
                s.lock = 1;
                s.dx = clampSwipeOffset(dx, !!canR, !!canL);
                s.dragged = Math.abs(s.dx) > 0;
              } else if (Math.abs(dx) > SWIPE_SUPPRESS_CLICK) {
                s.dragged = true;
                dragTimer.current = window.setTimeout(() => {
                  st.current.dragged = false;
                }, 150);
              }
            }
            finish(ev.pointerId);
          };

          const onCancel = (ev: PointerEvent) => finish(ev.pointerId);

          window.addEventListener("pointermove", onMove, { passive: true });
          window.addEventListener("pointerup", onUp);
          window.addEventListener("pointercancel", onCancel);
          cleanupWindow.current = () => {
            window.removeEventListener("pointermove", onMove);
            window.removeEventListener("pointerup", onUp);
            window.removeEventListener("pointercancel", onCancel);
            cleanupWindow.current = null;
          };
        }}
      >
        {children}
      </div>
    </div>
  );
}

type RevealDrag = {
  mode: "idle" | "touch" | "pointer";
  x: number;
  y: number;
  id: number;
  lock: SwipeLock;
  base: number;
  offset: number;
  dragged: boolean;
};

/**
 * Swipe-to-reveal action tray: the card slides aside and stays open so the
 * revealed buttons can be tapped. Direct DOM writes during the drag keep it at
 * 60 fps; `open` is controlled so the parent can close the row on an action.
 */
export function SwipeReveal({
  children,
  leftActions,
  rightActions,
  leftWidth = 0,
  rightWidth = 0,
  open,
  onOpenChange,
  className,
  contentClassName,
}: {
  children: ReactNode;
  /** Tray revealed by swiping the card right (the inline-start side). */
  leftActions?: ReactNode;
  /** Tray revealed by swiping the card left (the inline-end side). */
  rightActions?: ReactNode;
  leftWidth?: number;
  rightWidth?: number;
  open: SwipeRevealSide;
  onOpenChange: (side: SwipeRevealSide) => void;
  className?: string;
  contentClassName?: string;
}) {
  const content = useRef<HTMLDivElement>(null);
  const dragTimer = useRef(0);
  const cleanupWindow = useRef<(() => void) | null>(null);
  const dragging = useRef(false);
  const st = useRef<RevealDrag>({
    mode: "idle",
    x: 0,
    y: 0,
    id: -1,
    lock: 0,
    base: 0,
    offset: 0,
    dragged: false,
  });
  const cfg = useRef({ open, leftWidth, rightWidth, onOpenChange });

  useEffect(() => {
    cfg.current = { open, leftWidth, rightWidth, onOpenChange };
  }, [open, leftWidth, rightWidth, onOpenChange]);

  const offsetFor = useCallback((side: SwipeRevealSide) => {
    const c = cfg.current;
    return side === "left" ? c.leftWidth : side === "right" ? -c.rightWidth : 0;
  }, []);

  useEffect(() => {
    const el = content.current;
    if (!el || dragging.current) return;
    el.style.transition = "transform 200ms ease-out";
    el.style.transform = `translate3d(${offsetFor(open)}px,0,0)`;
  }, [open, leftWidth, rightWidth, offsetFor]);

  const begin = useCallback(
    (mode: "touch" | "pointer", x: number, y: number, id: number) => {
      cleanupWindow.current?.();
      window.clearTimeout(dragTimer.current);
      const base = offsetFor(cfg.current.open);
      st.current = { mode, x, y, id, lock: 0, base, offset: base, dragged: false };
    },
    [offsetFor],
  );

  const settle = useCallback(
    (offset: number) => {
      const c = cfg.current;
      const next = swipeRevealOutcome(offset, c.open, c.leftWidth, c.rightWidth);
      const el = content.current;
      if (el) {
        el.style.transition = "transform 200ms ease-out";
        el.style.transform = `translate3d(${offsetFor(next)}px,0,0)`;
        el.style.touchAction = "";
        el.style.willChange = "";
      }
      dragging.current = false;
      if (next !== c.open) {
        if (next) haptic();
        c.onOpenChange(next);
      }
    },
    [offsetFor],
  );

  const finish = useCallback(
    (commit: boolean) => {
      const s = st.current;
      cleanupWindow.current?.();
      if (commit && s.lock === 1) {
        settle(s.offset);
        dragTimer.current = window.setTimeout(() => {
          st.current.dragged = false;
        }, 150);
      } else {
        const el = content.current;
        if (el) {
          el.style.transition = "transform 200ms ease-out";
          el.style.transform = `translate3d(${offsetFor(cfg.current.open)}px,0,0)`;
          el.style.touchAction = "";
          el.style.willChange = "";
        }
        dragging.current = false;
      }
      s.mode = "idle";
      s.id = -1;
      s.lock = 0;
    },
    [offsetFor, settle],
  );

  const handleMove = useCallback((dx: number, dy: number) => {
    const s = st.current;
    const prevLock = s.lock;
    s.lock = nextSwipeLock(dx, dy, s.lock);
    if (s.lock !== 1) return false;
    const el = content.current;
    if (prevLock === 0 && el) {
      dragging.current = true;
      el.style.transition = "none";
      el.style.touchAction = "none";
      el.style.willChange = "transform";
    }
    const c = cfg.current;
    const next = clampSwipeReveal(s.base + dx, c.leftWidth, c.rightWidth);
    s.offset = next;
    if (Math.abs(next - s.base) > 0) s.dragged = true;
    if (el) el.style.transform = `translate3d(${next}px,0,0)`;
    return true;
  }, []);

  const handleRelease = useCallback((dx: number, dy: number) => {
    const s = st.current;
    if (s.lock !== 0) return;
    if (Math.abs(dx) >= SWIPE_THRESHOLD && Math.abs(dx) > Math.abs(dy)) {
      const c = cfg.current;
      s.lock = 1;
      s.offset = clampSwipeReveal(s.base + dx, c.leftWidth, c.rightWidth);
      s.dragged = Math.abs(s.offset - s.base) > 0;
    } else if (Math.abs(dx) > SWIPE_SUPPRESS_CLICK) {
      s.dragged = true;
      dragTimer.current = window.setTimeout(() => {
        st.current.dragged = false;
      }, 150);
    }
  }, []);

  useEffect(() => {
    const el = content.current;
    if (!el) return;

    const onTouchStart = (ev: TouchEvent) => {
      if (ev.touches.length !== 1) {
        if (st.current.mode === "touch") finish(false);
        return;
      }
      const t = ev.touches[0];
      if (isEdgeBackStart(t.clientX) && el.closest("[data-edge-back]")) return;
      begin("touch", t.clientX, t.clientY, t.identifier);
    };

    const onTouchMove = (ev: TouchEvent) => {
      const s = st.current;
      if (s.mode !== "touch" || s.lock === 2) return;
      if (ev.touches.length !== 1) {
        finish(false);
        return;
      }
      const t = ev.touches[0];
      if (t.identifier !== s.id) return;
      if (handleMove(t.clientX - s.x, t.clientY - s.y) && ev.cancelable) ev.preventDefault();
    };

    const onTouchEnd = (ev: TouchEvent) => {
      const s = st.current;
      if (s.mode !== "touch") return;
      const t = findChangedTouch(ev.changedTouches, s.id);
      if (!t) return;
      handleRelease(t.clientX - s.x, t.clientY - s.y);
      finish(true);
    };

    const onTouchCancel = (ev: TouchEvent) => {
      const s = st.current;
      if (s.mode !== "touch") return;
      if (!findChangedTouch(ev.changedTouches, s.id)) return;
      finish(false);
    };

    el.addEventListener("touchstart", onTouchStart, { passive: true });
    el.addEventListener("touchmove", onTouchMove, { passive: false });
    el.addEventListener("touchend", onTouchEnd, { passive: true });
    el.addEventListener("touchcancel", onTouchCancel, { passive: true });

    return () => {
      el.removeEventListener("touchstart", onTouchStart);
      el.removeEventListener("touchmove", onTouchMove);
      el.removeEventListener("touchend", onTouchEnd);
      el.removeEventListener("touchcancel", onTouchCancel);
    };
  }, [begin, finish, handleMove, handleRelease]);

  useEffect(
    () => () => {
      cleanupWindow.current?.();
      window.clearTimeout(dragTimer.current);
    },
    [],
  );

  return (
    <div data-swipe data-base-ui-swipe-ignore="x" className={cn("relative overflow-hidden", className)}>
      {leftActions ? (
        <div aria-hidden={open !== "left"} className="absolute inset-y-0 left-0 flex items-center">
          {leftActions}
        </div>
      ) : null}
      {rightActions ? (
        <div aria-hidden={open !== "right"} className="absolute inset-y-0 right-0 flex items-center">
          {rightActions}
        </div>
      ) : null}
      <div
        ref={content}
        className={cn("swipe-y relative z-10 select-none", contentClassName)}
        onDragStart={(e) => e.preventDefault()}
        onClickCapture={(e) => {
          if (st.current.dragged) {
            st.current.dragged = false;
            e.preventDefault();
            e.stopPropagation();
            return;
          }
          if (cfg.current.open) {
            e.preventDefault();
            e.stopPropagation();
            cfg.current.onOpenChange(null);
          }
        }}
        onPointerDown={(e) => {
          if (e.pointerType === "touch") return;
          if (e.pointerType === "mouse" && e.button !== 0) return;
          if (isEdgeBackStart(e.clientX) && e.currentTarget.closest("[data-edge-back]")) return;
          begin("pointer", e.clientX, e.clientY, e.pointerId);
          const onMove = (ev: PointerEvent) => {
            const s = st.current;
            if (s.mode !== "pointer" || s.id !== ev.pointerId || s.lock === 2) return;
            handleMove(ev.clientX - s.x, ev.clientY - s.y);
          };
          const onUp = (ev: PointerEvent) => {
            const s = st.current;
            if (s.mode !== "pointer" || s.id !== ev.pointerId) return;
            handleRelease(ev.clientX - s.x, ev.clientY - s.y);
            finish(true);
          };
          const onCancel = (ev: PointerEvent) => {
            const s = st.current;
            if (s.mode !== "pointer" || s.id !== ev.pointerId) return;
            finish(false);
          };
          window.addEventListener("pointermove", onMove, { passive: true });
          window.addEventListener("pointerup", onUp);
          window.addEventListener("pointercancel", onCancel);
          cleanupWindow.current = () => {
            window.removeEventListener("pointermove", onMove);
            window.removeEventListener("pointerup", onUp);
            window.removeEventListener("pointercancel", onCancel);
            cleanupWindow.current = null;
          };
        }}
      >
        {children}
      </div>
    </div>
  );
}
