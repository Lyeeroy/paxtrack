"use client";

import { useEffect, useRef, type ReactNode } from "react";
import {
  SWIPE_SUPPRESS_CLICK,
  SWIPE_THRESHOLD,
  clampSwipeOffset,
  nextSwipeLock,
  swipeHintOpacity,
  swipeOutcome,
  swipeVisualTransform,
  type SwipeLock,
} from "@/lib/swipe";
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
  ArrowLeftRight,
  Pencil,
  Star,
  Folder,
  Compass,
  ChartColumn,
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
export const IconSwap = appIcon(ArrowLeftRight);
export const IconPencil = appIcon(Pencil);
export const IconStar = appIcon(Star);
export const IconFolder = appIcon(Folder);
export const IconSimilar = appIcon(Compass);
export const IconStats = appIcon(ChartColumn);

export function posterUrl(path: string | null, w: 92 | 154 | 185 = 154) {
  return path ? `https://image.tmdb.org/t/p/w${w}${path}` : null;
}

export function Poster({ path, title, w = 44, h = 64 }: { path: string | null; title: string; w?: number; h?: number }) {
  // A 92 px TMDB image is plenty for the 32–44 px list thumbnails; w154 is for
  // the detail hero. Smaller files mean less decode work while scrolling.
  const src = posterUrl(path, w <= 60 ? 92 : 154);
  return (
    <div className="shrink-0 overflow-hidden rounded-md bg-raised" style={{ width: w, height: h }}>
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
          className="h-full w-full select-none object-cover [-webkit-user-drag:none]"
        />
      ) : (
        <div className="flex h-full w-full items-center justify-center text-xs text-faint" aria-hidden>
          {title.slice(0, 1)}
        </div>
      )}
    </div>
  );
}

export function Progress({ value, label }: { value: number; label?: string }) {
  return (
    <ProgressRoot
      value={Math.round(value * 100)}
      aria-label={label ?? "Progress"}
      className="block w-full"
    >
      <ProgressTrack className="relative h-[3px] w-full overflow-hidden rounded-full bg-line">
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
  const tone = surface === "drawer" ? "bg-raised" : "bg-surface";
  return (
    <div aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="flex items-center gap-3 border-b border-line/60 py-2.5">
          <Skeleton className={cn("h-16 w-11 shrink-0 rounded-md", tone)} />
          <div className="flex flex-1 flex-col gap-2">
            <Skeleton className={cn("h-3 w-3/4 rounded", tone)} />
            <Skeleton className={cn("h-2.5 w-1/2 rounded", tone)} />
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
  contentClassName = "bg-black",
}: {
  children: ReactNode;
  onSwipeRight?: () => void;
  onSwipeLeft?: () => void;
  rightLabel?: string;
  leftLabel?: string;
  leftTone?: "warn" | "danger";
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

    const cancelTouch = () => {
      const s = st.current;
      if (s.mode !== "touch") return;
      cleanupWindow.current?.();
      if (s.lock === 1) {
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
      if (t.clientX < 24 && el.closest("[data-edge-back]")) return;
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

    const findChangedTouch = (list: TouchList, id: number) => {
      for (let i = 0; i < list.length; i++) {
        if (list[i].identifier === id) return list[i];
      }
      return null;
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
      cancelTouch();
    };

    const onWindowHide = () => cancelTouch();
    const onVisibilityHide = () => {
      if (document.visibilityState === "hidden") cancelTouch();
    };

    el.addEventListener("touchstart", onTouchStart, { passive: true });
    el.addEventListener("touchmove", onTouchMove, { passive: false });
    el.addEventListener("touchend", onTouchEnd, { passive: true });
    el.addEventListener("touchcancel", onTouchCancel, { passive: true });
    window.addEventListener("blur", onWindowHide);
    window.addEventListener("pagehide", onWindowHide);
    document.addEventListener("visibilitychange", onVisibilityHide);

    return () => {
      el.removeEventListener("touchstart", onTouchStart);
      el.removeEventListener("touchmove", onTouchMove);
      el.removeEventListener("touchend", onTouchEnd);
      el.removeEventListener("touchcancel", onTouchCancel);
      window.removeEventListener("blur", onWindowHide);
      window.removeEventListener("pagehide", onWindowHide);
      document.removeEventListener("visibilitychange", onVisibilityHide);
      cleanupWindow.current?.();
      window.clearTimeout(dragTimer.current);
    };
  }, []);

  return (
    <div data-swipe data-base-ui-swipe-ignore="x" className="relative overflow-hidden">
      {onSwipeRight ? (
        <div ref={bgR} aria-hidden className="absolute inset-0 flex items-center bg-accent/15 px-5 text-sm font-medium text-accent opacity-0">
          {rightLabel}
        </div>
      ) : null}
      {onSwipeLeft ? (
        <div
          ref={bgL}
          aria-hidden
          className={cn(
            "absolute inset-0 flex items-center justify-end px-5 text-sm font-medium opacity-0",
            leftTone === "danger" ? "bg-danger/15 text-danger" : "bg-warn/15 text-warn",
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
          if (e.pointerType === "touch" || !e.isPrimary) return;
          if (e.pointerType === "mouse" && e.button !== 0) return;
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

          const cancel = (pointerId?: number) => {
            const s = st.current;
            if (s.mode !== "pointer") return;
            if (pointerId !== undefined && s.id !== pointerId) return;
            cleanupWindow.current?.();
            if (s.lock === 1) {
              reset();
              dragTimer.current = window.setTimeout(() => {
                st.current.dragged = false;
              }, 150);
            }
            s.mode = "idle";
            s.id = -1;
            s.lock = 0;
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
            if (s.mode !== "pointer" || s.id !== ev.pointerId) return;
            if (ev.pointerType === "mouse" && ev.buttons === 0) {
              cancel(ev.pointerId);
              return;
            }
            if (s.lock === 2) return;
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

          const onCancel = (ev: PointerEvent) => cancel(ev.pointerId);
          const onEscape = () => cancel();

          window.addEventListener("pointermove", onMove, { passive: true });
          window.addEventListener("pointerup", onUp);
          window.addEventListener("pointercancel", onCancel);
          window.addEventListener("blur", onEscape);
          window.addEventListener("pagehide", onEscape);
          cleanupWindow.current = () => {
            window.removeEventListener("pointermove", onMove);
            window.removeEventListener("pointerup", onUp);
            window.removeEventListener("pointercancel", onCancel);
            window.removeEventListener("blur", onEscape);
            window.removeEventListener("pagehide", onEscape);
            cleanupWindow.current = null;
          };
        }}
      >
        {children}
      </div>
    </div>
  );
}
