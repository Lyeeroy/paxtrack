"use client";

import { memo, useState, type CSSProperties } from "react";
import { refreshItem } from "@/lib/refresh";
import { STATUS_OPTIONS } from "@/lib/status";
import { addItem, createPreview, removeItem } from "@/lib/store";
import { haptic, showToast } from "@/lib/toast";
import { itemId, type Item, type SearchResult, type Status } from "@/lib/types";
import { useTapAgain } from "./useTapAgain";
import { IconPlus, Poster, TypeTag } from "./ui";

/** A searchable title row: the poster/name rolls out and four statuses roll in, in place. */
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
  const [expanded, setExpanded] = useState(false);
  const { armed: confirmStatus, arm, disarm } = useTapAgain<Status>();
  const id = itemId(result.type, result.tmdbId);

  const add = (status: Status) => {
    haptic();
    const item = addItem(result, status);
    showToast(`${result.title} · added to ${STATUS_OPTIONS.find((s) => s.id === status)?.label}`);
    void refreshItem(item);
    setExpanded(false);
  };

  // Tapping the status you already have mirrors Detail: arm "Tap again" for 3 s,
  // then remove the title instead of re-adding it.
  const pick = (status: Status) => {
    const active = !!have && !have.deleted && have.status === status;
    if (active && confirmStatus !== status) {
      haptic();
      arm(status);
      return;
    }
    if (active) {
      haptic(8);
      removeItem(id);
      showToast(`${result.title} removed`);
      disarm();
      setExpanded(false);
      return;
    }
    disarm();
    add(status);
  };

  const front: CSSProperties = {
    transform: expanded ? "translateX(-20px) rotateY(-18deg)" : "translateX(0) rotateY(0deg)",
    opacity: expanded ? 0 : 1,
  };
  const back: CSSProperties = {
    transform: expanded ? "translateX(0) rotateY(0deg)" : "translateX(20px) rotateY(18deg)",
    opacity: expanded ? 1 : 0,
  };

  return (
    <div className="border-b border-line/60">
      <div className="flex items-center gap-3 py-2.5">
        <div className="relative h-16 min-w-0 flex-1" style={{ perspective: 600 }}>
          <div
            aria-hidden={expanded}
            className={`absolute inset-0 flex items-center gap-3 transition-[transform,opacity] duration-200 ease-out ${expanded ? "pointer-events-none" : ""}`}
            style={front}
          >
            <button
              onClick={() => onOpen(id, have ? undefined : createPreview(result))}
              className="flex min-w-0 flex-1 items-center gap-3 text-left"
              aria-label={`${result.title}, open details`}
            >
              <Poster path={result.poster} title={result.title} />
              <div className="min-w-0">
                <p className="truncate text-[15px] font-medium">{result.title}</p>
                <p className="mt-1 flex items-center gap-2 text-xs text-dim">
                  <TypeTag anime={result.anime} type={result.type} />
                  <span>{result.year}</span>
                  {have && !have.deleted ? <span className="text-accent">In library</span> : null}
                </p>
              </div>
            </button>
          </div>
          <div
            aria-hidden={!expanded}
            className={`absolute inset-0 flex items-center gap-1.5 transition-[transform,opacity] duration-200 ease-out ${
              expanded ? "" : "pointer-events-none"
            }`}
            style={back}
          >
            {STATUS_OPTIONS.map((s) => {
              const armed = confirmStatus === s.id;
              return (
                <button
                  key={s.id}
                  onClick={() => pick(s.id)}
                  tabIndex={expanded ? 0 : -1}
                  aria-label={armed ? `Tap again to remove ${result.title}` : undefined}
                  className={`h-9 flex-1 rounded-full px-1 text-[11px] active:opacity-80 ${
                    armed
                      ? "bg-danger/15 text-danger"
                      : have && !have.deleted && have.status === s.id
                        ? "bg-accent/15 text-accent"
                        : surface === "drawer"
                          ? "bg-raised text-dim active:bg-line"
                          : "bg-surface text-dim active:bg-raised"
                  }`}
                >
                  {armed ? "Tap again" : s.label}
                </button>
              );
            })}
          </div>
        </div>
        <button
          onClick={() => {
            if (expanded) disarm();
            setExpanded(!expanded);
          }}
          aria-expanded={expanded}
          aria-label={`${expanded ? "Hide" : "Show"} status options for ${result.title}`}
          className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-line text-accent transition-all duration-200 active:bg-raised ${
            expanded ? "rotate-45 bg-accent/15" : ""
          }`}
        >
          <IconPlus className="h-5 w-5" />
        </button>
      </div>
    </div>
  );
}

// Rows are memoized: Search re-renders on every store emit and every keystroke.
// Cached results, library items and App's open callback keep stable identities,
// so unchanged rows skip rendering entirely.
export default memo(MediaRow);
