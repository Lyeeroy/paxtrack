"use client";

import { useEffect, useRef, useState, type FocusEvent } from "react";
import type { Drawer as DrawerPrimitive } from "@base-ui/react/drawer";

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

export const SNAP_DRAWER_POINTS = [0.78, 1] as const;

export const SNAP_DRAWER_CONTENT_CLASS =
  "mx-auto max-w-xl rounded-t-3xl border-t border-white/15 bg-surface/95 backdrop-blur-xl data-[swipe-axis=y]:[--drawer-content-max-height:calc(var(--app-vh,100dvh)-max(env(safe-area-inset-top),1.5rem))]";

/**
 * Shared `[0.78, 1]` snap-point state and mobile keyboard auto-expansion
 * for bottom drawers (`PagedDrawer`, `FolderDrawer`, `WatchStatsDrawer`).
 */
export function useDrawerSnap({
  open,
  onClose,
  onReopen,
}: {
  open: boolean;
  onClose: () => void;
  onReopen?: () => void;
}) {
  const drawerPopupRef = useRef<HTMLDivElement | null>(null);
  const closing = useRef(false);
  const [expanded, setExpanded] = useState(false);
  const [prevOpen, setPrevOpen] = useState(open);

  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open) setExpanded(false);
  }

  useEffect(() => {
    if (open) closing.current = false;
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

  const onFocusCapture = (event: FocusEvent<HTMLDivElement>) => {
    if (closing.current || expanded) return;
    if (!isEditableInput(event.target)) return;
    const vv = window.visualViewport;
    const isCoarsePointer = window.matchMedia?.("(pointer: coarse)").matches ?? false;
    const isKeyboardOpen = vv ? window.innerHeight - vv.height > 60 : false;
    if (isCoarsePointer || isKeyboardOpen) {
      setExpanded(true);
    }
  };

  useEffect(() => {
    if (!open || expanded) return;
    const popup = drawerPopupRef.current;
    if (!popup) return;
    const onWheel = (event: WheelEvent) => {
      if (closing.current) return;
      if (Math.abs(event.deltaY) <= Math.abs(event.deltaX) || event.deltaY <= 0) return;
      event.preventDefault();
      setExpanded(true);
    };
    popup.addEventListener("wheel", onWheel, { passive: false });
    return () => popup.removeEventListener("wheel", onWheel);
  }, [open, expanded]);

  const handleOpenChange = (next: boolean) => {
    if (!next) {
      closing.current = true;
      onClose();
    } else {
      closing.current = false;
      setExpanded(false);
      onReopen?.();
    }
  };

  const handleSnapPointChange = (snap: DrawerPrimitive.Root.Props["snapPoint"]) => {
    if (!closing.current) setExpanded(snap === 1);
  };

  return {
    expanded,
    setExpanded,
    drawerPopupRef,
    onFocusCapture,
    drawerProps: {
      open,
      snapPoints: SNAP_DRAWER_POINTS as unknown as DrawerPrimitive.Root.Props["snapPoints"],
      snapPoint: expanded ? 1 : 0.78,
      onOpenChange: handleOpenChange,
      onSnapPointChange: handleSnapPointChange,
    },
  };
}
