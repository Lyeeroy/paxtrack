import type { Item } from "./types";

export type DetailInfoPage = "info" | "cast" | "gallery" | "similar" | "links";

export interface DetailFrame {
  detail: string;
  preview?: Item;
  info?: boolean;
  infoPage?: DetailInfoPage;
}

export interface DetailHistoryState {
  sid: string;
  depth: number;
  frames: DetailFrame[];
}

export interface HistoryAdapter {
  getState: () => unknown;
  pushState: (state: DetailHistoryState) => void;
  replaceState: (state: DetailHistoryState | null) => void;
  go: (delta: number) => void;
}

export interface SnapshotState {
  detailId: string | null;
  previewItem: Item | null;
  infoOpen: boolean;
  infoPage: DetailInfoPage;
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

export function cloneFrame(frame: DetailFrame): DetailFrame {
  return {
    detail: frame.detail,
    ...(frame.preview ? { preview: clonePreviewForHistory(frame.preview) } : {}),
    ...(frame.info ? { info: true } : {}),
    ...(frame.infoPage ? { infoPage: frame.infoPage } : {}),
  };
}

export function cloneFrames(frames: readonly DetailFrame[]): DetailFrame[] {
  return frames.map(cloneFrame);
}

function isOurState(state: unknown, sid: string): state is DetailHistoryState {
  if (!state || typeof state !== "object") return false;
  const cand = state as Partial<DetailHistoryState>;
  return cand.sid === sid && typeof cand.depth === "number" && Array.isArray(cand.frames);
}

function isLegacyOrForeignDetailState(state: unknown, sid: string): boolean {
  if (!state || typeof state !== "object") return false;
  const cand = state as { sid?: unknown; detail?: unknown; info?: unknown };
  if (cand.sid === sid) return false;
  return cand.detail !== undefined || cand.info !== undefined;
}

/**
 * Coordinates the detail/info overlay stack with `window.history` so:
 * - Rapid sequential closes (e.g. closing InfoDrawer then tapping Detail Back
 *   before `popstate` settles) never drop a `history.go()` step or jump back
 *   to an older title later.
 * - Closing then immediately opening a new title waits for the in-flight pop to
 *   unwind before pushing the new entry.
 * - Backing out of a title opened from another title's Similar list restores
 *   the previous title cleanly without flashing the underlying tab screen.
 * - Browser Back / Forward (`popstate`) stays the source of truth when idle.
 */
export function createDetailHistoryController(
  adapter: HistoryAdapter,
  onSync: (snap: SnapshotState) => void,
  sid = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`,
) {
  let frames: DetailFrame[] = [];
  let actualDepth = 0;
  let reconciling = false;
  let unwindTarget = 0;
  let dirtyBeforePush = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const snapshot = (): SnapshotState => {
    const top = frames[frames.length - 1];
    return {
      detailId: top?.detail ?? null,
      previewItem: top?.preview ?? null,
      infoOpen: !!top?.info,
      infoPage: top?.infoPage ?? "info",
    };
  };

  const clearTimer = () => {
    if (timer !== undefined) {
      clearTimeout(timer);
      timer = undefined;
    }
  };

  const armTimer = () => {
    clearTimer();
    timer = setTimeout(() => {
      timer = undefined;
      if (!reconciling) return;
      // Fallback if the host environment swallowed a `popstate`: resync from
      // whatever state the browser actually ended up on.
      const st = adapter.getState();
      actualDepth = isOurState(st, sid) ? st.depth : 0;
      if (actualDepth > unwindTarget) {
        adapter.go(unwindTarget - actualDepth);
        armTimer();
        return;
      }
      reconciling = false;
      if (frames.length > actualDepth) pushMissing();
    }, 350);
  };

  const pushMissing = () => {
    if (dirtyBeforePush && actualDepth > 0 && frames.length >= actualDepth) {
      adapter.replaceState({
        sid,
        depth: actualDepth,
        frames: cloneFrames(frames.slice(0, actualDepth)),
      });
      dirtyBeforePush = false;
    }
    while (actualDepth < frames.length) {
      const nextDepth = actualDepth + 1;
      adapter.pushState({
        sid,
        depth: nextDepth,
        frames: cloneFrames(frames.slice(0, nextDepth)),
      });
      actualDepth = nextDepth;
    }
  };

  const reconcile = () => {
    if (reconciling) {
      if (frames.length < unwindTarget) {
        unwindTarget = frames.length;
      }
      return;
    }
    if (frames.length > actualDepth) {
      pushMissing();
    } else if (frames.length < actualDepth) {
      reconciling = true;
      unwindTarget = frames.length;
      armTimer();
      adapter.go(unwindTarget - actualDepth);
    }
  };

  return {
    init(): void {
      const st = adapter.getState();
      if (isLegacyOrForeignDetailState(st, sid)) {
        adapter.replaceState(null);
      }
      actualDepth = isOurState(st, sid) ? st.depth : 0;
    },

    open(id: string, preview?: Item): void {
      if (frames.length > 0 && frames[frames.length - 1].info) {
        dirtyBeforePush = true;
      }
      frames.push({
        detail: id,
        ...(preview ? { preview: clonePreviewForHistory(preview) } : {}),
        info: false,
      });
      onSync(snapshot());
      reconcile();
    },

    openInfo(page: DetailInfoPage = "info"): void {
      const top = frames[frames.length - 1];
      if (!top || top.info) return;
      frames.push({
        detail: top.detail,
        ...(top.preview ? { preview: clonePreviewForHistory(top.preview) } : {}),
        info: true,
        infoPage: page,
      });
      onSync(snapshot());
      reconcile();
    },

    setInfoPage(page: DetailInfoPage): void {
      const top = frames[frames.length - 1];
      if (!top || !top.info) return;
      top.infoPage = page;
      dirtyBeforePush = true;
    },

    closeInfo(): void {
      const top = frames[frames.length - 1];
      if (!top?.info) return;
      frames.pop();
      onSync(snapshot());
      reconcile();
    },

    close(dismissAll = false): void {
      if (!frames.length) return;
      if (dismissAll) {
        frames = [];
      } else {
        frames.pop();
      }
      onSync(snapshot());
      reconcile();
    },

    handlePopState(state: unknown): void {
      clearTimer();
      const ours = isOurState(state, sid) ? state : null;
      actualDepth = ours ? ours.depth : 0;

      if (reconciling) {
        if (actualDepth > unwindTarget) {
          armTimer();
          adapter.go(unwindTarget - actualDepth);
          return;
        }
        reconciling = false;
        if (frames.length > actualDepth) {
          pushMissing();
        } else if (frames.length < actualDepth) {
          reconcile();
        }
        return;
      }

      if (isLegacyOrForeignDetailState(state, sid)) {
        adapter.replaceState(null);
        actualDepth = 0;
        frames = [];
      } else {
        frames = ours ? cloneFrames(ours.frames) : [];
      }
      dirtyBeforePush = false;
      onSync(snapshot());
    },

    dispose(): void {
      clearTimer();
    },

    getStateForTest() {
      return {
        sid,
        frames: cloneFrames(frames),
        actualDepth,
        reconciling,
        unwindTarget,
      };
    },
  };
}
