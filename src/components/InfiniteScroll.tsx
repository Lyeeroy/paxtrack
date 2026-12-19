"use client";

import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { createPaginationGuard, MAX_CONSECUTIVE_FAILURES, PAGINATION_DELAY_MS } from "@/lib/pagination-guard";
import { LoadMoreControl, SkeletonRows } from "./ui";

export type LoadMoreOutcome = { ok: boolean; retryAfterMs?: number } | void;

const ROW_HEIGHT_PX = 85;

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
 * Loads the next page when the user approaches the bottom of the list:
 * - Shows viewport-bounded skeleton placeholders instead of a spinner
 * - Waits a brief delay before fetching and throttles / backs off requests
 * - Never calls scrollTo or cancels user wheel/touch scrolling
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
      { rootMargin: "0px 0px 240px 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [canLoad, loading, phase, scheduleFetch]);

  const active = phase === "waiting" || loading;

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
      {canLoad ? <div ref={sentinel} className="h-px [overflow-anchor:none]" /> : null}
      {active ? (
        <div
          role="status"
          aria-live="polite"
          aria-label="Loading next page"
          className="mt-2 px-4 [overflow-anchor:none]"
        >
          <SkeletonRows count={skeletonCount} />
        </div>
      ) : canLoad ? (
        <LoadMoreControl
          paused={phase === "paused"}
          onClick={handleManualLoad}
          className="[overflow-anchor:none]"
        />
      ) : null}
    </>
  );
}
