"use client";

import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { initAuth } from "@/lib/auth";
import { checkNotifications, notificationsEnabled, registerPeriodic } from "@/lib/notify";
import { refreshStale } from "@/lib/refresh";
import { discardPreview, getSnapshot, getStoreEpoch, initStore, removeItem, useStore } from "@/lib/store";
import { startAutoSync } from "@/lib/sync";
import { dismissToast, haptic, showToast, useToast } from "@/lib/toast";
import type { Item } from "@/lib/types";
import Detail from "./Detail";
import History from "./History";
import Library from "./Library";
import LoadingScreen from "./LoadingScreen";
import NavCapsule from "./NavCapsule";
import Search from "./Search";
import Settings from "./Settings";
import Upcoming from "./Upcoming";
import { IconCalendar, IconHistory, IconLibrary, IconSearch, IconSettings } from "./ui";

const TABS = [
  { id: "library", label: "Library", Icon: IconLibrary },
  { id: "upcoming", label: "Upcoming", Icon: IconCalendar },
  { id: "search", label: "Search", Icon: IconSearch },
  { id: "history", label: "History", Icon: IconHistory },
  { id: "settings", label: "Settings", Icon: IconSettings },
] as const;
type Tab = (typeof TABS)[number]["id"];

function Toaster() {
  const t = useToast();
  if (!t) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom)+84px)] z-50 flex justify-center px-4">
      <div
        key={t.id}
        role="status"
        aria-live="polite"
        className="anim-up pointer-events-auto flex max-w-sm items-center gap-3 rounded-full border border-line bg-raised py-1 pl-4 pr-1.5 text-[13px] shadow-lg"
      >
        <span className="truncate py-2">{t.msg}</span>
        {t.undo ? (
          <button
            onClick={() => {
              t.undo?.();
              dismissToast();
            }}
            className="h-9 shrink-0 rounded-full px-3 text-[13px] font-medium text-accent active:bg-black"
          >
            Undo
          </button>
        ) : (
          <span className="w-2" />
        )}
      </div>
    </div>
  );
}

export default function App() {
  const { items, eps, ready } = useStore();
  const [tab, setTab] = useState<Tab>("library");
  // Pages stay mounted once visited, so a swipe never reveals an empty page and
  // returning to a tab keeps its local state and scroll position. The page being
  // approached is mounted before it becomes visible (see onPagerScroll).
  const [mounted, setMounted] = useState<Tab[]>(["library"]);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [previewItem, setPreviewItem] = useState<Item | null>(null);
  const [infoOpen, setInfoOpen] = useState(false);
  const pager = useRef<HTMLDivElement | null>(null);
  const libraryScroll = useRef<HTMLDivElement | null>(null);
  const upcomingScroll = useRef<HTMLDivElement | null>(null);
  const searchScroll = useRef<HTMLDivElement | null>(null);
  const historyScroll = useRef<HTMLDivElement | null>(null);
  const settingsScroll = useRef<HTMLDivElement | null>(null);
  const searchInput = useRef<HTMLInputElement | null>(null);
  const jumping = useRef(false);
  const jumpCleanup = useRef<(() => void) | null>(null);
  const lastScroll = useRef(0);
  // Native paging wins when the browser gives the pager the gesture. A swipe
  // that starts with a little vertical drift can get locked to the page's
  // vertical scroller instead; only then does this assist take over.
  const pageAssist = useRef<{
    id: number;
    x: number;
    y: number;
    left: number;
    claimLeft: number;
    claimX: number;
    lastX: number;
    lastT: number;
    vx: number;
    active: boolean;
    eligible: boolean;
  } | null>(null);
  const suppressAssistClick = useRef(0);

  // ---- boot: local DB -> sync -> background refresh -> notifications
  useEffect(() => {
    let alive = true;
    const run = async () => {
      await refreshStale();
      if (!alive) return;
      const epoch = getStoreEpoch();
      const s = getSnapshot();
      void checkNotifications(s.items, s.eps, epoch);
    };
    initStore().then(() => {
      if (!alive) return;
      startAutoSync();
      void initAuth();
      void run();
      if (notificationsEnabled()) void registerPeriodic();
    });
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
    const onVis = () => {
      if (document.visibilityState === "visible" && getSnapshot().ready) void run();
    };
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("online", onVis);
    return () => {
      alive = false;
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("online", onVis);
    };
  }, []);

  // ---- detail view lives on the history stack so system back / edge swipe closes it
  const open = useCallback((id: string, preview?: Item) => {
    window.history.pushState({ detail: id, preview }, "");
    setDetailId(id);
    setPreviewItem(preview ?? null);
    setInfoOpen(false);
  }, []);
  // The info drawer is a history entry too: the first system back closes the
  // drawer, the second closes the detail view. The Drawer requests dismissal on
  // the same tick; no parent timer to drift out of sync with the animation.
  const openInfo = useCallback(() => {
    if (!detailId || infoOpen) return;
    window.history.pushState({ detail: detailId, preview: previewItem, info: true }, "");
    setInfoOpen(true);
  }, [detailId, previewItem, infoOpen]);
  const closeInfo = useCallback(() => {
    if (window.history.state?.info) window.history.back();
    else setInfoOpen(false);
  }, []);
  const close = useCallback(() => {
    if (infoOpen) {
      closeInfo();
      return;
    }
    if (detailId) discardPreview(detailId);
    if (window.history.state?.detail) window.history.back();
    else {
      setDetailId(null);
      setPreviewItem(null);
    }
  }, [detailId, infoOpen, closeInfo]);
  // Tapping the active status removes the title but keeps the detail open as an
  // untracked preview, so another status can add it back without leaving here.
  const untrack = useCallback((item: Item) => {
    // Set the preview before mutating the store: removal drops the item from
    // the snapshot, so without this the auto-close effect would fire first.
    setPreviewItem({ ...item, deleted: false, preview: true, watched: {} });
    removeItem(item.id);
    showToast(`${item.title} removed`);
    haptic(8);
  }, []);
  useEffect(() => {
    const onPop = () => {
      const state = window.history.state as { detail?: string; preview?: Item; info?: boolean } | null;
      setDetailId(state?.detail ?? null);
      setPreviewItem(state?.preview ?? null);
      setInfoOpen(!!state?.info);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const detail = detailId ? items.find((i) => i.id === detailId) ?? (previewItem?.id === detailId ? previewItem : undefined) : undefined;
  useEffect(() => {
    // A detail view must close when its item disappears (for example, when it
    // was deleted on another device).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (detailId && ready && !detail) close();
  }, [detailId, detail, ready, close]);

  // ---- full-width page pager: the browser owns the fling and the snap
  const mountPages = useCallback((ids: Tab[]) => {
    setMounted((prev) => {
      const missing = ids.filter((id) => !prev.includes(id));
      return missing.length ? [...prev, ...missing] : prev;
    });
  }, []);

  const scrollToPage = useCallback((index: number) => {
    const vp = pager.current;
    if (!vp || vp.clientWidth <= 0) return;
    // A second nav tap during a smooth jump must not leave the first jump's
    // scrollend listener behind to restore snap-stop mid-animation.
    jumpCleanup.current?.();
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // snap-stop: always can trap a programmatic jump at the first page; relax
    // it for this scroll and restore it when the scroll ends (as Browse does).
    const pages = Array.from(vp.querySelectorAll<HTMLElement>("[data-snap-page]"));
    pages.forEach((page) => (page.style.scrollSnapStop = "normal"));
    jumping.current = true;
    let done = false;
    let timer = 0;
    const restore = () => {
      if (done) return;
      done = true;
      jumping.current = false;
      jumpCleanup.current = null;
      pages.forEach((page) => (page.style.scrollSnapStop = ""));
      vp.removeEventListener("scrollend", restore);
      window.clearTimeout(timer);
    };
    jumpCleanup.current = restore;
    timer = window.setTimeout(restore, 800);
    vp.addEventListener("scrollend", restore);
    vp.scrollTo({ left: index * vp.clientWidth, behavior: reduced ? "auto" : "smooth" });
    if (reduced) restore();
  }, []);

  const selectTab = (id: Tab) => {
    if (id === tab) {
      // Re-tapping the active Search tab jumps to the input and opens the
      // keyboard. Focus must happen inside the click handler so mobile treats
      // it as a user gesture.
      if (id === "search") {
        searchScroll.current?.scrollTo({ top: 0 });
        searchInput.current?.focus();
      }
      return;
    }
    const current = Math.max(0, TABS.findIndex((t) => t.id === tab));
    const index = TABS.findIndex((t) => t.id === id);
    // Mount every page the smooth scroll passes so a long jump never flies
    // past a blank page.
    mountPages(TABS.slice(Math.min(current, index), Math.max(current, index) + 1).map((t) => t.id));
    setTab(id);
    scrollToPage(index);
  };

  // The browser owns the gesture, so all this needs is the current page for the
  // nav pill plus an early mount of the page the finger is heading toward.
  const onPagerScroll = () => {
    const vp = pager.current;
    if (!vp || vp.clientWidth <= 0) return;
    const index = Math.max(0, Math.min(TABS.length - 1, Math.round(vp.scrollLeft / vp.clientWidth)));
    const dir = vp.scrollLeft > lastScroll.current ? 1 : vp.scrollLeft < lastScroll.current ? -1 : 0;
    lastScroll.current = vp.scrollLeft;
    const ahead = dir === 0 ? undefined : TABS[index + dir]?.id;
    mountPages(ahead ? [TABS[index].id, ahead] : [TABS[index].id]);
    if (jumping.current) return;
    const id = TABS[index].id;
    if (id !== tab) setTab(id);
  };

  // A nested vertical scroller can lock a swipe to the vertical axis before the
  // pager sees it (most often on Search, whose whole page scrolls). Native
  // panning still handles clean horizontal swipes; this listener only rescues a
  // gesture that is clearly horizontal while the pager has not moved at all.
  // It tracks the finger 1:1 and then hands the finish back to native snap —
  // there is no JS momentum or fling.
  useEffect(() => {
    const vp = pager.current;
    if (!ready || !vp) return;

    const ownsHorizontal = (target: EventTarget | null) => {
      const el = target as HTMLElement | null;
      if (!el || !vp.contains(el)) return false;
      // Inputs, swipe rows and Browse already own their horizontal gestures.
      if (el.closest("input, textarea, select, [contenteditable='true'], [data-swipe]")) return false;
      for (let n: HTMLElement | null = el; n && n !== vp; n = n.parentElement) {
        const ox = getComputedStyle(n).overflowX;
        if ((ox === "auto" || ox === "scroll") && n.scrollWidth > n.clientWidth + 1) return false;
      }
      return true;
    };

    const onStart = (e: TouchEvent) => {
      if (e.touches.length !== 1 || !ownsHorizontal(e.target)) {
        pageAssist.current = null;
        return;
      }
      const t = e.touches[0];
      pageAssist.current = {
        id: t.identifier,
        x: t.clientX,
        y: t.clientY,
        left: vp.scrollLeft,
        claimLeft: vp.scrollLeft,
        claimX: t.clientX,
        lastX: t.clientX,
        lastT: e.timeStamp,
        vx: 0,
        active: false,
        eligible: true,
      };
    };

    const onMove = (e: TouchEvent) => {
      const a = pageAssist.current;
      if (!a || e.touches.length !== 1) return;
      const t = e.touches[0];
      if (t.identifier !== a.id) return;
      const dx = t.clientX - a.x;
      const dy = t.clientY - a.y;

      if (!a.active) {
        // The browser is already panning the pager: let it keep the gesture.
        if (Math.abs(vp.scrollLeft - a.left) > 1) {
          a.eligible = false;
          return;
        }
        if (!a.eligible) return;
        // Wait for clear horizontal intent so a vertical scroll or a pull is
        // never stolen. The slop also covers the first few pixels of drift.
        if (Math.abs(dx) < 18 || Math.abs(dx) <= Math.abs(dy) * 1.2) return;
        jumpCleanup.current?.();
        a.active = true;
        vp.style.scrollSnapType = "none";
        a.claimLeft = vp.scrollLeft;
        a.claimX = t.clientX;
        a.lastX = t.clientX;
        a.lastT = e.timeStamp;
      }

      if (e.cancelable) e.preventDefault();
      const dt = Math.max(1, e.timeStamp - a.lastT);
      a.vx = (t.clientX - a.lastX) / dt;
      a.lastX = t.clientX;
      a.lastT = e.timeStamp;
      const max = vp.scrollWidth - vp.clientWidth;
      vp.scrollLeft = Math.max(0, Math.min(max, a.claimLeft - (t.clientX - a.claimX)));
    };

    const finish = (cancelled: boolean) => {
      const a = pageAssist.current;
      pageAssist.current = null;
      if (!a?.active) return;
      vp.style.scrollSnapType = "";
      suppressAssistClick.current = Date.now() + 350;
      const width = vp.clientWidth;
      const from = Math.max(0, Math.min(TABS.length - 1, Math.round(a.left / width)));
      let target = from;
      // Count the pre-claim slop too, so a ~half-page drag still advances.
      const travel = a.lastX - a.x;
      if (Math.abs(travel) > width / 2) target = from + (travel < 0 ? 1 : -1);
      else if (Math.abs(a.vx) > 0.35 && Math.abs(travel) > 12) target = from + (a.vx < 0 ? 1 : -1);
      target = Math.max(0, Math.min(TABS.length - 1, cancelled ? from : target));
      setTab(TABS[target].id);
      scrollToPage(target);
    };

    const onEnd = () => finish(false);
    const onCancel = () => finish(true);
    const onClick = (e: MouseEvent) => {
      if (Date.now() < suppressAssistClick.current) {
        e.preventDefault();
        e.stopPropagation();
      }
    };

    vp.addEventListener("touchstart", onStart, { passive: true });
    vp.addEventListener("touchmove", onMove, { passive: false });
    vp.addEventListener("touchend", onEnd, { passive: true });
    vp.addEventListener("touchcancel", onCancel, { passive: true });
    vp.addEventListener("click", onClick, true);
    return () => {
      vp.removeEventListener("touchstart", onStart);
      vp.removeEventListener("touchmove", onMove);
      vp.removeEventListener("touchend", onEnd);
      vp.removeEventListener("touchcancel", onCancel);
      vp.removeEventListener("click", onClick, true);
      vp.style.scrollSnapType = "";
    };
  }, [ready, scrollToPage]);

  const scrollRefs: Record<Tab, RefObject<HTMLDivElement | null>> = {
    library: libraryScroll,
    upcoming: upcomingScroll,
    search: searchScroll,
    history: historyScroll,
    settings: settingsScroll,
  };

  return (
    <div className="min-h-dvh bg-black">
      <LoadingScreen ready={ready} />
      <main
        className="mx-auto h-dvh max-w-xl"
        aria-hidden={!!detail}
        inert={!!detail}
        style={{ touchAction: "pan-x pan-y" }}
      >
        {!ready ? null : (
          <div
            ref={pager}
            className="no-scrollbar flex h-full snap-x snap-mandatory overflow-x-auto overscroll-x-contain"
            style={{ touchAction: "pan-x pan-y" }}
            onScroll={onPagerScroll}
            role="group"
            aria-label="Pages"
          >
            {TABS.map(({ id, label }) => (
              <section
                key={id}
                data-snap-page
                className="h-full w-full shrink-0 snap-start snap-always"
                aria-label={label}
                aria-hidden={tab !== id}
                inert={tab !== id}
              >
                <div
                  ref={scrollRefs[id]}
                  className="no-scrollbar h-full overflow-y-auto overscroll-y-contain pb-[calc(env(safe-area-inset-bottom)+96px)]"
                  style={{ touchAction: "pan-x pan-y" }}
                >
                  {mounted.includes(id) ? (
                    id === "library" ? (
                      <Library items={items} eps={eps} onOpen={open} goSearch={() => selectTab("search")} />
                    ) : id === "upcoming" ? (
                      <Upcoming items={items} eps={eps} onOpen={open} />
                    ) : id === "search" ? (
                      <Search
                        items={items}
                        onOpen={open}
                        inputRef={searchInput}
                        scrollRef={searchScroll}
                      />
                    ) : id === "history" ? (
                      <History items={items} eps={eps} onOpen={open} />
                    ) : (
                      <Settings />
                    )
                  ) : null}
                </div>
              </section>
            ))}
          </div>
        )}
      </main>

      <NavCapsule
        items={TABS}
        value={tab}
        onNavigate={selectTab}
        label="Main"
        aria-hidden={!!detail}
        inert={!!detail}
        className="pointer-events-none fixed inset-x-0 bottom-0 z-30 flex justify-center px-3 pb-[calc(env(safe-area-inset-bottom)+10px)]"
      />

      {detail ? (
        <Detail
          key={detail.id}
          item={detail}
          data={eps[detail.id]}
          infoOpen={infoOpen}
          onOpenInfo={openInfo}
          onCloseInfo={closeInfo}
          onClose={close}
          onUntrack={untrack}
        />
      ) : null}
      <Toaster />
    </div>
  );
}
