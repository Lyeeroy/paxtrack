"use client";

import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { createPaginationGuard, MAX_CONSECUTIVE_FAILURES, PAGINATION_DELAY_MS } from "@/lib/pagination-guard";
import { LoadMoreControl, SkeletonRows } from "./ui";

export type LoadMoreOutcome = { ok: boolean; retryAfterMs?: number } | void;

const ROW_HEIGHT_PX = 85;
const NAV_CLEARANCE_PX = 96;

function computeSkeletonCount(scroller: HTMLElement | null): number {
  const viewportHeight = scroller?.clientHeight || (typeof window !== "undefined" ? window.innerHeight : 800);
  // Keep placeholders comfortably within one viewport above the bottom nav capsule.
  return Math.max(3, Math.min(5, Math.floor((viewportHeight - 220) / ROW_HEIGHT_PX)));
}

function isHorizontallyInViewport(el: HTMLElement): boolean {
  if (typeof window === "undefined") return true;
  const r = el.getBoundingClientRect();
  return r.right > 0 && r.left < window.innerWidth;
}

/**
 * Loads the next page when the user reaches the bottom of the list:
 * - Shows viewport-bounded skeleton placeholders instead of a spinner
 * - Prevents scrolling past the placeholders while the page is loading
 * - Waits a brief delay before fetching and throttles / backs off requests
 */
export default function InfiniteScroll({
  canLoad,
  loading,
  scrollRef,
  resetKey,
  onLoadMore,
}: {
  canLoad: boolean;
  loading: boolean;
  scrollRef?: RefObject<HTMLElement | null>;
  resetKey?: string;
  onLoadMore: () => Promise<LoadMoreOutcome> | LoadMoreOutcome;
}) {
  const sentinel = useRef<HTMLDivElement | null>(null);
  const skeletonBox = useRef<HTMLDivElement | null>(null);
  const guardRef = useRef(createPaginationGuard());
  const timerRef = useRef<number | null>(null);
  const inFlightRef = useRef(false);
  const callback = useRef(onLoadMore);
  const [phase, setPhase] = useState<"idle" | "waiting" | "paused">("idle");
  const [skeletonCount, setSkeletonCount] = useState(4);

  useEffect(() => {
    callback.current = onLoadMore;
  });

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  // Reset pending timers and failure locks when switching queries or categories.
  useEffect(() => {
    clearTimer();
    inFlightRef.current = false;
    guardRef.current.reset();
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPhase("idle");
  }, [resetKey, clearTimer]);

  useEffect(() => clearTimer, [clearTimer]);

  const scheduleFetch = useCallback(
    (waitMs: number) => {
      if (inFlightRef.current || timerRef.current !== null) return;
      setSkeletonCount(computeSkeletonCount(scrollRef?.current ?? null));
      setPhase("waiting");

      timerRef.current = window.setTimeout(async () => {
        timerRef.current = null;
        const el = sentinel.current;
        if (!el || !isHorizontallyInViewport(el)) {
          setPhase("idle");
          return;
        }
        inFlightRef.current = true;
        guardRef.current.recordStart();
        try {
          const outcome = await callback.current();
          if (outcome && outcome.ok === false) {
            guardRef.current.recordFailure(outcome.retryAfterMs);
            setPhase(guardRef.current.failures() >= MAX_CONSECUTIVE_FAILURES ? "paused" : "idle");
          } else {
            guardRef.current.recordSuccess();
            setPhase("idle");
          }
        } catch {
          guardRef.current.recordFailure();
          setPhase(guardRef.current.failures() >= MAX_CONSECUTIVE_FAILURES ? "paused" : "idle");
        } finally {
          inFlightRef.current = false;
        }
      }, waitMs);
    },
    [scrollRef],
  );

  // Observe the sentinel near the bottom of the viewport.
  useEffect(() => {
    if (!canLoad || loading || phase !== "idle") return;
    const el = sentinel.current;
    if (!el || typeof IntersectionObserver === "undefined") return;

    const io = new IntersectionObserver(
      (entries) => {
        if (inFlightRef.current || timerRef.current !== null) return;
        const hit = entries.some((e) => e.isIntersecting);
        if (!hit || !isHorizontallyInViewport(el)) return;
        const plan = guardRef.current.canAutoTrigger();
        if (!plan.allowed) {
          setPhase("paused");
          return;
        }
        scheduleFetch(plan.waitMs);
      },
      { rootMargin: "0px 0px 40px 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [canLoad, loading, phase, scheduleFetch]);

  const active = phase === "waiting" || loading;

  // Keep skeleton placeholders within the viewport and prevent scrolling past them while loading.
  useEffect(() => {
    if (!active) return;
    const scroller = scrollRef?.current;
    const box = skeletonBox.current;
    if (!scroller || !box) return;

    scroller.classList.add("overscroll-y-none");

    const maxAllowedScroll = () => {
      const sRect = scroller.getBoundingClientRect();
      const bRect = box.getBoundingClientRect();
      const boxBottomInContent = scroller.scrollTop + (bRect.bottom - sRect.top) + NAV_CLEARANCE_PX;
      const limit = boxBottomInContent - scroller.clientHeight;
      return Math.max(0, Math.min(scroller.scrollHeight - scroller.clientHeight, limit));
    };

    // If the user hit the very bottom before skeletons mounted, nudge slightly
    // so the top skeleton rows are immediately visible inside the viewport.
    const sRect = scroller.getBoundingClientRect();
    const bRect = box.getBoundingClientRect();
    if (bRect.top >= sRect.bottom - NAV_CLEARANCE_PX - 24) {
      const nudge = Math.min(maxAllowedScroll(), scroller.scrollTop + ROW_HEIGHT_PX * 2);
      if (nudge > scroller.scrollTop) {
        scroller.scrollTo({ top: nudge, behavior: "smooth" });
      }
    }

    const clampScroll = () => {
      const max = maxAllowedScroll();
      if (scroller.scrollTop > max) scroller.scrollTo({ top: max });
    };

    const onWheel = (e: WheelEvent) => {
      if (e.deltaY > 0 && scroller.scrollTop >= maxAllowedScroll() - 1) {
        e.preventDefault();
      }
    };

    let lastTouchY = 0;
    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length) lastTouchY = e.touches[0].clientY;
    };
    const onTouchMove = (e: TouchEvent) => {
      if (!e.touches.length) return;
      const y = e.touches[0].clientY;
      const pullingDownList = y < lastTouchY;
      lastTouchY = y;
      if (pullingDownList && scroller.scrollTop >= maxAllowedScroll() - 1) {
        e.preventDefault();
      }
    };

    scroller.addEventListener("scroll", clampScroll, { passive: true });
    scroller.addEventListener("wheel", onWheel, { passive: false });
    scroller.addEventListener("touchstart", onTouchStart, { passive: true });
    scroller.addEventListener("touchmove", onTouchMove, { passive: false });

    return () => {
      scroller.classList.remove("overscroll-y-none");
      scroller.removeEventListener("scroll", clampScroll);
      scroller.removeEventListener("wheel", onWheel);
      scroller.removeEventListener("touchstart", onTouchStart);
      scroller.removeEventListener("touchmove", onTouchMove);
    };
  }, [active, scrollRef, skeletonCount]);

  const handleManualLoad = () => {
    if (!canLoad || active) return;
    const plan = guardRef.current.canManualTrigger();
    if (!plan.allowed) {
      scheduleFetch(Math.max(PAGINATION_DELAY_MS, plan.waitMs));
      return;
    }
    scheduleFetch(PAGINATION_DELAY_MS);
  };

  return (
    <>
      {canLoad ? <div ref={sentinel} className="h-px" /> : null}
      {active ? (
        <div
          ref={skeletonBox}
          role="status"
          aria-live="polite"
          aria-label="Loading next page"
          className="px-4"
        >
          <SkeletonRows count={skeletonCount} />
        </div>
      ) : canLoad ? (
        <LoadMoreControl paused={phase === "paused"} onClick={handleManualLoad} />
      ) : null}
    </>
  );
}
