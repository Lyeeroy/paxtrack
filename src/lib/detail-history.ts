import type { Item } from "./types";

export interface DetailHistoryState {
  detail?: string;
  preview?: Item;
  info?: boolean;
}

export interface PendingHistoryBack {
  info: boolean;
  detail: boolean;
}

export function createPendingHistoryBack(): PendingHistoryBack {
  return { info: false, detail: false };
}

/**
 * Produces a plain, structured-clone-safe copy of a preview item before
 * passing it to `window.history.pushState`.
 */
export function clonePreviewForHistory(preview?: Item): Item | undefined {
  if (!preview) return undefined;
  return {
    ...preview,
    watched: preview.watched ? { ...preview.watched } : {},
  };
}

/**
 * Decides whether `closeInfo` / `close` may dispatch `window.history.back()`
 * cleanly without double-popping while an earlier programmatic `back()` is
 * still waiting for Safari/browser `popstate` to settle.
 */
export function requestHistoryBack(
  pending: PendingHistoryBack,
  target: "info" | "detail",
  state: DetailHistoryState | null | undefined,
): boolean {
  if (target === "info") {
    if (!state?.info || pending.info) return false;
    pending.info = true;
    return true;
  }
  if (!state?.detail || pending.detail) return false;
  pending.detail = true;
  return true;
}

export function clearPendingHistoryBack(pending: PendingHistoryBack): void {
  pending.info = false;
  pending.detail = false;
}
