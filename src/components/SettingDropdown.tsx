"use client";

import { useEffect, useId, useRef, useState, type FocusEvent, type KeyboardEvent } from "react";
import { flushSync } from "react-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { IconCheck, IconExpandDown, IconExpandUp, IconMinus, IconNext, IconSearch, IconSwap } from "./ui";

export interface SettingDropdownOption<T extends string> {
  value: T;
  label: string;
  /** Optional subtitle shown in the trigger row for this value. */
  hint?: string;
  /** Optional supporting line under the option label in the open listbox. */
  description?: string;
}

type SettingDropdownBaseProps<T extends string> = {
  label: string;
  options: readonly SettingDropdownOption<T>[];
  disabled?: boolean;
  className?: string;
  /** `compact` is the shorter filter-row treatment used by Discover filters. */
  variant?: "settings" | "compact";
  /** Overrides the value text in the trigger and open header (e.g. "2 selected"). */
  valueLabel?: string;
  /** Value shown when a multi-select has nothing selected. */
  noneLabel?: string;
  /** Closed-row value accent. Defaults to true; pass false for untouched filters. */
  emphasized?: boolean;
  /** Adds a list-filter search field inside the open panel. */
  searchPlaceholder?: string;
  /** Shown when the search filters out every option. */
  emptyLabel?: string;
  /** Compact closed-row indicator; defaults to a right chevron, `down` matches a standalone card row. */
  chevron?: "next" | "down";
  onOpenChange?: (open: boolean) => void;
};

export type SettingDropdownProps<T extends string> = SettingDropdownBaseProps<T> &
  (
    | { multiple?: false; value: T; onChange: (value: T) => void }
    | {
        multiple: true;
        value: readonly T[];
        /** Multi-select values rendered red as exclusions; included -> excluded -> off. */
        excludedValues?: readonly T[];
        onChange: (values: T[], excludedValues: T[]) => void;
      }
  );

function RowText({ label, hint }: { label: string; hint?: string }) {
  return (
    <span className="min-w-0">
      <span className="block text-[15px] font-medium text-fg">{label}</span>
      {hint ? <span className="mt-0.5 block truncate text-xs text-dim">{hint}</span> : null}
    </span>
  );
}

/**
 * Full-width glass dropdown shared by Settings rows and the Discover filter
 * rows (see docs/06-ui-design.md). Renders the trigger row and, when open, a
 * blurred panel anchored over the row: an elevated trigger header plus a
 * `role="listbox"` option list (optionally searchable, single or multi-select).
 */
export function SettingDropdown<T extends string>(props: SettingDropdownProps<T>) {
  const {
    label,
    options,
    disabled = false,
    className,
    variant = "settings",
    valueLabel,
    noneLabel = "Any",
    emphasized = true,
    searchPlaceholder,
    emptyLabel = "No matches.",
    chevron = "next",
    onOpenChange,
  } = props;
  const compact = variant === "compact";
  const multiple = props.multiple === true;
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const initialFocusIndex = useRef(0);
  const restoreFocus = useRef(false);
  const listId = useId();

  const selectedValues: readonly T[] = multiple ? props.value : [props.value];
  const excludedValues: readonly T[] = props.multiple ? (props.excludedValues ?? []) : [];
  const exclusionEnabled = props.multiple ? props.excludedValues !== undefined : false;
  const singleSelected = multiple
    ? undefined
    : (options.find((option) => option.value === selectedValues[0]) ?? options[0]);
  const selection = multiple
    ? selectedValues
    : singleSelected
      ? [singleSelected.value]
      : [];
  const excludedSelection = multiple ? excludedValues : [];
  const selectedCount = options.filter((option) => selection.includes(option.value)).length;
  const excludedCount = options.filter((option) => excludedSelection.includes(option.value)).length;
  const summary =
    valueLabel ??
    (singleSelected
      ? singleSelected.label
      : excludedCount
        ? selectedCount
          ? `${selectedCount} selected · ${excludedCount} excluded`
          : `${excludedCount} excluded`
        : selectedCount
          ? `${selectedCount} selected`
          : noneLabel);
  const expanded = open && !disabled && (multiple || !!singleSelected);
  const normalizedQuery = query.trim().toLowerCase();
  const visibleOptions =
    searchPlaceholder && normalizedQuery
      ? options.filter((option) => option.label.toLowerCase().includes(normalizedQuery))
      : options;

  const [prevDisabled, setPrevDisabled] = useState(disabled);
  if (disabled !== prevDisabled) {
    setPrevDisabled(disabled);
    if (disabled) {
      setOpen(false);
      setQuery("");
    }
  }

  useEffect(() => {
    if (!expanded) return;
    if (searchPlaceholder) return;
    const target = optionRefs.current[initialFocusIndex.current] ?? optionRefs.current[0];
    target?.focus({ preventScroll: true });
  }, [expanded, searchPlaceholder]);

  useEffect(() => {
    if (open || !restoreFocus.current) return;
    restoreFocus.current = false;
    if (!disabled) triggerRef.current?.focus({ preventScroll: true });
  }, [open, disabled]);

  useEffect(() => {
    if (!expanded) return;
    const onPointerDown = (event: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        restoreFocus.current = false;
        setOpen(false);
        setQuery("");
        onOpenChange?.(false);
      }
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => document.removeEventListener("pointerdown", onPointerDown, true);
  }, [expanded, onOpenChange]);

  if (!multiple && !singleSelected) return null;

  const changeOpen = (next: boolean) => {
    setOpen(next);
    if (!next) setQuery("");
    onOpenChange?.(next);
  };

  const openMenu = () => {
    initialFocusIndex.current = Math.max(
      0,
      options.findIndex((option) => selection.includes(option.value) || excludedSelection.includes(option.value)),
    );
    setQuery("");
    if (searchPlaceholder) {
      // Commit synchronously so mobile Safari keeps focus() inside the tap's
      // user gesture and opens the keyboard on the first tap (see History's
      // filter bar and FolderDrawer's inline rename).
      flushSync(() => changeOpen(true));
      searchRef.current?.focus({ preventScroll: true });
      return;
    }
    changeOpen(true);
  };

  const close = (returnFocus: boolean) => {
    restoreFocus.current = returnFocus;
    changeOpen(false);
  };

  const choose = (option: SettingDropdownOption<T>) => {
    if (multiple) {
      const isIncluded = selection.includes(option.value);
      const isExcluded = excludedSelection.includes(option.value);
      let nextIncluded = [...selection];
      let nextExcluded = [...excludedSelection];
      if (isExcluded) {
        nextExcluded = nextExcluded.filter((value) => value !== option.value);
      } else if (isIncluded) {
        nextIncluded = nextIncluded.filter((value) => value !== option.value);
        if (exclusionEnabled) nextExcluded = [...nextExcluded, option.value];
      } else {
        nextIncluded = [...nextIncluded, option.value];
      }
      props.onChange(nextIncluded, nextExcluded);
      return;
    }
    props.onChange(option.value as T);
    close(true);
  };

  const moveFocus = (step: number | "first" | "last") => {
    const count = visibleOptions.length;
    if (!count) return;
    const current = optionRefs.current.findIndex((el) => el === document.activeElement);
    let next: number;
    if (step === "first") next = 0;
    else if (step === "last") next = count - 1;
    else next = ((current < 0 ? initialFocusIndex.current : current) + step + count) % count;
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
        openMenu();
      }
      return;
    }
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      close(true);
      return;
    }
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (searchPlaceholder && event.target === searchRef.current) {
        moveFocus(event.key === "ArrowDown" ? "first" : "last");
      } else {
        moveFocus(event.key === "ArrowDown" ? 1 : -1);
      }
      return;
    }
    if (event.key === "Home" || event.key === "End") {
      if (event.target === searchRef.current) return;
      event.preventDefault();
      moveFocus(event.key === "Home" ? "first" : "last");
    }
  };

  const handleBlur = (event: FocusEvent<HTMLDivElement>) => {
    if (!expanded) return;
    const next = event.relatedTarget;
    if (next instanceof Node && rootRef.current?.contains(next)) return;
    restoreFocus.current = false;
    changeOpen(false);
  };

  const rowBase = compact
    ? "flex h-auto min-h-14 w-full items-center justify-between gap-3 whitespace-normal rounded-none border-0 bg-transparent px-4 py-3 text-left font-normal text-fg"
    : "flex h-auto min-h-16 w-full items-center justify-between gap-3 whitespace-normal rounded-none border-0 bg-transparent px-4 py-3 text-left font-normal text-fg";
  const triggerLabel = compact ? (
    <span className="min-w-0 text-[14px] font-medium text-fg">{label}</span>
  ) : (
    <RowText label={label} hint={singleSelected?.hint} />
  );
  const closedValueTone =
    compact && !emphasized ? "text-dim" : "text-accent";
  const overlayClass = cn(
    "absolute -inset-x-px -top-px z-40 overflow-hidden rounded-2xl border border-white/15 bg-surface/75 backdrop-blur-2xl",
    !compact && "shadow-[0_0_0_0_transparent] shadow-[0_24px_48px_rgba(0,0,0,0.75)]",
  );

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
      {expanded ? (
        <div aria-hidden="true" className={cn(rowBase, "pointer-events-none opacity-0")}>
          {triggerLabel}
          <span className={cn("flex shrink-0 items-center gap-1.5 text-[14px] font-medium", closedValueTone)}>
            {summary}
            {compact ? (
              chevron === "down" ? (
                <IconExpandDown className="size-4 shrink-0 text-dim" />
              ) : (
                <IconNext className="size-4 shrink-0 text-dim" />
              )
            ) : (
              <IconSwap className="size-4 shrink-0 text-dim" />
            )}
          </span>
        </div>
      ) : (
        <Button
          ref={triggerRef}
          type="button"
          variant="ghost"
          aria-haspopup="listbox"
          aria-expanded={false}
          disabled={disabled}
          onClick={openMenu}
          className={cn(
            rowBase,
            compact
              ? "hover:bg-raised/90 active:bg-raised focus-visible:border-transparent focus-visible:shadow-[inset_0_0_0_2px_var(--color-accent)] focus-visible:ring-0 dark:hover:bg-raised/90"
              : "hover:bg-transparent active:bg-raised dark:hover:bg-transparent",
          )}
        >
          {triggerLabel}
          <span className={cn("flex shrink-0 items-center gap-1.5 text-[14px] font-medium", closedValueTone)}>
            {summary}
            {compact ? (
              chevron === "down" ? (
                <IconExpandDown className="size-4 shrink-0 text-dim" />
              ) : (
                <IconNext className="size-4 shrink-0 text-dim" />
              )
            ) : (
              <IconSwap className="size-4 shrink-0 text-dim" />
            )}
          </span>
        </Button>
      )}

      {expanded ? (
        <div className={overlayClass}>
          <Button
            type="button"
            variant="ghost"
            aria-haspopup="listbox"
            aria-expanded="true"
            aria-controls={listId}
            onClick={() => close(true)}
            className={cn(
              "flex h-auto w-full items-center justify-between gap-3 whitespace-normal rounded-none border-0 border-b border-white/10 bg-white/[0.03] px-4 py-3 text-left font-normal text-fg hover:bg-white/[0.03] focus-visible:border-b-white/10 focus-visible:shadow-[inset_0_0_0_2px_var(--color-accent)] focus-visible:ring-0 active:bg-white/[0.05] aria-expanded:bg-white/[0.03] aria-expanded:text-fg dark:hover:bg-white/[0.03]",
              compact ? "min-h-14" : "min-h-16",
            )}
          >
            {triggerLabel}
            <span className="flex shrink-0 items-center gap-1.5 text-[14px] font-medium text-accent">
              {summary}
              <IconExpandUp className="size-4 shrink-0 text-accent" />
            </span>
          </Button>

          {searchPlaceholder ? (
            <div className="px-2 pt-2">
              <label className="flex h-10 items-center gap-2 rounded-full border border-line bg-raised/70 px-3 focus-within:ring-1 focus-within:ring-accent/60">
                <IconSearch className="size-3.5 shrink-0 text-dim" />
                <Input
                  ref={searchRef}
                  type="search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder={searchPlaceholder}
                  aria-label={searchPlaceholder}
                  aria-controls={listId}
                  autoComplete="off"
                  autoCorrect="off"
                  spellCheck={false}
                  className="h-auto w-full min-w-0 rounded-full border-0 bg-transparent p-0 text-base text-fg outline-none placeholder:text-dim focus-visible:border-transparent focus-visible:ring-0 dark:bg-transparent md:text-[13px]"
                />
              </label>
            </div>
          ) : null}

          <div
            id={listId}
            role="listbox"
            aria-label={label}
            aria-multiselectable={multiple || undefined}
            className={
              compact
                ? "no-scrollbar flex max-h-[min(50dvh,20rem)] flex-col gap-0.5 overflow-y-auto overscroll-contain p-1.5"
                : "p-1.5"
            }
          >
            {visibleOptions.length === 0 ? (
              <p className="px-3 py-2 text-[13px] text-dim">{emptyLabel}</p>
            ) : null}
            {visibleOptions.map((option, index) => {
              const isIncluded = selection.includes(option.value);
              const isExcluded = excludedSelection.includes(option.value);
              const isActive = isIncluded || isExcluded;
              return (
                <Button
                  key={option.value}
                  ref={(el) => {
                    optionRefs.current[index] = el;
                  }}
                  type="button"
                  variant="ghost"
                  role="option"
                  aria-selected={isActive}
                  aria-label={isExcluded ? `${option.label}, excluded` : undefined}
                  tabIndex={-1}
                  onClick={() => choose(option)}
                  className={cn(
                    "flex w-full items-center justify-between gap-3 whitespace-normal rounded-xl border-0 text-left font-normal active:translate-y-0 focus-visible:border-accent/60 focus-visible:ring-2 focus-visible:ring-accent/40",
                    compact
                      ? "h-10 min-h-10 px-3 py-0"
                      : "mt-0.5 h-auto min-h-12 px-3 py-2 first:mt-0",
                    isExcluded
                      ? "bg-danger/15 text-danger hover:bg-danger/15 active:bg-danger/15 dark:hover:bg-danger/15"
                      : isIncluded
                        ? "bg-accent/15 text-accent hover:bg-accent/15 active:bg-accent/15 dark:hover:bg-accent/15"
                        : "bg-transparent text-fg hover:bg-white/[0.05] active:bg-white/[0.08] dark:hover:bg-white/[0.05]",
                  )}
                >
                  {compact ? (
                    <span
                      className={cn(
                        "truncate text-[14px] font-medium",
                        isExcluded ? "text-danger" : isIncluded ? "text-accent" : "text-fg",
                      )}
                    >
                      {option.label}
                    </span>
                  ) : (
                    <span className="min-w-0">
                      <span
                        className={cn(
                          "block text-[14px] font-medium",
                          isExcluded ? "text-danger" : isIncluded ? "text-accent" : "text-fg",
                        )}
                      >
                        {option.label}
                      </span>
                      {option.description ? (
                        <span
                          className={cn(
                            "block text-[11px]",
                            isExcluded ? "text-danger/80" : isIncluded ? "text-fg/80" : "text-dim",
                          )}
                        >
                          {option.description}
                        </span>
                      ) : null}
                    </span>
                  )}
                  {isExcluded ? (
                    <IconMinus className="size-4 shrink-0 text-danger" />
                  ) : isIncluded ? (
                    <IconCheck className="size-4 shrink-0 text-accent" />
                  ) : null}
                </Button>
              );
            })}
          </div>
        </div>
      ) : null}
    </div>
  );
}
