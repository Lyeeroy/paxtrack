"use client";

import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import { quickWatch } from "@/lib/actions";
import { initAuth } from "@/lib/auth";
import { createDetailHistoryController, type DetailInfoPage } from "@/lib/detail-history";
import { useActiveFolderId, useFolders } from "@/lib/folders";
import { filterByFolder } from "@/lib/library-filter";
import { useLibraryPrefs } from "@/lib/library-prefs";
import { checkNotifications, notificationsEnabled, registerPeriodic } from "@/lib/notify";
import { refreshStale } from "@/lib/refresh";
import { snapIndex, snapJump } from "@/lib/snap";
import { formatEp, statsFor } from "@/lib/episodes";
import { discardPreview, getSnapshot, getStoreEpoch, initStore, removeItem, restoreItem, useStore } from "@/lib/store";
import { startAutoSync } from "@/lib/sync";
import { haptic, showToast } from "@/lib/toast";
import type { EpData, Item } from "@/lib/types";
import { Toaster } from "@/components/ui/toast";
import Detail from "./Detail";
import History from "./History";
import Library from "./Library";
import NavCapsule from "./NavCapsule";
import Search from "./Search";
import Settings from "./Settings";
import Upcoming from "./Upcoming";
import { IconCalendar, IconCheck, IconHistory, IconLibrary, IconSearch, IconSettings, Poster } from "./ui";

const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

const MemoLibrary = memo(Library);
const MemoUpcoming = memo(Upcoming);
const MemoSearch = memo(Search);
const MemoHistory = memo(History);
const MemoSettings = memo(Settings);

const TABS = [
  { id: "library", label: "Library", Icon: IconLibrary },
  { id: "upcoming", label: "Upcoming", shortLabel: "Calendar", Icon: IconCalendar },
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
      className={`splash absolute inset-0 z-[60] flex items-center justify-center bg-bg ${ready ? "pointer-events-none splash-leave" : ""}`}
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
  const [miniId, setMiniId] = useState<string | null>(null);
  const miniScrollRef = useRef<HTMLDivElement | null>(null);
  const miniJumping = useRef(false);
  const miniJumpCleanup = useRef<(() => void) | null>(null);
  const { upNextBar } = useLibraryPrefs();
  const [previewItem, setPreviewItem] = useState<Item | null>(null);
  const [infoOpen, setInfoOpen] = useState(false);
  const [infoPage, setInfoPageState] = useState<DetailInfoPage>("info");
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

  const syncTouchActionsRef = useRef<(() => void) | null>(null);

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

    let touchActive = false;
    const resetWindowScroll = () => {
      if (window.scrollX !== 0 || window.scrollY !== 0) {
        window.scrollTo({ left: 0, top: 0, behavior: "instant" });
      }
    };
    const onWindowScroll = () => {
      // Never snap window.scrollTo(0, 0) mid-touch: fighting Safari's active
      // pan gesture causes rapid multi-pixel vertical bouncing.
      if (touchActive) return;
      resetWindowScroll();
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
      if (!touchActive) resetWindowScroll();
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
        const { safeBottom, lvh, dvh, fixedBottom } = measureIOSViewport();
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
        syncTouchActionsRef.current?.();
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
    window.addEventListener("scroll", onWindowScroll, { passive: true });
    window.addEventListener("pageshow", syncShell);
    window.addEventListener("resize", syncShell);
    document.addEventListener("focusout", onFocusOut, true);
    const vv = window.visualViewport;
    vv?.addEventListener("resize", syncShell);
    vv?.addEventListener("scroll", onWindowScroll);

    // In iOS Safari browser mode, html/body remain overflow:visible at 100lvh so
    // the shell reaches behind Safari's floating bottom bar. Because 100lvh is
    // taller than innerHeight, Safari will chain vertical drags from short tabs
    // or scroll boundaries straight onto `window`, which then fights
    // resetWindowScroll() with rapid pixel bouncing. Block document panning on
    // vertical drags that have no inner vertical scroller able to consume them.
    let cleanupTouchGuard: (() => void) | undefined;
    if (!isStandalone && isIOSWebKit) {
      type GuardTouch = {
        id: number;
        x: number;
        y: number;
        axis: "x" | "y" | null;
        canScrollUp: boolean;
        canScrollDown: boolean;
      };
      let guardTouch: GuardTouch | null = null;
      let resetRaf = 0;

      const findTouch = (list: TouchList, id: number) => {
        for (let i = 0; i < list.length; i++) {
          if (list[i].identifier === id) return list[i];
        }
        return null;
      };

      const onDocTouchStart = (e: TouchEvent) => {
        touchActive = e.touches.length > 0;
        if (e.touches.length !== 1) {
          guardTouch = null;
          return;
        }
        const target = e.target;
        if (
          target instanceof Element &&
          target.closest('[data-slot="drawer-popup"], [data-gallery-lightbox], textarea, select, [contenteditable="true"]')
        ) {
          guardTouch = null;
          return;
        }
        let canScrollUp = false;
        let canScrollDown = false;
        let cur: Element | null = target instanceof Element ? target : null;
        while (cur && cur !== document.body && cur !== document.documentElement) {
          if (cur instanceof HTMLElement && cur.scrollHeight > cur.clientHeight + 1) {
            const oy = getComputedStyle(cur).overflowY;
            if (oy === "auto" || oy === "scroll") {
              if (cur.scrollTop > 1) canScrollUp = true;
              if (cur.scrollTop + cur.clientHeight < cur.scrollHeight - 1) canScrollDown = true;
              if (canScrollUp && canScrollDown) break;
            }
          }
          cur = cur.parentElement;
        }
        const t = e.touches[0];
        guardTouch = {
          id: t.identifier,
          x: t.clientX,
          y: t.clientY,
          axis: null,
          canScrollUp,
          canScrollDown,
        };
      };

      const onDocTouchMove = (e: TouchEvent) => {
        const g = guardTouch;
        if (!g || e.touches.length !== 1) return;
        const t = findTouch(e.touches, g.id);
        if (!t) return;
        const dx = t.clientX - g.x;
        const dy = t.clientY - g.y;
        if (g.axis === null) {
          if (Math.abs(dx) < 4 && Math.abs(dy) < 4) return;
          if (Math.abs(dx) >= Math.abs(dy)) {
            g.axis = "x";
            return;
          }
          if (Math.abs(dy) >= 6 && Math.abs(dy) > Math.abs(dx) * 1.25) {
            g.axis = "y";
          } else {
            return;
          }
        }
        if (g.axis !== "y") return;
        if ((dy > 0 && !g.canScrollUp) || (dy < 0 && !g.canScrollDown)) {
          if (e.cancelable) e.preventDefault();
        }
      };

      const onDocTouchEnd = (e: TouchEvent) => {
        touchActive = e.touches.length > 0;
        if (!touchActive) {
          guardTouch = null;
          const active = document.activeElement;
          const typing =
            active instanceof HTMLInputElement ||
            active instanceof HTMLTextAreaElement ||
            active instanceof HTMLSelectElement;
          if (!typing && (window.scrollX !== 0 || window.scrollY !== 0)) {
            window.cancelAnimationFrame(resetRaf);
            resetRaf = window.requestAnimationFrame(resetWindowScroll);
          }
        }
      };

      document.addEventListener("touchstart", onDocTouchStart, { passive: true });
      document.addEventListener("touchmove", onDocTouchMove, { passive: false });
      document.addEventListener("touchend", onDocTouchEnd, { passive: true });
      document.addEventListener("touchcancel", onDocTouchEnd, { passive: true });
      cleanupTouchGuard = () => {
        window.cancelAnimationFrame(resetRaf);
        document.removeEventListener("touchstart", onDocTouchStart);
        document.removeEventListener("touchmove", onDocTouchMove);
        document.removeEventListener("touchend", onDocTouchEnd);
        document.removeEventListener("touchcancel", onDocTouchEnd);
      };
    }

    return () => {
      window.cancelAnimationFrame(raf);
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.cancelAnimationFrame(focusRaf);
      window.clearTimeout(focusT1);
      window.clearTimeout(focusT2);
      window.removeEventListener("scroll", onWindowScroll);
      window.removeEventListener("pageshow", syncShell);
      window.removeEventListener("resize", syncShell);
      document.removeEventListener("focusout", onFocusOut, true);
      vv?.removeEventListener("resize", syncShell);
      vv?.removeEventListener("scroll", onWindowScroll);
      cleanupTouchGuard?.();
    };
  }, []);

  // In iOS Safari browser mode, set touch-action: pan-x on tab scrollers that
  // do not overflow vertically so Safari's compositor cannot initiate a window
  // scroll on short screens like Library while keeping horizontal tab swipes native.
  useEffect(() => {
    if (!ready) return;
    const isAppleStandalone =
      (window.navigator as { standalone?: boolean }).standalone === true;
    const isStandalone =
      isAppleStandalone ||
      window.matchMedia("(display-mode: standalone)").matches ||
      window.matchMedia("(display-mode: fullscreen)").matches;
    const isIOSWebKit =
      typeof CSS !== "undefined" &&
      CSS.supports?.("-webkit-touch-callout", "none");
    if (isStandalone || !isIOSWebKit) return;

    const scrollers = [
      libraryScroll.current,
      upcomingScroll.current,
      searchScroll.current,
      historyScroll.current,
      settingsScroll.current,
    ].filter((el): el is HTMLDivElement => !!el);

    const syncEl = (el: HTMLDivElement) => {
      const canScrollY = el.scrollHeight > el.clientHeight + 1;
      el.style.touchAction = canScrollY ? "" : "pan-x";
    };
    const syncAll = () => {
      for (const el of scrollers) syncEl(el);
    };
    syncTouchActionsRef.current = syncAll;

    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const scroller = scrollers.find(
          (el) => el === entry.target || el.firstElementChild === entry.target,
        );
        if (scroller) syncEl(scroller);
      }
    });

    for (const el of scrollers) {
      syncEl(el);
      ro.observe(el);
      if (el.firstElementChild) ro.observe(el.firstElementChild);
    }

    return () => {
      if (syncTouchActionsRef.current === syncAll) syncTouchActionsRef.current = null;
      ro.disconnect();
      for (const el of scrollers) el.style.touchAction = "";
    };
  }, [ready, mounted]);

  // ---- detail view lives on the history stack so system back / edge swipe closes it
  const historyCtrlRef = useRef<ReturnType<typeof createDetailHistoryController> | null>(null);

  useEffect(() => {
    const ctrl = createDetailHistoryController(
      {
        getState: () => window.history.state,
        pushState: (st) => window.history.pushState(st, ""),
        replaceState: (st) => window.history.replaceState(st, ""),
        go: (delta) => {
          if (delta === -1) window.history.back();
          else if (delta !== 0) window.history.go(delta);
        },
      },
      (snap) => {
        setDetailId(snap.detailId);
        setPreviewItem(snap.previewItem);
        setInfoOpen(snap.infoOpen);
        setInfoPageState(snap.infoPage);
      },
    );
    historyCtrlRef.current = ctrl;
    ctrl.init();
    const onPop = () => ctrl.handlePopState(window.history.state);
    window.addEventListener("popstate", onPop);
    return () => {
      window.removeEventListener("popstate", onPop);
      ctrl.dispose();
      historyCtrlRef.current = null;
    };
  }, []);

  const open = useCallback((id: string, preview?: Item) => {
    historyCtrlRef.current?.open(id, preview);
  }, []);

  const openInfo = useCallback((page: DetailInfoPage = "info") => {
    historyCtrlRef.current?.openInfo(page);
  }, []);

  const onInfoPageChange = useCallback((page: DetailInfoPage) => {
    historyCtrlRef.current?.setInfoPage(page);
  }, []);

  const closeInfo = useCallback(() => {
    historyCtrlRef.current?.closeInfo();
  }, []);

  const close = useCallback(
    (dismissAll = false) => {
      if (detailId && (dismissAll || !infoOpen)) {
        discardPreview(detailId);
      }
      historyCtrlRef.current?.close(dismissAll);
    },
    [detailId, infoOpen],
  );

  // Tapping the active status removes the title but keeps the detail open as an
  // untracked preview, so another status can add it back without leaving here.
  const untrack = useCallback((item: Item) => {
    // Set the preview before mutating the store: removal drops the item from
    // the snapshot, so without this the auto-close effect would fire first.
    setPreviewItem({ ...item, deleted: false, preview: true, watched: {} });
    removeItem(item.id);
    showToast(`${item.title} removed`, () => restoreItem(item));
    haptic(8);
  }, []);

  // Up Next mini-bar pool: Watching titles in the currently open folder
  // (the Library's active-folder scope) that still have a next episode (or an
  // unwatched aired movie), most recently active first. Swiping the bar
  // cycles through this pool; selection is by item id so it survives episode
  // changes and falls back to the pool head when the folder scope changes.
  const activeFolderId = useActiveFolderId();
  const folders = useFolders();
  const upNextPool = useMemo(() => {
    const validFolderIds = new Set(folders.map((f) => f.id));
    const folderId = activeFolderId && validFolderIds.has(activeFolderId) ? activeFolderId : null;
    const pool: { item: Item; data: EpData | undefined; label: string; name: string | null; markLabel: string }[] = [];
    for (const item of filterByFolder(items, folderId, validFolderIds)) {
      if (item.deleted || item.preview || item.status !== "watching") continue;
      const data = eps[item.id];
      const st = statsFor(item, data);
      if (item.type === "movie") {
        if (item.watched.m || st.aired === 0) continue;
        pool.push({ item, data, label: "Movie", name: null, markLabel: `Mark ${item.title} watched` });
      } else if (st.next) {
        const label = formatEp(st.next);
        pool.push({ item, data, label, name: st.next.name, markLabel: `Mark ${label} of ${item.title} watched` });
      }
    }
    pool.sort((a, b) => b.item.updatedAt - a.item.updatedAt);
    return pool;
  }, [items, eps, folders, activeFolderId]);
  const upNext = upNextPool.find((c) => c.item.id === miniId) ?? upNextPool[0] ?? null;
  const showMini = upNextBar && !!upNext;

  // The mini-bar is a native scroll-snap pager (the same mechanism as the
  // main tabs): one full-width snap page per pool title, so dragging slides
  // the next item itself into view under the finger. Scroll settles sync the
  // selection by item id; external changes (folder switch, pool reorder)
  // jump the scroller to the selected page via snapJump.
  const onMiniScroll = () => {
    const vp = miniScrollRef.current;
    if (!vp || miniJumping.current || vp.clientWidth <= 0) return;
    const next = upNextPool[snapIndex(vp, upNextPool.length)];
    if (next && next.item.id !== miniId) setMiniId(next.item.id);
  };
  useEffect(() => {
    const vp = miniScrollRef.current;
    if (!vp || !upNext || vp.clientWidth <= 0) return;
    const index = upNextPool.findIndex((c) => c.item.id === upNext.item.id);
    if (index < 0 || snapIndex(vp, upNextPool.length) === index) return;
    miniJumpCleanup.current?.();
    miniJumping.current = true;
    let settled = false;
    const cleanup = snapJump(vp, "[data-mini-page]", index * vp.clientWidth, () => {
      settled = true;
      miniJumping.current = false;
      miniJumpCleanup.current = null;
    });
    if (!settled) miniJumpCleanup.current = cleanup;
  }, [upNext, upNextPool]);
  useEffect(() => () => miniJumpCleanup.current?.(), []);

  const detail = detailId ? items.find((i) => i.id === detailId) ?? (previewItem?.id === detailId ? previewItem : undefined) : undefined;
  useEffect(() => {
    // A detail view must close when its item disappears (for example, when it
    // was deleted on another device).
    if (detailId && ready && !detail) close(true);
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
                  className="no-scrollbar h-full overflow-y-auto overscroll-y-contain pb-[calc(var(--app-bottom-inset,env(safe-area-inset-bottom))+112px)] [touch-action:pan-x_pan-y]"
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
        className="pointer-events-none absolute inset-x-0 bottom-0 z-30"
      />

      {showMini && !detail ? (
        <div className="pointer-events-none absolute inset-x-0 bottom-[calc(var(--app-bottom-inset,env(safe-area-inset-bottom))+84px)] z-30 flex justify-center">
          <div
            ref={miniScrollRef}
            onScroll={onMiniScroll}
            role="group"
            aria-label="Up next queue"
            className="no-scrollbar pointer-events-auto mx-2 mb-1 flex w-full max-w-xl snap-x snap-mandatory overflow-x-auto overscroll-x-contain rounded-lg bg-[#282828] shadow-lg"
            style={{ touchAction: "pan-x pan-y" }}
          >
            {upNextPool.map((c) => (
              <div
                key={c.item.id}
                data-mini-page
                className="flex w-full shrink-0 snap-start snap-always items-center gap-3 px-3 py-2"
                aria-hidden={upNext.item.id !== c.item.id}
                inert={upNext.item.id !== c.item.id}
              >
                <button
                  type="button"
                  onClick={() => open(c.item.id)}
                  aria-label={`${c.item.title}. Up next ${c.label}. Open details`}
                  className="flex min-w-0 flex-1 items-center gap-3 text-left"
                >
                  <Poster path={c.item.poster} title={c.item.title} w={40} h={40} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-semibold text-white">{c.item.title}</span>
                    <span className="block truncate text-xs text-dim">
                      {c.label}
                      {c.name ? ` · ${c.name}` : ""}
                    </span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => quickWatch(c.item, c.data)}
                  aria-label={c.markLabel}
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-accent text-black"
                >
                  <IconCheck className="h-5 w-5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {detail ? (
        <Detail
          key={detail.id}
          item={detail}
          data={eps[detail.id]}
          items={items}
          infoOpen={infoOpen}
          initialInfoPage={infoPage}
          onInfoPageChange={onInfoPageChange}
          onOpenInfo={openInfo}
          onCloseInfo={closeInfo}
          onOpen={open}
          onClose={() => close(false)}
          onEdgeBack={() => close(true)}
          onUntrack={untrack}
        />
      ) : null}
      <Toaster
        bottomOffset={detail && !infoOpen ? "edge" : !detail && showMini ? "mini" : "nav"}
        width="nav"
      />
    </div>
  );
}
