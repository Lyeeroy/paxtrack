"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { snapIndex, snapJump } from "@/lib/snap";
import { haptic } from "@/lib/toast";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerSwipeHandle,
  DrawerTitle,
} from "@/components/ui/drawer";
import NavCapsule, { type NavEntry } from "./NavCapsule";
import { IconClose, IconExpandDown, IconExpandUp } from "./ui";
import { SNAP_DRAWER_CONTENT_CLASS, useDrawerSnap } from "./useDrawerSnap";

export interface PagedDrawerPage<T extends string> extends NavEntry<T> {
  panelLabel: string;
}

/**
 * Wait for the 450 ms open transition to settle before warming hidden pages so
 * their first mount cannot delay or jank the drawer's entrance.
 */
const PAGE_WARM_DELAY_MS = 480;

/**
 * Shared expandable bottom drawer with a native horizontal scroll-snap pager
 * and a persistent floating NavCapsule tab bar. Used by both InfoDrawer and
 * DiscoverFilterSheet so both drawers behave and animate identically.
 */
export default function PagedDrawer<T extends string>({
  open,
  onClose,
  title,
  titleNode,
  badge,
  description,
  pages,
  page,
  initialPage,
  onPageChange,
  navLabel,
  pagerLabel,
  idPrefix,
  expandSubject = "panel",
  renderPage,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  titleNode?: ReactNode;
  badge?: number;
  description: string;
  pages: readonly PagedDrawerPage<T>[];
  page: T;
  initialPage?: T;
  onPageChange: (next: T) => void;
  navLabel: string;
  pagerLabel: string;
  idPrefix: string;
  expandSubject?: string;
  renderPage: (id: T) => ReactNode;
}) {
  const pager = useRef<HTMLDivElement | null>(null);
  const jumping = useRef(false);
  const jumpCleanup = useRef<(() => void) | null>(null);
  const pendingInitialSync = useRef(false);
  const prevOpenRef = useRef(false);
  const [prevOpen, setPrevOpen] = useState(open);
  const [trackedPage, setTrackedPage] = useState(page);
  const [mountedPages, setMountedPages] = useState<ReadonlySet<T>>(() => new Set([page]));
  const [warmPages, setWarmPages] = useState(false);
  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open) {
      // Only the active page mounts synchronously on open; the rest warm in
      // idle chunks after the entrance animation. Reset here (not on close) so
      // hidden pages stay mounted through the exit animation.
      setMountedPages(new Set([page]));
      setTrackedPage(page);
      setWarmPages(false);
    }
  } else if (page !== trackedPage) {
    // Keep a page mounted once visited so scroll/form state survives tab changes.
    setTrackedPage(page);
    setMountedPages((prev) => {
      if (prev.has(page)) return prev;
      const next = new Set(prev);
      next.add(page);
      return next;
    });
  }
  const targetInitialPage = initialPage ?? pages[0].id;
  const { expanded, setExpanded, drawerPopupRef, onFocusCapture, drawerProps } = useDrawerSnap({
    open,
    onClose,
    onReopen: () => onPageChange(targetInitialPage),
  });

  const syncInitialPage = useCallback(
    (vp: HTMLDivElement | null) => {
      if (!vp || !pendingInitialSync.current) return false;
      const index = pages.findIndex((entry) => entry.id === targetInitialPage);
      if (index < 0 || vp.clientWidth <= 0) return false;
      const snapPages = Array.from(vp.querySelectorAll<HTMLElement>("[data-snap-page]"));
      snapPages.forEach((p) => (p.style.scrollSnapStop = "normal"));
      vp.scrollLeft = index * vp.clientWidth;
      snapPages.forEach((p) => (p.style.scrollSnapStop = ""));
      pendingInitialSync.current = false;
      return true;
    },
    [pages, targetInitialPage],
  );

  const setPagerRef = useCallback(
    (node: HTMLDivElement | null) => {
      pager.current = node;
      if (node && pendingInitialSync.current && !syncInitialPage(node)) {
        requestAnimationFrame(() => syncInitialPage(pager.current));
      }
    },
    [syncInitialPage],
  );

  useLayoutEffect(() => {
    const justOpened = open && !prevOpenRef.current;
    prevOpenRef.current = open;
    if (justOpened) {
      jumpCleanup.current?.();
      jumpCleanup.current = null;
      jumping.current = false;
      pendingInitialSync.current = true;
    }
    if (!open) {
      pendingInitialSync.current = false;
      jumpCleanup.current?.();
      jumpCleanup.current = null;
      jumping.current = false;
      return;
    }
    syncInitialPage(pager.current);
  }, [open, syncInitialPage]);

  useEffect(() => {
    return () => {
      jumpCleanup.current?.();
      jumpCleanup.current = null;
      jumping.current = false;
    };
  }, [open]);

  useEffect(() => {
    if (!open || warmPages) return;
    const timer = window.setTimeout(() => setWarmPages(true), PAGE_WARM_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [open, warmPages]);

  // Warm one hidden page per idle slice so swiping between pages stays
  // seamless without putting the other pages' mount cost on the open path.
  useEffect(() => {
    if (!open || !warmPages) return;
    const next = pages.find((entry) => entry.id !== page && !mountedPages.has(entry.id));
    if (!next) return;
    let cancelled = false;
    const mount = () => {
      if (cancelled) return;
      setMountedPages((prev) => {
        if (prev.has(next.id)) return prev;
        const updated = new Set(prev);
        updated.add(next.id);
        return updated;
      });
    };
    let idleId: number | undefined;
    let timeoutId: number | undefined;
    if (typeof window.requestIdleCallback === "function") {
      idleId = window.requestIdleCallback(mount, { timeout: 600 });
    } else {
      timeoutId = window.setTimeout(mount, 60);
    }
    return () => {
      cancelled = true;
      if (idleId !== undefined) window.cancelIdleCallback(idleId);
      if (timeoutId !== undefined) window.clearTimeout(timeoutId);
    };
  }, [mountedPages, open, page, pages, warmPages]);

  useEffect(() => {
    if (!open || jumping.current || pendingInitialSync.current) return;
    const vp = pager.current;
    const index = pages.findIndex((entry) => entry.id === page);
    if (!vp || index < 0 || vp.clientWidth <= 0) return;
    if (snapIndex(vp, pages.length) === index) return;
    jumpCleanup.current?.();
    jumping.current = true;
    let settled = false;
    const cleanup = snapJump(vp, "[data-snap-page]", index * vp.clientWidth, () => {
      settled = true;
      jumping.current = false;
      jumpCleanup.current = null;
    });
    if (!settled) jumpCleanup.current = cleanup;
  }, [open, page, pages]);

  const onScroll = () => {
    const vp = pager.current;
    if (!vp || jumping.current || pendingInitialSync.current || vp.clientWidth <= 0) return;
    const index = snapIndex(vp, pages.length);
    const next = pages[index]?.id;
    if (next && next !== page) onPageChange(next);
  };

  const goToPage = (id: T) => {
    const vp = pager.current;
    const index = pages.findIndex((entry) => entry.id === id);
    if (vp && index >= 0 && vp.clientWidth > 0) {
      jumpCleanup.current?.();
      jumping.current = true;
      let settled = false;
      const cleanup = snapJump(vp, "[data-snap-page]", index * vp.clientWidth, () => {
        settled = true;
        jumping.current = false;
        jumpCleanup.current = null;
      });
      if (!settled) jumpCleanup.current = cleanup;
    }
    onPageChange(id);
  };

  return (
    <Drawer {...drawerProps}>
      <DrawerContent
        ref={drawerPopupRef}
        onFocusCapture={onFocusCapture}
        className={SNAP_DRAWER_CONTENT_CLASS}
      >
        <div className="pointer-events-auto absolute inset-x-0 top-0 z-10 rounded-t-[inherit] bg-surface/90 backdrop-blur-xl">
          <DrawerSwipeHandle />
          <DrawerHeader className="flex-row items-center justify-between gap-3 p-0 px-4 pt-1 pb-3 text-left md:gap-3 group-data-[swipe-axis=y]/drawer-popup:text-left">
            <div className="min-w-0 flex-1">
              <div className="flex min-w-0 items-center gap-2">
                <DrawerTitle className="min-w-0 max-w-full text-[18px] font-semibold leading-tight tracking-tight text-fg">
                  {titleNode ?? <span className="block truncate">{title}</span>}
                </DrawerTitle>
                {badge != null && badge > 0 ? (
                  <Badge
                    variant="secondary"
                    className="h-5 shrink-0 rounded-full border border-line bg-raised/80 px-1.5 text-[11px] tabular-nums text-accent"
                  >
                    {badge}
                  </Badge>
                ) : null}
              </div>
              <DrawerDescription className="mt-0.5 truncate text-xs text-dim">
                {description}
              </DrawerDescription>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <Button
                variant="ghost"
                size="icon"
                type="button"
                onClick={() => setExpanded(!expanded)}
                aria-label={expanded ? `Collapse ${expandSubject}` : `Expand ${expandSubject}`}
                className="size-11 shrink-0 rounded-full text-dim hover:bg-transparent hover:text-fg active:bg-raised"
              >
                {expanded ? <IconExpandDown className="size-5" /> : <IconExpandUp className="size-5" />}
              </Button>
              <DrawerClose
                aria-label="Close"
                className="flex size-11 shrink-0 items-center justify-center rounded-full text-dim active:bg-raised hover:text-fg"
              >
                <IconClose className="size-5" />
              </DrawerClose>
            </div>
          </DrawerHeader>
        </div>

        <div
          ref={setPagerRef}
          className="no-scrollbar flex min-h-0 flex-1 snap-x snap-mandatory overflow-x-auto overscroll-x-contain"
          style={{ touchAction: "pan-x pan-y" }}
          onScroll={onScroll}
          role="group"
          aria-label={pagerLabel}
        >
          {pages.map(({ id, panelLabel }) => (
            <section
              key={id}
              data-snap-page
              className="h-full w-full shrink-0 snap-start snap-always"
              aria-hidden={page !== id}
            >
              <div
                className={`no-scrollbar h-full overscroll-contain px-4 pt-[90px] pb-[calc(max(16px,var(--app-bottom-inset,env(safe-area-inset-bottom)))+90px)] scroll-pt-[90px] ${expanded ? "overflow-y-auto" : "overflow-y-hidden"}`}
                style={{ touchAction: "pan-x pan-y" }}
                role="tabpanel"
                aria-label={panelLabel}
                aria-labelledby={`${idPrefix}-${id}`}
              >
                {page === id || mountedPages.has(id) ? renderPage(id) : null}
              </div>
            </section>
          ))}
        </div>

        <NavCapsule
          variant="tab"
          idPrefix={idPrefix}
          items={pages}
          value={page}
          onNavigate={(id) => {
            haptic(8);
            goToPage(id);
          }}
          label={navLabel}
          className="pointer-events-none absolute inset-x-0 bottom-0 z-10 flex justify-center bg-[linear-gradient(to_top,rgba(12,12,13,0.96)_0%,rgba(12,12,13,0.65)_60%,rgba(12,12,13,0)_100%)] px-3 pt-4 pb-[max(16px,var(--app-bottom-inset,env(safe-area-inset-bottom)))]"
        />
      </DrawerContent>
    </Drawer>
  );
}
