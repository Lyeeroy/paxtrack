"use client";

import { memo, useCallback, useEffect, useState } from "react";
import { refreshItem } from "@/lib/refresh";
import { STATUS_OPTIONS } from "@/lib/status";
import { addItem, createPreview, removeItem } from "@/lib/store";
import { haptic, showToast } from "@/lib/toast";
import { itemId, type Item, type SearchResult, type Status } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useTapAgain } from "./useTapAgain";
import {
  IconBookmark,
  IconCheck,
  IconClose,
  IconPlay,
  IconTrash,
  Poster,
  SwipeReveal,
} from "./ui";

const ACTION_WIDTH = 58;
const ACTION_GAP = 4;
const TRAY_PAD = 12; // px-1.5 on both sides
const STATUS_TRAY_WIDTH =
  STATUS_OPTIONS.length * ACTION_WIDTH + (STATUS_OPTIONS.length - 1) * ACTION_GAP + TRAY_PAD;
const REMOVE_TRAY_WIDTH = ACTION_WIDTH + TRAY_PAD;

/** Only one search/browse row tray stays open at a time. */
let closeOpenTray: (() => void) | null = null;

function StatusIcon({ status, className }: { status: Status; className?: string }) {
  if (status === "watching") return <IconPlay className={className} />;
  if (status === "planned") return <IconBookmark className={className} />;
  if (status === "completed") return <IconCheck className={className} />;
  return <IconClose className={className} />;
}

/**
 * Editorial search/browse row: poster card with title, "In library" pill,
 * type/year meta and genre line. Swiping right opens the status tray and
 * swiping left opens Remove; tapping the card opens details (or closes an open
 * tray). Inside the info drawer there is no swipe tray so the pager keeps
 * horizontal drags.
 */
function MediaRow({
  result,
  have,
  onOpen,
  surface = "page",
}: {
  result: SearchResult;
  have?: Item;
  onOpen: (id: string, preview?: Item) => void;
  surface?: "page" | "drawer";
}) {
  const [open, setOpen] = useState<"left" | "right" | null>(null);
  const { armed: confirm, arm, disarm } = useTapAgain<Status | "remove">();
  const id = itemId(result.type, result.tmdbId);
  const inLibrary = !!have && !have.deleted;
  const canSwipe = surface === "page";
  // A remove tray cannot stay open once the title leaves the library.
  const shownOpen = open === "right" && !inLibrary ? null : open;

  const closeTray = useCallback(() => {
    disarm();
    setOpen(null);
  }, [disarm]);

  const changeOpen = useCallback(
    (next: "left" | "right" | null) => {
      if (!next) disarm();
      if (next) {
        if (closeOpenTray && closeOpenTray !== closeTray) closeOpenTray();
        closeOpenTray = closeTray;
      } else if (closeOpenTray === closeTray) {
        closeOpenTray = null;
      }
      setOpen(next);
    },
    [closeTray, disarm],
  );

  useEffect(
    () => () => {
      if (closeOpenTray === closeTray) closeOpenTray = null;
    },
    [closeTray],
  );

  const pick = (status: Status) => {
    const active = inLibrary && have.status === status;
    if (active && confirm !== status) {
      haptic();
      arm(status);
      return;
    }
    if (active) {
      haptic(8);
      removeItem(id);
      showToast(`${result.title} removed`);
      changeOpen(null);
      return;
    }
    disarm();
    haptic();
    const label = STATUS_OPTIONS.find((s) => s.id === status)?.label ?? "";
    const item = addItem(result, status);
    showToast(`${result.title} · ${inLibrary ? "moved to" : "added to"} ${label}`);
    void refreshItem(item);
    changeOpen(null);
  };

  const remove = () => {
    if (confirm !== "remove") {
      haptic();
      arm("remove");
      return;
    }
    haptic(8);
    removeItem(id);
    showToast(`${result.title} removed`);
    changeOpen(null);
  };

  const typeLabel = result.anime ? "Anime" : result.type === "tv" ? "TV" : "Movie";
  const meta = result.year ? `${typeLabel} · ${result.year}` : typeLabel;
  const genres = result.genres?.slice(0, 2) ?? [];
  const openLabel = `${result.title}${result.year ? `, ${result.year}` : ""}${
    genres.length ? `, ${genres.join(", ")}` : ""
  }${inLibrary ? ", in library" : ""}. Open details`;

  const card = (
    <button
      type="button"
      onClick={() => onOpen(id, have ? undefined : createPreview(result))}
      aria-label={openLabel}
      className={cn(
        "flex w-full items-center gap-3.5 rounded-2xl px-3 py-2 text-left transition-colors active:bg-raised",
        surface === "drawer"
          ? "border border-line bg-raised/60"
          : cn(
              "bg-surface",
              shownOpen === "left" && "border-l border-line",
              shownOpen === "right" && "border-r border-line",
            ),
      )}
    >
      <Poster
        path={result.poster}
        title={result.title}
        w={46}
        h={66}
        frameClassName="rounded-lg ring-1 ring-white/10"
      />
      <span className="min-w-0 flex-1">
        <span className="flex items-center justify-between gap-2">
          <span className="truncate text-[14px] font-semibold text-fg">{result.title}</span>
          {inLibrary ? (
            <span className="shrink-0 rounded-full bg-accent/15 px-2 py-0.5 text-[10px] font-medium text-accent">
              In library
            </span>
          ) : null}
        </span>
        <span className="mt-0.5 block truncate text-xs text-dim">{meta}</span>
        {genres.length ? (
          <span className="mt-1 block truncate text-[11px] text-faint">{genres.join(", ")}</span>
        ) : null}
      </span>
    </button>
  );

  if (!canSwipe) return card;

  const statusActions = (
    <div
      role="group"
      aria-label={`Status for ${result.title}`}
      className="flex items-center gap-1 px-1.5"
    >
      {STATUS_OPTIONS.map((s) => {
        const active = inLibrary && have.status === s.id;
        const armed = confirm === s.id;
        return (
          <button
            key={s.id}
            type="button"
            tabIndex={shownOpen === "left" ? 0 : -1}
            aria-label={
              armed ? `Tap again to remove ${result.title}` : `Set ${result.title} to ${s.label}`
            }
            aria-pressed={active}
            onClick={() => pick(s.id)}
            className={cn(
              "flex h-[70px] w-[58px] shrink-0 flex-col items-center justify-center gap-1 rounded-xl border border-line bg-surface text-[10px] font-medium leading-none active:scale-95",
              armed ? "border-danger/40 bg-danger/15 text-danger" : active ? "text-accent" : "text-fg",
            )}
          >
            {armed ? (
              <IconTrash className="size-4" />
            ) : (
              <StatusIcon status={s.id} className="size-4" />
            )}
            <span>{armed ? "Remove?" : s.label}</span>
          </button>
        );
      })}
    </div>
  );

  const removeActions = inLibrary ? (
    <div
      role="group"
      aria-label={`Remove ${result.title}`}
      className="flex items-center px-1.5"
    >
      <button
        type="button"
        tabIndex={shownOpen === "right" ? 0 : -1}
        onClick={remove}
        aria-label={
          confirm === "remove"
            ? `Tap again to remove ${result.title} from library`
            : `Remove ${result.title} from library`
        }
        className={cn(
          "flex h-[70px] w-[58px] shrink-0 flex-col items-center justify-center gap-1 rounded-xl border text-[10px] font-medium leading-none active:scale-95",
          confirm === "remove"
            ? "border-danger/40 bg-danger/15 text-danger"
            : "border-line bg-surface text-danger",
        )}
      >
        <IconTrash className="size-4" />
        <span>{confirm === "remove" ? "Tap again" : "Remove"}</span>
      </button>
    </div>
  ) : undefined;

  return (
    <SwipeReveal
      className="rounded-2xl border border-line bg-raised"
      leftWidth={STATUS_TRAY_WIDTH}
      rightWidth={inLibrary ? REMOVE_TRAY_WIDTH : 0}
      leftActions={statusActions}
      rightActions={removeActions}
      open={shownOpen}
      onOpenChange={changeOpen}
    >
      {card}
    </SwipeReveal>
  );
}

// Rows are memoized: Search re-renders on every store emit and every keystroke.
// Cached results, library items and App's open callback keep stable identities,
// so unchanged rows skip rendering entirely.
export default memo(MediaRow);
