"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";
import { haptic } from "@/lib/toast";

/** Finger travel before the gesture is claimed. */
const SLOP = 6;
/** Pagination: the circle fades in here and the ring fills from 32 to 100 px. */
const FILL_START_UP = 32;
const TRIGGER_UP = 100;
/** Detail: the circle fades in here, is opaque 16 px later, then the ring fills to 170 px. */
const APPEAR_AT = 84;
const FADE_PX = 16;
const FILL_START_DOWN = APPEAR_AT + FADE_PX;
const TRIGGER_DOWN = FILL_START_DOWN + 70;
/** Content follows the finger at a damped rate, capped so the page never runs away. */
const LIFT_RATIO = 0.55;
const MAX_LIFT = 120;
const SPRING_MS = 180;
const RING_RADIUS = 19;
const RING = 2 * Math.PI * RING_RADIUS;
const HIDDEN_TRANSFORM = "translate(-50%, 0) scale(0.8)";
const HIDDEN_GAP_TRANSFORM = "translate(-50%, 0)";
const INDICATOR_HALF = 22;

function hiddenTransform(placement: "fixed" | "gap") {
  return placement === "gap" ? HIDDEN_GAP_TRANSFORM : HIDDEN_TRANSFORM;
}

/** Viewport positions of the list's last row and the fixed main nav. */
function bottomGap(el: HTMLElement) {
  const menu = document.querySelector<HTMLElement>("[data-main-nav]");
  const list = el.querySelector("ul");
  if (!menu || !list) return null;
  return {
    rowBottom: list.getBoundingClientRect().bottom,
    menuTop: menu.getBoundingClientRect().top,
  };
}

function fillProgress(raw: number, down: boolean) {
  const start = down ? FILL_START_DOWN : FILL_START_UP;
  const end = down ? TRIGGER_DOWN : TRIGGER_UP;
  return Math.min(1, Math.max(0, (raw - start) / (end - start)));
}

function atBottom(scrollRef: RefObject<HTMLElement | null>) {
  const el = scrollRef.current;
  return !!el && el.scrollTop + el.clientHeight >= el.scrollHeight - 1;
}

function atTop(scrollRef: RefObject<HTMLElement | null>) {
  const el = scrollRef.current;
  return !!el && el.scrollTop <= 1;
}

function isTyping() {
  const el = document.activeElement;
  return (
    el instanceof HTMLInputElement ||
    el instanceof HTMLTextAreaElement ||
    el instanceof HTMLSelectElement ||
    (el instanceof HTMLElement && el.isContentEditable)
  );
}

type Drag = {
  x: number;
  y: number;
  scroll: number;
  claimed: boolean;
  raw: number;
  progress: number;
  aria: number;
  /** Measured once when the pull is claimed; the gap grows as the page lifts. */
  gap: { rowBottom: number; menuTop: number } | null;
};

/**
 * Phone-first "pull up at the bottom" loader. The page must already be at the
 * bottom; continuing the upward drag takes over the scroll, lifts the content
 * and fills a ring. Releasing past the threshold calls `onLoad`.
 *
 * React touch handlers are passive, so the move listener is attached natively
 * with `passive: false` — without it `preventDefault()` cannot stop the scroll.
 */
export default function PullUpToLoad({
  canLoad,
  onLoad,
  resetKey,
  className,
  direction = "up",
  scrollRef,
  actionLabel = "load more",
  busyLabel = "Loading more",
  indicator = "ring",
  placement = "fixed",
  allowTyping = false,
  children,
}: {
  canLoad: boolean;
  onLoad: () => Promise<void>;
  /** Changing this (tab/column/query) cancels any in-progress pull. */
  resetKey?: string | number;
  className?: string;
  /** Let the gesture start while a text field inside the wrapper has focus. */
  allowTyping?: boolean;
  /** `up` pulls from the bottom; `down` pulls from the top. */
  direction?: "up" | "down";
  /** The page's scroll container, used for either direction. */
  scrollRef: RefObject<HTMLElement | null>;
  /** Used in the progressbar's aria labels. */
  actionLabel?: string;
  busyLabel?: string;
  /** `ring` fills as you pull; `chevron` lifts as the sheet rises from the bottom. */
  indicator?: "ring" | "chevron";
  /**
   * `fixed` parks the ring above the bottom nav (Search, Detail). `gap`
   * centers it between the list's last row and the main nav as the page
   * lifts, so it always sits under the final row (Browse).
   */
  placement?: "fixed" | "gap";
  children: ReactNode;
}) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const ringRef = useRef<SVGCircleElement | null>(null);
  const chevronRef = useRef<SVGSVGElement | null>(null);
  const indicatorRef = useRef<HTMLDivElement | null>(null);
  const drag = useRef<Drag | null>(null);
  const busyRef = useRef(false);
  const suppressUntil = useRef(0);
  const aliveRef = useRef(true);
  const springTimer = useRef<number | undefined>(undefined);
  const loadToken = useRef(0);
  const canLoadRef = useRef(canLoad);
  const onLoadRef = useRef(onLoad);
  const directionRef = useRef(direction);
  const scrollRefRef = useRef(scrollRef);
  const allowTypingRef = useRef(allowTyping);
  const placementRef = useRef(placement);
  const labelsRef = useRef({ actionLabel, busyLabel });
  const [mounted, setMounted] = useState(false);
  const [busy, setBusy] = useState(false);

  /* eslint-disable react-hooks/set-state-in-effect -- the portal needs the DOM */
  useEffect(() => {
    aliveRef.current = true;
    setMounted(true);
    return () => {
      aliveRef.current = false;
    };
  }, []);
  /* eslint-enable react-hooks/set-state-in-effect */

  useEffect(() => {
    canLoadRef.current = canLoad;
    onLoadRef.current = onLoad;
    directionRef.current = direction;
    scrollRefRef.current = scrollRef;
    allowTypingRef.current = allowTyping;
    placementRef.current = placement;
    labelsRef.current = { actionLabel, busyLabel };
  });

  const clearSpring = useCallback(() => {
    if (springTimer.current !== undefined) {
      window.clearTimeout(springTimer.current);
      springTimer.current = undefined;
    }
  }, []);

  const clearIndicator = useCallback(() => {
    const ind = indicatorRef.current;
    if (ind) {
      ind.style.transition = "";
      ind.style.visibility = "hidden";
      ind.style.opacity = "0";
      ind.style.transform = hiddenTransform(placementRef.current);
      ind.style.top = "";
      ind.style.bottom = "";
    }
    const ring = ringRef.current;
    if (ring) ring.style.strokeDashoffset = String(RING);
    const chevron = chevronRef.current;
    if (chevron) {
      chevron.style.opacity = "";
      chevron.style.transform = "";
    }
  }, []);

  const reset = useCallback(() => {
    clearSpring();
    loadToken.current += 1;
    drag.current = null;
    busyRef.current = false;
    const el = rootRef.current;
    if (el) {
      el.style.transition = "";
      el.style.transform = "";
      el.style.willChange = "";
      delete el.dataset.pulling;
    }
    clearIndicator();
  }, [clearIndicator, clearSpring]);

  const springBack = useCallback(
    (immediate: boolean) => {
      clearSpring();
      const el = rootRef.current;
      const ind = indicatorRef.current;
      const reduced = window.matchMedia(
        "(prefers-reduced-motion: reduce)",
      ).matches;
      if (!el || immediate || reduced) {
        reset();
        if (aliveRef.current) setBusy(false);
        return;
      }
      el.style.transition = `transform ${SPRING_MS}ms cubic-bezier(0.22, 1, 0.36, 1)`;
      el.style.transform = "translate3d(0, 0, 0)";
      if (ind) {
        ind.style.transition = `opacity 140ms ease-out, transform ${SPRING_MS}ms cubic-bezier(0.22, 1, 0.36, 1)`;
        ind.style.opacity = "0";
        ind.style.transform = hiddenTransform(placementRef.current);
      }
      springTimer.current = window.setTimeout(() => {
        springTimer.current = undefined;
        if (!aliveRef.current) return;
        reset();
        setBusy(false);
      }, SPRING_MS + 20);
    },
    [clearSpring, reset],
  );

  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;

    const isDown = () => directionRef.current === "down";
    const scrollPos = () => scrollRefRef.current.current?.scrollTop ?? 0;
    const atEdge = () => (isDown() ? atTop(scrollRefRef.current) : atBottom(scrollRefRef.current));

    const onStart = (e: TouchEvent) => {
      if (e.touches.length !== 1 || busyRef.current || !canLoadRef.current)
        return;
      if (!allowTypingRef.current && isTyping()) return;
      // A down pull must start at the top so a scroll-to-top drag can't turn
      // into a sheet pull. An up pull may start anywhere: it arms when the
      // native scroll reaches the bottom, so the user never has to wait for
      // a fling to come to a complete stop first.
      if (isDown() && !atEdge()) return;
      const t = e.touches[0];
      drag.current = {
        x: t.clientX,
        y: t.clientY,
        scroll: scrollPos(),
        claimed: false,
        raw: 0,
        progress: 0,
        aria: -1,
        gap: null,
      };
    };

    const onMove = (e: TouchEvent) => {
      const d = drag.current;
      if (!d) return;
      if (e.touches.length !== 1) {
        reset();
        return;
      }
      const t = e.touches[0];
      let dx = t.clientX - d.x;
      let dy = t.clientY - d.y;

      const down = isDown();
      if (!d.claimed) {
        if (down ? dy <= 0 : dy >= 0) return;
        if (Math.abs(dy) < SLOP || Math.abs(dx) > Math.abs(dy)) return;
        if (down) {
          // A fling still settling into the top, or a drag away from it, is not ours.
          if (Math.abs(scrollPos() - d.scroll) > 1) return;
          if (!atEdge()) {
            drag.current = null;
            return;
          }
        } else {
          // Keep the native scroll going until the bottom, then take over the
          // same drag. Re-anchor below so the already-travelled scrolling
          // distance doesn't count as pull progress.
          if (!atEdge()) return;
          // A short page still shows the header above this wrapper; sliding it up
          // would put content under the search field. Use the button there instead.
          if (el.getBoundingClientRect().top > 0) return;
        }
        d.claimed = true;
        // If the drag scrolled to the bottom, start the pull here; otherwise the
        // finger travel from touchstart already counts as pull progress.
        if (Math.abs(scrollPos() - d.scroll) > 1) {
          d.x = t.clientX;
          d.y = t.clientY;
          d.scroll = scrollPos();
          dx = 0;
          dy = 0;
        }
        // The user caught the content mid-spring: cancel its cleanup timer.
        clearSpring();
        el.style.willChange = "transform";
        el.style.transition = "none";
        el.dataset.pulling = "true";
        // The transform now rests at 0, so these rects are the true gap.
        d.gap = placementRef.current === "gap" && !down ? bottomGap(el) : null;
        const ind = indicatorRef.current;
        if (ind) {
          ind.style.transition = "none";
          ind.style.visibility = "visible";
        }
      }

      if (e.cancelable) e.preventDefault();
      // Turning the gesture horizontal hands it back to the tab swipe.
      if (Math.abs(dx) > Math.abs(dy) * 1.5) {
        springBack(true);
        return;
      }
      // A down pull must stay pinned to the top; an up pull only needs to stay
      // at the bottom, so a settling bounce there doesn't cancel it.
      if (down ? Math.abs(scrollPos() - d.scroll) > 1 : !atEdge()) {
        springBack(true);
        return;
      }

      const raw = Math.max(0, down ? dy : -dy);
      const progress = fillProgress(raw, down);
      d.raw = raw;
      d.progress = progress;

      const lift = Math.min(MAX_LIFT, raw * LIFT_RATIO);
      el.style.transform = `translate3d(0, ${down ? lift : -lift}px, 0)`;

      const ring = ringRef.current;
      if (ring) ring.style.strokeDashoffset = String(RING * (1 - progress));

      const chevron = chevronRef.current;
      if (chevron) {
        chevron.style.opacity = String(0.4 + 0.6 * progress);
        chevron.style.transform = `translateY(${(1 - progress) * 5}px)`;
      }

      const ind = indicatorRef.current;
      if (ind) {
        if (d.gap) {
          // The last row rises with the page while the nav stays put, so the
          // middle of their gap rises at half the lift speed.
          const center = (d.gap.rowBottom - lift + d.gap.menuTop) / 2;
          ind.style.bottom = "auto";
          ind.style.top = `${center - INDICATOR_HALF}px`;
        } else if (down) {
          // The content and its sticky header slide down by `lift`, opening a
          // band between the safe-area top and the header. Center the indicator
          // in that band so it never sits over the header text.
          ind.style.bottom = "auto";
          ind.style.top = `calc(env(safe-area-inset-top) + ${lift / 2 - INDICATOR_HALF}px)`;
        }
        const showAt = down ? APPEAR_AT : FILL_START_UP;
        const opacity = Math.min(1, Math.max(0, (raw - showAt) / FADE_PX));
        // Gap mode is a pure fade: the ring never scales in under the last row.
        const scale = d.gap ? 1 : 0.8 + 0.2 * opacity;
        ind.style.opacity = String(opacity);
        ind.style.transform = `translate(-50%, 0) scale(${scale})`;
        const aria = Math.round(progress * 4) * 25;
        if (aria !== d.aria) {
          d.aria = aria;
          const bar = ind.querySelector('[role="progressbar"]');
          bar?.setAttribute("aria-valuenow", String(aria));
          const { actionLabel } = labelsRef.current;
          bar?.setAttribute(
            "aria-label",
            progress >= 1
              ? `Release to ${actionLabel}`
              : `Pull to ${actionLabel}`,
          );
        }
      }
    };

    const onEnd = (e: TouchEvent) => {
      const d = drag.current;
      drag.current = null;
      if (!d?.claimed) return;
      const t = e.changedTouches[0];
      if (t) {
        const raw = Math.max(0, isDown() ? t.clientY - d.y : d.y - t.clientY);
        d.progress = fillProgress(raw, isDown());
      }
      suppressUntil.current = Date.now() + 350;
      if (d.progress >= 1 && canLoadRef.current && !busyRef.current) {
        haptic(10);
        busyRef.current = true;
        const token = ++loadToken.current;
        if (aliveRef.current) setBusy(true);
        void onLoadRef
          .current()
          .catch(() => {
            /* Keep the Load more fallback so the user can retry. */
          })
          .finally(() => {
            // A tab/column change reset the pull while this request was running.
            if (token !== loadToken.current) return;
            busyRef.current = false;
            if (aliveRef.current) springBack(false);
          });
      } else {
        springBack(false);
      }
    };

    const onCancel = () => springBack(true);

    el.addEventListener("touchstart", onStart, { passive: true });
    el.addEventListener("touchmove", onMove, { passive: false });
    el.addEventListener("touchend", onEnd, { passive: true });
    el.addEventListener("touchcancel", onCancel, { passive: true });
    return () => {
      el.removeEventListener("touchstart", onStart);
      el.removeEventListener("touchmove", onMove);
      el.removeEventListener("touchend", onEnd);
      el.removeEventListener("touchcancel", onCancel);
    };
  }, [clearSpring, reset, springBack]);

  // A pull that turns into a tap must not open the row that moved under the finger.
  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const onClick = (e: MouseEvent) => {
      if (Date.now() >= suppressUntil.current) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest("[data-pull-allow-click]")) return;
      e.preventDefault();
      e.stopPropagation();
    };
    el.addEventListener("click", onClick, true);
    return () => el.removeEventListener("click", onClick, true);
  }, []);

  useEffect(() => {
    reset();
    /* eslint-disable-next-line react-hooks/set-state-in-effect -- a tab/column/query change cancels the pull */
    setBusy(false);
  }, [resetKey, reset]);

  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden") springBack(true);
    };
    document.addEventListener("visibilitychange", onHide);
    return () => document.removeEventListener("visibilitychange", onHide);
  }, [springBack]);

  // Pages stay mounted off-screen on a tab switch. The portal lives on body, so
  // it must hide itself when its own subtree is no longer visible.
  useEffect(() => {
    const el = rootRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting) springBack(true);
    });
    io.observe(el);
    return () => io.disconnect();
  }, [springBack]);

  return (
    <div ref={rootRef} className={className}>
      {children}
      {mounted
        ? createPortal(
            <div
              ref={indicatorRef}
              className={`pull-indicator ${direction === "down" ? "pull-indicator-top" : ""}`}
            >
              {busy ? (
                <div
                  role="progressbar"
                  aria-label={busyLabel}
                  aria-valuetext={busyLabel}
                  className="h-11 w-11 animate-spin rounded-full border-[3px] border-line border-t-accent"
                />
              ) : indicator === "chevron" ? (
                <svg
                  ref={chevronRef}
                  viewBox="0 0 44 44"
                  role="progressbar"
                  aria-label={`Pull to ${actionLabel}`}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={0}
                  className="h-11 w-11"
                >
                  <path
                    d="M13 26 22 17 31 26"
                    fill="none"
                    stroke="var(--color-accent)"
                    strokeWidth="3"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              ) : (
                <svg
                  viewBox="0 0 44 44"
                  role="progressbar"
                  aria-label={`Pull to ${actionLabel}`}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={0}
                  className="h-11 w-11 -rotate-90"
                >
                  <circle
                    cx="22"
                    cy="22"
                    r={RING_RADIUS}
                    fill="none"
                    stroke="var(--color-line)"
                    strokeWidth="3"
                  />
                  <circle
                    ref={ringRef}
                    cx="22"
                    cy="22"
                    r={RING_RADIUS}
                    fill="none"
                    stroke="var(--color-accent)"
                    strokeWidth="3"
                    strokeLinecap="round"
                    strokeDasharray={RING}
                    strokeDashoffset={RING}
                  />
                </svg>
              )}
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
