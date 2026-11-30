"use client";

import { useEffect, useRef } from "react";

/**
 * Loads the next page as the end of a list nears the viewport. Place it at the
 * bottom of the content inside the tab's own vertical scroller.
 *
 * Observing against the viewport (rather than `scrollRef`) matters here: the
 * tabs are one horizontally scrolling pager, so this also keeps a page that is
 * off-screen to the side from loading in the background. The `240px` lead
 * gives the next page time to arrive before the user stops at the end.
 */
export default function InfiniteScroll({
  canLoad,
  loading,
  onLoadMore,
}: {
  canLoad: boolean;
  loading: boolean;
  onLoadMore: () => void | Promise<void>;
}) {
  const sentinel = useRef<HTMLDivElement | null>(null);
  const fired = useRef(false);
  const callback = useRef(onLoadMore);
  useEffect(() => {
    callback.current = onLoadMore;
  });

  useEffect(() => {
    if (!canLoad || loading) {
      // A completed load re-arms the sentinel: if the list is still short
      // enough to keep it in view, the next page follows without a gesture.
      fired.current = false;
      return;
    }
    const el = sentinel.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      (entries) => {
        if (fired.current || !entries.some((e) => e.isIntersecting)) return;
        fired.current = true;
        void callback.current();
      },
      { rootMargin: "240px 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [canLoad, loading]);

  return (
    <>
      {canLoad ? <div ref={sentinel} className="h-px" /> : null}
      {loading ? (
        <p role="status" className="py-3 text-center text-xs text-faint sm:hidden">
          Loading more…
        </p>
      ) : null}
    </>
  );
}
