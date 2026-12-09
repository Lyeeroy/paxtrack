"use client";

import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { initAuth } from "@/lib/auth";
import {
  clearPendingHistoryBack,
  clonePreviewForHistory,
  createPendingHistoryBack,
  requestHistoryBack,
  type DetailHistoryState,
} from "@/lib/detail-history";
import { checkNotifications, notificationsEnabled, registerPeriodic } from "@/lib/notify";
import { refreshStale } from "@/lib/refresh";
import { snapIndex, snapJump } from "@/lib/snap";
import { discardPreview, getSnapshot, getStoreEpoch, initStore, removeItem, useStore } from "@/lib/store";
import { startAutoSync } from "@/lib/sync";
import { haptic, showToast } from "@/lib/toast";
import type { Item } from "@/lib/types";
import { Toaster } from "@/components/ui/toast";
import Detail from "./Detail";
import History from "./History";
import Library from "./Library";
import NavCapsule from "./NavCapsule";
import Search from "./Search";
import Settings from "./Settings";
import Upcoming from "./Upcoming";
import { IconCalendar, IconHistory, IconLibrary, IconSearch, IconSettings } from "./ui";

const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

const MemoLibrary = memo(Library);
const MemoUpcoming = memo(Upcoming);
const MemoSearch = memo(Search);
const MemoHistory = memo(History);
const MemoSettings = memo(Settings);

const TABS = [
  { id: "library", label: "Library", Icon: IconLibrary },
  { id: "upcoming", label: "Upcoming", Icon: IconCalendar },
  { id: "search", label: "Search", Icon: IconSearch },
  { id: "history", label: "History", Icon: IconHistory },
  { id: "settings", label: "Settings", Icon: IconSettings },
] as const;
type Tab = (typeof TABS)[number]["id"];

function LoadingScreen({ ready }: { ready: boolean }) {
  const [gone, setGone] = useState(false);

  // Fallback dismissal if onAnimationEnd does not fire (e.g. background tab).
  useEffect(() => {
    if (!ready || gone) return;
    const id = window.setTimeout(() => setGone(true), 240);
    return () => window.clearTimeout(id);
  }, [ready, gone]);

  if (gone) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className={`splash absolute inset-0 z-[60] flex items-center justify-center bg-black ${ready ? "pointer-events-none splash-leave" : ""}`}
      onAnimationEnd={(e) => {
        if (e.target === e.currentTarget && ready) setGone(true);
      }}
    >
      {/* Paths mirror src/app/icon.svg; pathLength=100 normalises the draw. */}
      <svg viewBox="0 0 64 64" width={80} height={80} aria-hidden="true">
        <g
          className="text-white"
          fill="none"
          stroke="currentColor"
          strokeWidth={3.5}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path className="splash-edge splash-edge-a" pathLength={100} d="M32 16 L46.8 24 L46.8 40 L32 48 L17.2 40 L17.2 24 Z" />
          <path className="splash-edge splash-edge-b" pathLength={100} d="M32 32 L17.2 24 M32 32 L46.8 24 M32 32 L32 48" />
        </g>
      </svg>
      <span className="sr-only">Loading…</span>
    </div>
  );
}

export default function App() {
  const { items, eps, ready } = useStore();
  const [tab, setTab] = useState<Tab>("library");
  const [settledTab, setSettledTab] = useState<Tab>("library");
  const tabRef = useRef<Tab>("library");
  // Pages stay mounted once visited, so a swipe never reveals an empty page and
  // returning to a tab keeps its local state and scroll position. The page being
  // approached is mounted before it becomes visible (see onPagerScroll).
  const [mounted, setMounted] = useState<Tab[]>(["library"]);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [previewItem, setPreviewItem] = useState<Item | null>(null);
  const [infoOpen, setInfoOpen] = useState(false);
  const pager = useRef<HTMLDivElement | null>(null);
  const shellRef = useRef<HTMLDivElement | null>(null);
  const libraryScroll = useRef<HTMLDivElement | null>(null);
  const upcomingScroll = useRef<HTMLDivElement | null>(null);
  const searchScroll = useRef<HTMLDivElement | null>(null);
  const historyScroll = useRef<HTMLDivElement | null>(null);
  const settingsScroll = useRef<HTMLDivElement | null>(null);
  const searchInput = useRef<HTMLInputElement | null>(null);
  const jumping = useRef(false);
  const jumpCleanup = useRef<(() => void) | null>(null);
  const lastScroll = useRef(0);
  const pendingSearchTop = useRef(false);
  const pendingBack = useRef(createPendingHistoryBack());
  const pendingBackTimer = useRef(0);

  useEffect(() => {
    tabRef.current = tab;
  }, [tab]);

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

  // The document itself never scrolls (each tab page owns its own scroller).
  // Mobile browsers (notably iOS Safari) can still pan/scroll window when an
  // input inside a fixed Drawer or portaled Combobox opens the keyboard and
  // leave the shell pushed upward after closing; snap window scroll back to 0.
  // In iOS 26 Safari and WebClips (standalone mode), sync --app-vh and
  // --app-bottom-inset across init, pageshow, and resizes so shells and drawers
  // reach the physical bottom edge while bottom pills stay clear of Safari chrome.
  useIsoLayoutEffect(() => {
    const isAppleStandalone =
      (window.navigator as { standalone?: boolean }).standalone === true;
    const isStandalone =
      isAppleStandalone ||
      window.matchMedia("(display-mode: standalone)").matches ||
      window.matchMedia("(display-mode: fullscreen)").matches;

    const root = document.documentElement;
    if (isStandalone) {
      root.dataset.standalone = "true";
    }

    const isIOSWebKit =
      typeof CSS !== "undefined" &&
      CSS.supports?.("-webkit-touch-callout", "none");

    const resetWindowScroll = () => {
      if (window.scrollX !== 0 || window.scrollY !== 0) {
        window.scrollTo({ left: 0, top: 0, behavior: "auto" });
      }
    };

    const measureIOSViewport = () => {
      const lvhProbe = document.createElement("div");
      lvhProbe.style.cssText =
        "position:fixed;top:0;left:0;width:0;height:100lvh;max-height:none;padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px);visibility:hidden;pointer-events:none";
      const dvhProbe = document.createElement("div");
      dvhProbe.style.cssText =
        "position:fixed;top:0;left:0;width:0;height:100dvh;max-height:none;visibility:hidden;pointer-events:none";
      const fixedProbe = document.createElement("div");
      fixedProbe.style.cssText =
        "position:fixed;inset:0;visibility:hidden;pointer-events:none";
      document.body.append(lvhProbe, dvhProbe, fixedProbe);
      const topStyle = getComputedStyle(lvhProbe);
      const safeTop = Number.parseFloat(topStyle.paddingTop) || 0;
      const safeBottom = Number.parseFloat(topStyle.paddingBottom) || 0;
      const lvh = lvhProbe.offsetHeight;
      const dvh = dvhProbe.offsetHeight;
      const fixedBottom = fixedProbe.getBoundingClientRect().bottom;
      lvhProbe.remove();
      dvhProbe.remove();
      fixedProbe.remove();
      return { safeTop, safeBottom, lvh, dvh, fixedBottom };
    };

    const getPortraitScreenHeight = () => {
      const isPortrait =
        window.matchMedia("(orientation: portrait)").matches &&
        window.screen.height > window.screen.width;
      const vvScale = window.visualViewport?.scale ?? 1;
      if (!isPortrait || vvScale > 1.02 || window.screen.width <= 0) return 0;
      if (Math.abs(window.innerWidth - window.screen.width) <= 2) {
        return window.screen.height;
      }
      if (window.screen.width <= 500 && window.innerWidth > 0) {
        return Math.round(
          window.screen.height * (window.innerWidth / window.screen.width),
        );
      }
      return 0;
    };

    const syncShell = () => {
      resetWindowScroll();
      const shell = shellRef.current;
      if (!shell) return;
      const active = document.activeElement;
      if (
        active instanceof HTMLInputElement ||
        active instanceof HTMLTextAreaElement ||
        active instanceof HTMLSelectElement
      ) {
        return;
      }

      if (!isStandalone) {
        if (!isIOSWebKit) return;
        const { safeTop, safeBottom, lvh, dvh, fixedBottom } = measureIOSViewport();
        const screenPortraitHeight = getPortraitScreenHeight();

        // Safari 26 reports safe-area-inset-top = 0 in browser mode (the layout
        // viewport starts below the status bar), so do not gate on safeTop: always
        // extend the shell to the full screen height so content paints behind the
        // floating bottom bar, like a normal scrolling page does.
        {
          const fullHeight = Math.max(lvh, dvh, screenPortraitHeight);
          const visibleCandidates = [
            dvh,
            window.innerHeight,
            window.visualViewport?.height ?? 0,
            fixedBottom,
          ].filter((h) => Number.isFinite(h) && h > 0);
          const visibleHeight = visibleCandidates.length
            ? Math.min(...visibleCandidates)
            : fullHeight;
          const bottomChrome =
            fullHeight > 0 ? Math.max(0, fullHeight - visibleHeight) : 0;

          if (fullHeight > 0) {
            root.style.setProperty("--app-vh", `${fullHeight}px`);
          } else {
            root.style.removeProperty("--app-vh");
          }

          if (bottomChrome > 1 && bottomChrome < 200) {
            root.style.setProperty(
              "--app-bottom-inset",
              `${Math.max(safeBottom, Math.ceil(bottomChrome))}px`,
            );
          } else if (bottomChrome <= 1) {
            root.style.setProperty("--app-bottom-inset", "env(safe-area-inset-bottom)");
          }
        }
        return;
      }

      // Clear any previous pixel fallback first so CSS 100lvh/100vh can settle
      // naturally (e.g. after rotation or resize).
      root.style.removeProperty("--app-bottom-inset");
      if (root.style.getPropertyValue("--app-vh")) {
        root.style.removeProperty("--app-vh");
      }

      const rect = shell.getBoundingClientRect();
      const viewportHeight = Math.max(
        window.innerHeight,
        window.visualViewport?.height ?? 0,
      );
      const screenPortraitHeight = isAppleStandalone ? getPortraitScreenHeight() : 0;
      const isFullWidthPortrait = screenPortraitHeight > 0;
      const targetHeight = isFullWidthPortrait
        ? Math.max(viewportHeight, screenPortraitHeight)
        : viewportHeight;

      if (rect.height < targetHeight - 1 || rect.top !== 0) {
        // Trigger a synchronous reflow first so WebKit picks up settled cover
        // safe-area insets without hiding the UI.
        shell.style.minHeight = `${targetHeight}px`;
        void shell.offsetHeight;
        shell.style.minHeight = "";

        const settledRect = shell.getBoundingClientRect();
        if (isFullWidthPortrait && settledRect.height < targetHeight - 1) {
          root.style.setProperty("--app-vh", `${targetHeight}px`);
        }
      }
    };

    // TEMP diagnostic for the iOS 26 bottom-gap bug: open the app with ?vpdebug.
    if (new URLSearchParams(window.location.search).has("vpdebug")) {
      const box = document.createElement("pre");
      box.style.cssText =
        "position:absolute;top:60px;left:8px;z-index:9999;margin:0;padding:6px;font:11px/1.3 monospace;color:#0f0;background:rgba(0,0,0,.85);pointer-events:none;white-space:pre";
      document.body.append(box);
      // Red bar pinned to the very bottom of the shell: shows where the shell really ends.
      const edge = document.createElement("div");
      edge.style.cssText =
        "position:absolute;left:0;right:0;bottom:0;height:6px;background:red;z-index:9999;pointer-events:none";
      shellRef.current?.append(edge);
      const report = () => {
        const m = isIOSWebKit ? measureIOSViewport() : null;
        const cs = getComputedStyle(root);
        const shellRect = shellRef.current?.getBoundingClientRect();
        box.textContent = [
          `ios=${isIOSWebKit} standalone=${isStandalone}`,
          `inner=${window.innerWidth}x${window.innerHeight}`,
          `vv=${window.visualViewport?.height.toFixed(1)} scale=${window.visualViewport?.scale}`,
          `screen=${window.screen.width}x${window.screen.height}`,
          `lvh=${m?.lvh} dvh=${m?.dvh} fixedBottom=${m?.fixedBottom}`,
          `safeTop=${m?.safeTop} safeBottom=${m?.safeBottom}`,
          `--app-vh=${cs.getPropertyValue("--app-vh")}`,
          `--app-bottom-inset=${cs.getPropertyValue("--app-bottom-inset")}`,
          `shell top=${shellRect?.top} h=${shellRect?.height}`,
          `body h=${document.body.offsetHeight} docEl h=${root.clientHeight}`,
          `scrollY=${window.scrollY}`,
        ].join("\n");
      };
      report();
      window.setInterval(report, 1000);
    }

    syncShell();
    const raf = window.requestAnimationFrame(syncShell);
    const t1 = window.setTimeout(syncShell, 150);
    const t2 = window.setTimeout(syncShell, 450);
    let focusRaf = 0;
    let focusT1 = 0;
    let focusT2 = 0;

    const onFocusOut = () => {
      window.cancelAnimationFrame(focusRaf);
      window.clearTimeout(focusT1);
      window.clearTimeout(focusT2);
      focusRaf = window.requestAnimationFrame(syncShell);
      focusT1 = window.setTimeout(syncShell, 180);
      focusT2 = window.setTimeout(syncShell, 400);
    };
    window.addEventListener("scroll", resetWindowScroll, { passive: true });
    window.addEventListener("pageshow", syncShell);
    window.addEventListener("resize", syncShell);
    document.addEventListener("focusout", onFocusOut, true);
    const vv = window.visualViewport;
    vv?.addEventListener("resize", syncShell);
    vv?.addEventListener("scroll", resetWindowScroll);
    return () => {
      window.cancelAnimationFrame(raf);
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.cancelAnimationFrame(focusRaf);
      window.clearTimeout(focusT1);
      window.clearTimeout(focusT2);
      window.removeEventListener("scroll", resetWindowScroll);
      window.removeEventListener("pageshow", syncShell);
      window.removeEventListener("resize", syncShell);
      document.removeEventListener("focusout", onFocusOut, true);
      vv?.removeEventListener("resize", syncShell);
      vv?.removeEventListener("scroll", resetWindowScroll);
    };
  }, []);

  // ---- detail view lives on the history stack so system back / edge swipe closes it
  const schedulePendingClear = useCallback(() => {
    window.clearTimeout(pendingBackTimer.current);
    pendingBackTimer.current = window.setTimeout(() => {
      clearPendingHistoryBack(pendingBack.current);
    }, 600);
  }, []);

  const open = useCallback((id: string, preview?: Item) => {
    window.clearTimeout(pendingBackTimer.current);
    clearPendingHistoryBack(pendingBack.current);
    window.history.pushState({ detail: id, preview: clonePreviewForHistory(preview) }, "");
    setDetailId(id);
    setPreviewItem(preview ?? null);
    setInfoOpen(false);
  }, []);
  // The info drawer is a history entry too: the first system back closes the
  // drawer, the second closes the detail view. The Drawer requests dismissal on
  // the same tick; no parent timer to drift out of sync with the animation.
  const openInfo = useCallback(() => {
    if (!detailId || infoOpen) return;
    window.clearTimeout(pendingBackTimer.current);
    clearPendingHistoryBack(pendingBack.current);
    window.history.pushState(
      { detail: detailId, preview: clonePreviewForHistory(previewItem ?? undefined), info: true },
      "",
    );
    setInfoOpen(true);
  }, [detailId, previewItem, infoOpen]);
  const closeInfo = useCallback(() => {
    // Close the sheet on this tick: waiting for `popstate` to flip `open` can
    // let Base UI settle the sheet back before its exit animation runs.
    setInfoOpen(false);
    const state = window.history.state as DetailHistoryState | null;
    if (requestHistoryBack(pendingBack.current, "info", state)) {
      schedulePendingClear();
      window.history.back();
    }
  }, [schedulePendingClear]);
  const close = useCallback(() => {
    if (infoOpen) {
      closeInfo();
      return;
    }
    if (detailId) discardPreview(detailId);
    // Clear detail state on this tick (matching closeInfo) so exiting does not
    // stall waiting for `history.back()` -> `popstate`.
    setDetailId(null);
    setPreviewItem(null);
    const state = window.history.state as DetailHistoryState | null;
    if (requestHistoryBack(pendingBack.current, "detail", state)) {
      schedulePendingClear();
      window.history.back();
    }
  }, [detailId, infoOpen, closeInfo, schedulePendingClear]);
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
      window.clearTimeout(pendingBackTimer.current);
      clearPendingHistoryBack(pendingBack.current);
      const state = window.history.state as DetailHistoryState | null;
      setDetailId(state?.detail ?? null);
      setPreviewItem(state?.preview ?? null);
      setInfoOpen(!!state?.info);
    };
    const onPageHide = () => {
      window.clearTimeout(pendingBackTimer.current);
      clearPendingHistoryBack(pendingBack.current);
    };
    window.addEventListener("popstate", onPop);
    window.addEventListener("pagehide", onPageHide);
    return () => {
      window.clearTimeout(pendingBackTimer.current);
      window.removeEventListener("popstate", onPop);
      window.removeEventListener("pagehide", onPageHide);
    };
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

  // Pre-mount immediate neighbors once settled so swiping into an adjacent
  // tab never mounts a component mid-gesture (keeps 60/120 fps on the swipe).
  useEffect(() => {
    if (!ready) return;
    const idx = TABS.findIndex((t) => t.id === settledTab);
    if (idx < 0) return;
    const neighbors = [TABS[idx - 1]?.id, TABS[idx + 1]?.id].filter((id): id is Tab => !!id);
    if (!neighbors.length) return;
    const t = window.setTimeout(() => mountPages(neighbors), 150);
    return () => window.clearTimeout(t);
  }, [ready, settledTab, mountPages]);

  const scrollToPage = useCallback((index: number) => {
    const vp = pager.current;
    if (!vp || vp.clientWidth <= 0) return;
    // A second nav tap during a smooth jump must not leave the first jump's
    // scrollend listener behind to restore snap-stop mid-animation.
    jumpCleanup.current?.();
    jumping.current = true;
    let settled = false;
    const cleanup = snapJump(vp, "[data-snap-page]", index * vp.clientWidth, () => {
      settled = true;
      jumping.current = false;
      jumpCleanup.current = null;
      vp.style.scrollSnapType = "";
      setSettledTab(TABS[index].id);
    });
    if (!settled) jumpCleanup.current = cleanup;
  }, []);

  const setSearchScroll = useCallback((el: HTMLDivElement | null) => {
    searchScroll.current = el;
    if (el && pendingSearchTop.current) {
      el.scrollTo({ top: 0 });
      pendingSearchTop.current = false;
    }
  }, []);

  // The Search nav button is the "menu" shortcut: every tap returns to the
  // top, regardless of what the pager's scroll handlers currently report as
  // the active tab. Focus stays on re-tap only, and must be in the click
  // handler so mobile treats it as a user gesture.
  const scrollSearchTop = useCallback(() => {
    const el = searchScroll.current;
    if (el) el.scrollTo({ top: 0 });
    else pendingSearchTop.current = true;
  }, []);

  const selectTab = useCallback(
    (id: Tab) => {
      if (id === "search") {
        scrollSearchTop();
        if (id === tabRef.current) searchInput.current?.focus();
      }
      if (id === tabRef.current) return;
      const current = Math.max(0, TABS.findIndex((t) => t.id === tabRef.current));
      const index = TABS.findIndex((t) => t.id === id);
      // Mount every page the smooth scroll passes so a long jump never flies
      // past a blank page.
      mountPages(TABS.slice(Math.min(current, index), Math.max(current, index) + 1).map((t) => t.id));
      tabRef.current = id;
      setTab(id);
      scrollToPage(index);
    },
    [mountPages, scrollSearchTop, scrollToPage],
  );

  const goSearch = useCallback(() => selectTab("search"), [selectTab]);

  // The browser owns the gesture, so all this needs is the current page for the
  // nav pill plus an early mount of the page the finger is heading toward.
  const onPagerScroll = () => {
    const vp = pager.current;
    if (!vp || vp.clientWidth <= 0) return;
    const index = snapIndex(vp, TABS.length);
    const dir = vp.scrollLeft > lastScroll.current ? 1 : vp.scrollLeft < lastScroll.current ? -1 : 0;
    lastScroll.current = vp.scrollLeft;
    const ahead = dir === 0 ? undefined : TABS[index + dir]?.id;
    mountPages(ahead ? [TABS[index].id, ahead] : [TABS[index].id]);
    if (jumping.current) return;
    const id = TABS[index].id;
    if (id !== tabRef.current) {
      tabRef.current = id;
      setTab(id);
    }
  };

  // Keep the pager purely native on the compositor (no non-passive touchmove on
  // the pager itself). Only cancel in-flight animations on touchstart, sync
  // settled state on scrollend, and keep scrollLeft aligned on resize.
  useEffect(() => {
    const vp = pager.current;
    if (!ready || !vp) return;

    const onStart = () => {
      if (jumping.current) jumpCleanup.current?.();
    };
    const onScrollEnd = () => {
      if (jumping.current || vp.clientWidth <= 0) return;
      const index = Math.max(0, Math.min(TABS.length - 1, Math.round(vp.scrollLeft / vp.clientWidth)));
      const id = TABS[index].id;
      tabRef.current = id;
      setTab(id);
      setSettledTab(id);
    };
    const ro = new ResizeObserver(() => {
      if (jumping.current || vp.clientWidth <= 0) return;
      const index = Math.max(0, TABS.findIndex((t) => t.id === tabRef.current));
      const targetLeft = index * vp.clientWidth;
      if (Math.abs(vp.scrollLeft - targetLeft) > 1) {
        vp.scrollLeft = targetLeft;
        lastScroll.current = targetLeft;
      }
    });
    ro.observe(vp);
    vp.addEventListener("touchstart", onStart, { passive: true });
    vp.addEventListener("scrollend", onScrollEnd);
    return () => {
      ro.disconnect();
      vp.removeEventListener("touchstart", onStart);
      vp.removeEventListener("scrollend", onScrollEnd);
      vp.style.scrollSnapType = "";
    };
  }, [ready]);

  const scrollRefs: Record<Tab, RefObject<HTMLDivElement | null>> = {
    library: libraryScroll,
    upcoming: upcomingScroll,
    search: searchScroll,
    history: historyScroll,
    settings: settingsScroll,
  };

  return (
    <div ref={shellRef} className="app-shell">
      <LoadingScreen ready={ready} />
      <main
        className="mx-auto h-full max-w-xl"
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
                aria-hidden={settledTab !== id}
                inert={settledTab !== id}
              >
                <div
                  ref={id === "search" ? setSearchScroll : scrollRefs[id]}
                  className="no-scrollbar h-full overflow-y-auto overscroll-y-contain pb-[calc(var(--app-bottom-inset,env(safe-area-inset-bottom))+114px)]"
                  style={{ touchAction: "pan-x pan-y" }}
                >
                  {mounted.includes(id) ? (
                    id === "library" ? (
                      <MemoLibrary items={items} eps={eps} onOpen={open} goSearch={goSearch} scrollRef={libraryScroll} />
                    ) : id === "upcoming" ? (
                      <MemoUpcoming items={items} eps={eps} onOpen={open} />
                    ) : id === "search" ? (
                      <MemoSearch
                        items={items}
                        onOpen={open}
                        inputRef={searchInput}
                        scrollRef={searchScroll}
                      />
                    ) : id === "history" ? (
                      <MemoHistory items={items} eps={eps} onOpen={open} scrollRef={historyScroll} />
                    ) : (
                      <MemoSettings />
                    )
                  ) : null}
                </div>
              </section>
            ))}
          </div>
        )}
      </main>

      <NavCapsule
        data-main-nav=""
        items={TABS}
        value={tab}
        onNavigate={selectTab}
        label="Main"
        aria-hidden={!!detail}
        inert={!!detail}
        className="pointer-events-none absolute inset-x-0 bottom-0 z-30 flex justify-center px-3 pb-[calc(var(--app-bottom-inset,env(safe-area-inset-bottom))+20px)]"
      />

      {detail ? (
        <Detail
          key={detail.id}
          item={detail}
          data={eps[detail.id]}
          items={items}
          infoOpen={infoOpen}
          onOpenInfo={openInfo}
          onCloseInfo={closeInfo}
          onOpen={open}
          onClose={close}
          onUntrack={untrack}
        />
      ) : null}
      <Toaster />
    </div>
  );
}
