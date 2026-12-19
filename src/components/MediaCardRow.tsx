"use client";

import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Poster, RowBackdrop } from "./ui";

/**
 * Poster switch for the shared row. The rows are backdrop-only again, as they
 * were before this component was extracted. Flipping this to `true` restores
 * the poster everywhere; while `false` the `Poster` is not mounted at all, so
 * the browser never requests its TMDB image.
 */
const SHOW_POSTER = false;

/**
 * The shared Library-style artwork row: a rounded card with a w300 backdrop +
 * legibility scrim, an optional poster (see `SHOW_POSTER`), title and subtitle,
 * an optional trailing slot, and an optional 2.5 px progress track. Callers own
 * the `li` (`.cv overflow-hidden rounded-2xl`) and any `SwipeRow` wrapper.
 */
export default function MediaCardRow({
  title,
  poster,
  backdrop,
  subtitle,
  trailing,
  progress,
  progressLabel,
  muted = false,
  onOpen,
  openLabel,
}: {
  title: string;
  poster: string | null;
  backdrop?: string | null;
  subtitle: ReactNode;
  trailing?: ReactNode;
  /** 0–1; when set, renders the accent progress track along the card bottom. */
  progress?: number;
  progressLabel?: string;
  /** Caught-up / future tone: subtler border and surface, dimmer backdrop, medium title. */
  muted?: boolean;
  onOpen: () => void;
  /** Accessible label for the open-details button; visible text is used when omitted. */
  openLabel?: string;
}) {
  return (
    <div
      className={cn(
        "relative h-[78px] overflow-hidden rounded-2xl border p-2.5",
        muted ? "border-line/80 bg-surface/75" : "border-line bg-surface",
      )}
    >
      <RowBackdrop path={backdrop} opacity={muted ? "opacity-20" : "opacity-35"} />
      <div className="relative z-10 flex h-full items-center gap-3">
        <button
          type="button"
          onClick={onOpen}
          aria-label={openLabel}
          className="flex h-full min-w-0 flex-1 items-center gap-3 text-left"
        >
          {SHOW_POSTER ? (
            <Poster path={poster} title={title} w={40} h={56} className="saturate-[0.75]" />
          ) : null}
          <div className="min-w-0">
            <p className={cn("truncate text-[15px] text-fg", muted ? "font-medium" : "font-semibold")}>{title}</p>
            <p className="mt-0.5 truncate text-xs text-dim">{subtitle}</p>
          </div>
        </button>
        {trailing != null ? (
          <span className="shrink-0 rounded-full bg-black/65 px-2.5 py-1 text-[11px] font-medium tabular-nums text-fg backdrop-blur-sm">
            {trailing}
          </span>
        ) : null}
      </div>
      {progress !== undefined ? (
        <div
          role="progressbar"
          aria-label={progressLabel}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(progress * 100)}
          className="absolute inset-x-0 bottom-0 z-10 h-[2.5px] bg-raised"
        >
          <div
            className="h-full origin-left bg-accent transition-transform duration-300"
            style={{ transform: `scaleX(${progress})` }}
          />
        </div>
      ) : null}
    </div>
  );
}
