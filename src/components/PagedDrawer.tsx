"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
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
  DrawerTitle,
} from "@/components/ui/drawer";
import NavCapsule, { type NavEntry } from "./NavCapsule";
import { IconClose, IconExpandDown, IconExpandUp } from "./ui";

export interface PagedDrawerPage<T extends string> extends NavEntry<T> {
  panelLabel: string;
}

const NON_TEXT_INPUT_TYPES = new Set([
  "range",
  "checkbox",
  "radio",
  "button",
  "submit",
  "reset",
  "file",
  "color",
  "hidden",
]);

function isEditableInput(target: EventTarget | null): boolean {
  if (target instanceof HTMLTextAreaElement) return !target.disabled && !target.readOnly;
  if (!(target instanceof HTMLInputElement)) return false;
  if (target.disabled || target.readOnly) return false;
  return !NON_TEXT_INPUT_TYPES.has(target.type);
}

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
  onPageChange: (next: T) => void;
  navLabel: string;
  pagerLabel: string;
  idPrefix: string;
  expandSubject?: string;
  renderPage: (id: T) => ReactNode;
}) {
  const pager = useRef<HTMLDivElement | null>(null);
  const drawerPopupRef = useRef<HTMLDivElement | null>(null);
  const jumping = useRef(false);
  const jumpCleanup = useRef<(() => void) | null>(null);
  const closing = useRef(false);
  const [expanded, setExpanded] = useState(false);
  const [prevOpen, setPrevOpen] = useState(open);
  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open) setExpanded(false);
  }

  useEffect(() => {
    if (open) {
      closing.current = false;
      jumpCleanup.current?.();
      jumpCleanup.current = null;
      jumping.current = false;
      if (pager.current) pager.current.scrollLeft = 0;
    }
    return () => {
      jumpCleanup.current?.();
      jumpCleanup.current = null;
      jumping.current = false;
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const vv = window.visualViewport;
    if (!vv) return;
    let wasKeyboardOpen = window.innerHeight - vv.height > 60;
    const onViewportResize = () => {
      const keyboardOpen = window.innerHeight - vv.height > 60;
      const becameOpen = keyboardOpen && !wasKeyboardOpen;
      wasKeyboardOpen = keyboardOpen;
      if (!becameOpen || closing.current) return;
      const popup = drawerPopupRef.current;
      const active = document.activeElement;
      if (popup && popup.contains(active) && isEditableInput(active)) {
        setExpanded(true);
      }
    };
    vv.addEventListener("resize", onViewportResize);
    return () => vv.removeEventListener("resize", onViewportResize);
  }, [open]);

  useEffect(() => {
    if (!open || jumping.current) return;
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
    if (!vp || jumping.current || vp.clientWidth <= 0) return;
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
    <Drawer
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          closing.current = true;
          onClose();
        } else {
          closing.current = false;
          onPageChange(pages[0].id);
          setExpanded(false);
        }
      }}
      snapPoints={[0.78, 1]}
      snapPoint={expanded ? 1 : 0.78}
      onSnapPointChange={(snap) => {
        if (!closing.current) setExpanded(snap === 1);
      }}
      showSwipeHandle
    >
      <DrawerContent
        ref={drawerPopupRef}
        onFocusCapture={(event) => {
          if (closing.current || expanded) return;
          if (!isEditableInput(event.target)) return;
          const vv = window.visualViewport;
          const isCoarsePointer = window.matchMedia?.("(pointer: coarse)").matches ?? false;
          const isKeyboardOpen = vv ? window.innerHeight - vv.height > 60 : false;
          if (isCoarsePointer || isKeyboardOpen) {
            setExpanded(true);
          }
        }}
        className="mx-auto max-w-xl rounded-t-2xl border-line bg-surface data-[swipe-axis=y]:[--drawer-content-max-height:calc(100dvh-max(env(safe-area-inset-top),1.5rem))]"
      >
        <DrawerHeader className="relative pb-0 text-left group-data-[swipe-axis=y]/drawer-popup:text-left">
          <div className="w-full min-w-0 flex-1 pr-24">
            <div className="flex min-w-0 items-center gap-2">
              <DrawerTitle className="min-w-0 max-w-full text-[16px] font-semibold leading-tight text-fg">
                {titleNode ?? <span className="block truncate">{title}</span>}
              </DrawerTitle>
              {badge != null && badge > 0 ? (
                <Badge
                  variant="secondary"
                  className="h-5 shrink-0 rounded-full px-1.5 text-[11px] tabular-nums text-accent"
                >
                  {badge}
                </Badge>
              ) : null}
            </div>
            <DrawerDescription className="mt-0.5 truncate text-xs text-dim">
              {description}
            </DrawerDescription>
          </div>
          <Button
            variant="ghost"
            size="icon"
            type="button"
            onClick={() => setExpanded(!expanded)}
            aria-label={expanded ? `Collapse ${expandSubject}` : `Expand ${expandSubject}`}
            className="absolute right-14 top-2 size-11 rounded-full text-dim hover:bg-transparent hover:text-fg active:bg-raised"
          >
            {expanded ? <IconExpandDown className="size-5" /> : <IconExpandUp className="size-5" />}
          </Button>
          <DrawerClose
            aria-label="Close"
            className="absolute right-2 top-2 flex size-11 items-center justify-center rounded-full text-dim active:bg-raised hover:text-fg"
          >
            <IconClose className="size-5" />
          </DrawerClose>
        </DrawerHeader>

        <div
          ref={pager}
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
                className="no-scrollbar h-full overflow-y-auto overscroll-contain px-4 pt-2 pb-[calc(env(safe-area-inset-bottom)+114px)]"
                style={{ touchAction: "pan-x pan-y" }}
                role="tabpanel"
                aria-label={panelLabel}
                aria-labelledby={`${idPrefix}-${id}`}
              >
                {renderPage(id)}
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
          className="pointer-events-none absolute inset-x-0 bottom-0 z-10 flex justify-center px-3 pb-[calc(env(safe-area-inset-bottom)+20px)]"
        />
      </DrawerContent>
    </Drawer>
  );
}
