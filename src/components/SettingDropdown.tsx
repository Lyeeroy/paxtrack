"use client";

import { useEffect, useId, useRef, useState, type FocusEvent, type KeyboardEvent } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { IconCheck, IconExpandUp, IconSwap } from "./ui";

export interface SettingDropdownOption<T extends string> {
  value: T;
  label: string;
  /** Optional subtitle shown in the trigger row for this value. */
  hint?: string;
  /** Optional supporting line under the option label in the open listbox. */
  description?: string;
}

function RowText({ label, hint }: { label: string; hint?: string }) {
  return (
    <span className="min-w-0">
      <span className="block text-[15px] font-medium text-fg">{label}</span>
      {hint ? <span className="mt-0.5 block truncate text-xs text-dim">{hint}</span> : null}
    </span>
  );
}

/**
 * Full-width glass dropdown for Settings rows (see docs/06-ui-design.md).
 * Renders the trigger row and, when open, a blurred panel anchored over the
 * row: an elevated trigger header plus a `role="listbox"` option list.
 */
export function SettingDropdown<T extends string>({
  label,
  value,
  options,
  onChange,
  disabled = false,
  className,
}: {
  label: string;
  value: T;
  options: readonly SettingDropdownOption<T>[];
  onChange: (value: T) => void;
  disabled?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const listId = useId();
  const selected = options.find((option) => option.value === value) ?? options[0];
  const selectedIndex = Math.max(
    0,
    options.findIndex((option) => option.value === selected?.value),
  );
  const expanded = open && !disabled && !!selected;

  if (disabled && open) setOpen(false);

  useEffect(() => {
    if (!expanded) return;
    const target = optionRefs.current[selectedIndex] ?? optionRefs.current[0];
    target?.focus({ preventScroll: true });
  }, [expanded, selectedIndex]);

  useEffect(() => {
    if (!expanded) return;
    const onPointerDown = (event: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => document.removeEventListener("pointerdown", onPointerDown, true);
  }, [expanded]);

  if (!selected) return null;

  const close = (restoreFocus: boolean) => {
    setOpen(false);
    if (restoreFocus) triggerRef.current?.focus({ preventScroll: true });
  };

  const choose = (next: T) => {
    onChange(next);
    close(true);
  };

  const moveFocus = (step: number | "first" | "last") => {
    const count = options.length;
    if (!count) return;
    const current = optionRefs.current.findIndex((el) => el === document.activeElement);
    let next: number;
    if (step === "first") next = 0;
    else if (step === "last") next = count - 1;
    else next = ((current < 0 ? selectedIndex : current) + step + count) % count;
    optionRefs.current[next]?.focus({ preventScroll: true });
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!expanded) {
      if (
        !disabled &&
        event.target === triggerRef.current &&
        (event.key === "ArrowDown" || event.key === "ArrowUp")
      ) {
        event.preventDefault();
        setOpen(true);
      }
      return;
    }
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      close(true);
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      moveFocus(1);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      moveFocus(-1);
    } else if (event.key === "Home") {
      event.preventDefault();
      moveFocus("first");
    } else if (event.key === "End") {
      event.preventDefault();
      moveFocus("last");
    }
  };

  const handleBlur = (event: FocusEvent<HTMLDivElement>) => {
    if (!expanded) return;
    const next = event.relatedTarget;
    if (next instanceof Node && rootRef.current?.contains(next)) return;
    setOpen(false);
  };

  return (
    <div
      ref={rootRef}
      onBlur={handleBlur}
      onKeyDown={handleKeyDown}
      className={cn(
        "relative [&:first-child>button]:rounded-t-2xl [&:last-child>button]:rounded-b-2xl",
        className,
      )}
    >
      <Button
        ref={triggerRef}
        type="button"
        variant="ghost"
        aria-haspopup="listbox"
        aria-expanded={expanded}
        aria-controls={expanded ? listId : undefined}
        disabled={disabled}
        tabIndex={expanded ? -1 : undefined}
        onClick={() => {
          if (expanded) close(true);
          else setOpen(true);
        }}
        className="flex h-auto min-h-16 w-full items-center justify-between gap-3 whitespace-normal rounded-none border-0 bg-transparent px-4 py-3 text-left font-normal text-fg hover:bg-transparent active:bg-raised aria-expanded:bg-raised/70 aria-expanded:text-fg dark:hover:bg-transparent"
      >
        <RowText label={label} hint={selected.hint} />
        <span className="flex shrink-0 items-center gap-1.5 text-[14px] font-medium text-accent">
          {selected.label}
          <IconSwap className={cn("size-4 shrink-0", expanded ? "text-accent" : "text-dim")} />
        </span>
      </Button>

      {expanded ? (
        <div className="absolute -inset-x-px -top-px z-40 overflow-hidden rounded-2xl border border-white/15 bg-surface/75 shadow-[0_24px_48px_rgba(0,0,0,0.75)] backdrop-blur-2xl">
          <Button
            type="button"
            variant="ghost"
            aria-haspopup="listbox"
            aria-expanded="true"
            aria-controls={listId}
            onClick={() => close(true)}
            className="flex h-auto min-h-16 w-full items-center justify-between gap-3 whitespace-normal rounded-none border-0 border-b border-white/10 bg-white/[0.03] px-4 py-3 text-left font-normal text-fg hover:bg-white/[0.03] active:bg-white/[0.05] dark:hover:bg-white/[0.03]"
          >
            <RowText label={label} hint={selected.hint} />
            <span className="flex shrink-0 items-center gap-1.5 text-[14px] font-medium text-accent">
              {selected.label}
              <IconExpandUp className="size-4 shrink-0 text-accent" />
            </span>
          </Button>

          <div id={listId} role="listbox" aria-label={label} className="p-1.5">
            {options.map((option, index) => {
              const isSelected = option.value === selected.value;
              return (
                <Button
                  key={option.value}
                  ref={(el) => {
                    optionRefs.current[index] = el;
                  }}
                  type="button"
                  variant="ghost"
                  role="option"
                  aria-selected={isSelected}
                  tabIndex={-1}
                  onClick={() => choose(option.value)}
                  className={cn(
                    "mt-0.5 flex h-auto min-h-12 w-full items-center justify-between gap-3 whitespace-normal rounded-xl border-0 px-3 py-2 text-left font-normal first:mt-0 active:translate-y-0 focus-visible:border-accent/60 focus-visible:ring-2 focus-visible:ring-accent/40",
                    isSelected
                      ? "bg-accent/15 text-accent hover:bg-accent/15 active:bg-accent/15 dark:hover:bg-accent/15"
                      : "bg-transparent text-fg hover:bg-white/[0.05] active:bg-white/[0.08] dark:hover:bg-white/[0.05]",
                  )}
                >
                  <span className="min-w-0">
                    <span
                      className={cn(
                        "block text-[14px] font-medium",
                        isSelected ? "text-accent" : "text-fg",
                      )}
                    >
                      {option.label}
                    </span>
                    {option.description ? (
                        <span
                          className={cn(
                            "block text-[11px]",
                            isSelected ? "text-fg/80" : "text-dim",
                          )}
                        >
                          {option.description}
                        </span>
                      ) : null}
                  </span>
                  {isSelected ? <IconCheck className="size-4 shrink-0 text-accent" /> : null}
                </Button>
              );
            })}
          </div>
        </div>
      ) : null}
    </div>
  );
}
