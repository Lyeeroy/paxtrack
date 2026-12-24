"use client";

import { useState, type ComponentProps, type ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Combobox,
  ComboboxChip,
  ComboboxChips,
  ComboboxChipsInput,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxValue,
  useComboboxAnchor,
} from "@/components/ui/combobox";
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerSwipeHandle,
  DrawerTitle,
} from "@/components/ui/drawer";
import { FieldLegend, FieldSet } from "@/components/ui/field";
import { Separator } from "@/components/ui/separator";
import { Slider } from "@/components/ui/slider";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { SNAP_DRAWER_CONTENT_CLASS } from "./useDrawerSnap";
import { cn } from "@/lib/utils";
import { IconClose } from "./ui";

export interface FilterOption<T extends string> {
  value: T;
  label: string;
}

/**
 * Shared shell for the Search and Discover filter sheets. The footer is always
 * laid out, so changing a filter never resizes the drawer: the panel is
 * content-sized, and a new row would move its top edge (ADR 0013).
 */
export function FilterDrawer({
  open,
  onClose,
  title,
  description,
  activeCount,
  resetLabel,
  onReset,
  resetDisabled,
  footerLeft,
  footerAction,
  footerBottom,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description: string;
  activeCount: number;
  resetLabel: string;
  onReset: () => void;
  /** Overrides the default "disabled when no filters" rule (e.g. a Back button). */
  resetDisabled?: boolean;
  /** Replaces the left reset button slot when provided. */
  footerLeft?: ReactNode;
  /** Pass null to hide the second slot entirely; undefined keeps the Done button. */
  footerAction?: ReactNode | null;
  /** Optional full-width control rendered below the main footer row. */
  footerBottom?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Drawer
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <DrawerContent
        className={cn(
          SNAP_DRAWER_CONTENT_CLASS,
          "pb-[calc(var(--app-bottom-inset,env(safe-area-inset-bottom))+12px)]",
        )}
      >
        <div className="pointer-events-auto absolute inset-x-0 top-0 z-10 rounded-t-[inherit] bg-surface/90 backdrop-blur-xl">
          <DrawerSwipeHandle />
          <DrawerHeader className="flex-row items-center justify-between gap-3 p-0 px-4 pt-1 pb-3 text-left md:gap-3 group-data-[swipe-axis=y]/drawer-popup:text-left">
            <div className="min-w-0 flex-1">
              <div className="flex min-w-0 items-center gap-2">
                <DrawerTitle className="min-w-0 max-w-full truncate text-[18px] font-semibold leading-tight tracking-tight text-fg">
                  {title}
                </DrawerTitle>
                {activeCount > 0 ? (
                  <Badge
                    variant="secondary"
                    className="h-5 shrink-0 rounded-full border border-line bg-raised/80 px-1.5 text-[11px] tabular-nums text-accent"
                  >
                    {activeCount}
                  </Badge>
                ) : null}
              </div>
              <DrawerDescription className="mt-0.5 truncate text-xs text-dim">{description}</DrawerDescription>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <DrawerClose
                aria-label="Close"
                className="flex size-11 shrink-0 items-center justify-center rounded-full text-dim hover:text-fg active:bg-raised"
              >
                <IconClose className="size-5" />
              </DrawerClose>
            </div>
          </DrawerHeader>
        </div>
        <div className="no-scrollbar flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto overscroll-contain px-4 pt-[90px] pb-3 scroll-pt-[90px]">{children}</div>
        <Separator className="shrink-0 bg-line/70" />
        <DrawerFooter className={cn("gap-1.5 px-4 pt-2.5", footerBottom ? "pb-0" : "pb-1")}>
          <div className="flex gap-2">
            {footerLeft !== undefined ? (
              footerLeft
            ) : (
              <Button
                variant="ghost"
                onClick={onReset}
                disabled={resetDisabled ?? activeCount === 0}
                className="h-11 flex-1 rounded-xl text-dim"
              >
                {resetLabel}
              </Button>
            )}
            {footerAction !== undefined ? (
              footerAction
            ) : (
              <DrawerClose
                className={cn(
                  buttonVariants({ variant: "default" }),
                  "h-11 flex-1 rounded-xl bg-fg text-black hover:bg-fg/90",
                )}
              >
                Done
              </DrawerClose>
            )}
          </div>
          {footerBottom}
        </DrawerFooter>
      </DrawerContent>
    </Drawer>
  );
}

/** A fieldset + legend keeps each filter group named for screen readers. */
export function FilterSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <FieldSet className="gap-1.5">
      <FieldLegend variant="label" className="mb-0 text-[11px] font-medium uppercase tracking-wider text-faint">
        {title}
      </FieldLegend>
      {children}
    </FieldSet>
  );
}

/**
 * Segmented shadcn ToggleGroup: one connected row, selected segment in the
 * app's `bg-fg` / black treatment. Base UI emits an empty array when the active
 * segment is tapped again; `clearValue` turns that into a real toggle-off.
 */
export function FilterToggle<T extends string>({
  label,
  value,
  options,
  clearValue,
  onChange,
  inline,
  variant = "default",
  columns = 2,
}: {
  label: string;
  value: T;
  options: readonly FilterOption<T>[];
  /** Emitted when the active segment is tapped again (e.g. "" or "all"). */
  clearValue?: T;
  onChange: (value: T) => void;
  /** Size to the segment labels instead of filling the row (for inline use). */
  inline?: boolean;
  /** `pill` is the rounded-full bordered segmented control used by Discover filters and Watch stats. */
  variant?: "default" | "pill";
  /** Grid columns for the `pill` variant (default 2; Watch stats media uses 4). */
  columns?: 2 | 4;
}) {
  const pill = variant === "pill";
  return (
    <ToggleGroup
      aria-label={label}
      value={[value]}
      onValueChange={(next) => {
        const picked = next[0];
        if (picked) onChange(picked as T);
        else if (clearValue !== undefined) onChange(clearValue);
      }}
      spacing={pill ? 1 : 0}
      className={cn(
        "flex",
        pill
          ? cn(
              "grid w-full gap-0 rounded-full border border-line bg-raised/60 p-1",
              columns === 4 ? "grid-cols-4" : "grid-cols-2",
            )
          : cn("rounded-xl bg-raised p-0.5", inline ? "w-auto shrink-0" : "w-full"),
      )}
    >
      {options.map((option) => (
        <ToggleGroupItem
          key={option.value}
          value={option.value}
          className={cn(
            pill
              ? "h-10 min-w-0 rounded-full px-2 text-[13px] font-medium text-dim hover:bg-transparent hover:text-fg aria-pressed:bg-accent aria-pressed:font-semibold aria-pressed:text-black aria-pressed:hover:bg-accent aria-pressed:hover:text-black"
              : "h-10 rounded-[10px] text-[13px] text-dim aria-pressed:bg-fg aria-pressed:font-medium aria-pressed:text-black aria-pressed:hover:bg-fg aria-pressed:hover:text-black",
            !pill && (inline ? "flex-none px-2.5" : "min-w-0 flex-1 px-1.5"),
          )}
        >
          <span className="truncate">{option.label}</span>
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}

/** Every focus or tap starts a fresh search: wipe the label, keep the selection. */
function clearInputOnFocus(event: { currentTarget: HTMLInputElement }) {
  const el = event.currentTarget;
  if (!el.value) return;
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  setter?.call(el, "");
  el.dispatchEvent(new Event("input", { bubbles: true }));
}

/**
 * Single-value shadcn Combobox (the docs' "custom items" pattern): object
 * values carry both the stored id and the displayed label. Tapping the field
 * wipes the label so typing starts fresh; the selection itself stays put.
 */
/** The shared popup body for filter comboboxes: empty state + option list. */
export function ComboboxPopup({
  children,
  emptyLabel = "No matches",
  ...contentProps
}: {
  children: (option: FilterOption<string>) => ReactNode;
  emptyLabel?: string;
} & Omit<ComponentProps<typeof ComboboxContent>, "children">) {
  return (
    <ComboboxContent {...contentProps} className="rounded-xl border-line bg-raised text-fg shadow-xl">
      <ComboboxEmpty className="px-3 py-2 text-[13px] text-dim">{emptyLabel}</ComboboxEmpty>
      <ComboboxList className="min-h-0 max-h-[min(50dvh,20rem,var(--available-height))]">{children}</ComboboxList>
    </ComboboxContent>
  );
}

export function FilterCombobox({
  label,
  value,
  options,
  disabled,
  onChange,
}: {
  label: string;
  value: string;
  options: readonly FilterOption<string>[];
  disabled?: boolean;
  onChange: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [prevDisabled, setPrevDisabled] = useState(disabled);
  if (disabled !== prevDisabled) {
    setPrevDisabled(disabled);
    if (disabled) setOpen(false);
  }
  const isOpen = open && !disabled;
  const selected = options.find((option) => option.value === value) ?? null;

  return (
    <Combobox
      disabled={disabled}
      modal={false}
      open={isOpen}
      onOpenChange={(next) => setOpen(!disabled && next)}
      items={options}
      value={selected}
      itemToStringValue={(option: FilterOption<string>) => option.label}
      onValueChange={(next) => {
        if (next && typeof next === "object" && "value" in next) {
          onChange((next as FilterOption<string>).value);
        }
      }}
    >
      <ComboboxInput
        aria-label={label}
        disabled={disabled}
        onFocus={clearInputOnFocus}
        onClick={(event) => {
          clearInputOnFocus(event);
          if (!disabled && !isOpen) setOpen(true);
        }}
        placeholder={options[0]?.label ?? label}
        className="h-11 w-full rounded-xl border-0 bg-raised px-1 has-[[data-slot=input-group-control]:focus-visible]:ring-1 has-[[data-slot=input-group-control]:focus-visible]:ring-accent/60 has-[:disabled]:opacity-50 [&_[data-slot=input-group-control]]:h-11 [&_[data-slot=input-group-control]]:px-2 [&_[data-slot=input-group-control]]:pr-9 [&_[data-slot=input-group-control]]:text-[16px] [&_[data-slot=input-group-control]]:text-fg [&_[data-slot=input-group-control]]:placeholder:text-dim"
      />
      <ComboboxPopup>
        {(option: FilterOption<string>) => (
          <ComboboxItem
            key={option.value}
            value={option}
            className="py-2.5 pr-8 pl-3 text-[15px] data-highlighted:bg-surface data-highlighted:text-fg focus:bg-surface focus:text-fg"
          >
            {option.label}
          </ComboboxItem>
        )}
      </ComboboxPopup>
    </Combobox>
  );
}

/**
 * Multi-select shadcn Combobox with removable chips and anchored popup,
 * shared across Genre and Streaming platform filters.
 */
export function FilterMultiCombobox({
  label,
  placeholder,
  emptyLabel,
  disabled,
  options,
  values,
  onChange,
}: {
  label: string;
  placeholder: string;
  emptyLabel: string;
  disabled?: boolean;
  options: readonly FilterOption<string>[];
  values: readonly string[];
  onChange: (values: string[]) => void;
}) {
  const anchor = useComboboxAnchor();
  const [open, setOpen] = useState(false);
  const [prevDisabled, setPrevDisabled] = useState(disabled);
  if (disabled !== prevDisabled) {
    setPrevDisabled(disabled);
    if (disabled) setOpen(false);
  }
  const isOpen = open && !disabled;
  const selected = options.filter((option) => values.includes(option.value));

  return (
    <Combobox
      multiple
      autoHighlight
      disabled={disabled}
      modal={false}
      open={isOpen}
      onOpenChange={(next) => setOpen(!disabled && next)}
      items={options}
      value={selected}
      itemToStringValue={(option: FilterOption<string>) => option.label}
      onValueChange={(next) =>
        onChange((next as FilterOption<string>[]).map((option) => option.value))
      }
    >
      <ComboboxChips
        ref={anchor}
        onClick={(event) => {
          if (disabled || isOpen) return;
          const target = event.target as HTMLElement | null;
          if (target?.closest('button, [data-slot="combobox-chip-remove"]')) return;
          setOpen(true);
        }}
        className="min-h-11 w-full rounded-xl border-0 bg-raised px-1.5 py-1 focus-within:ring-1 focus-within:ring-accent/60 has-[:disabled]:opacity-50 dark:has-disabled:bg-input/80"
      >
        <ComboboxValue>
          {(picked: FilterOption<string>[]) => (
            <>
              {picked.map((value) => (
                <ComboboxChip
                  key={value.value}
                  className="h-7 shrink-0 bg-fg/10 px-2 text-[13px] text-fg"
                >
                  {value.label}
                </ComboboxChip>
              ))}
              <ComboboxChipsInput
                aria-label={label}
                placeholder={placeholder}
                disabled={disabled}
                className="min-w-16 flex-1 bg-transparent text-[16px] text-fg outline-none placeholder:text-dim"
              />
            </>
          )}
        </ComboboxValue>
      </ComboboxChips>
      <ComboboxPopup anchor={anchor} emptyLabel={emptyLabel}>
        {(option: FilterOption<string>) => (
          <ComboboxItem
            key={option.value}
            value={option}
            className="py-2.5 pr-8 pl-3 text-[15px] data-highlighted:bg-surface data-highlighted:text-fg focus:bg-surface focus:text-fg"
          >
            {option.label}
          </ComboboxItem>
        )}
      </ComboboxPopup>
    </Combobox>
  );
}

const MIN_YEAR = 1990;
const MAX_YEAR = new Date().getFullYear() + 1;

/**
 * Release-year range as shadcn's documented two-thumb Slider. The endpoints
 * mean "no filter", so the parent keeps empty strings for an open-ended range.
 */
export function FilterYearRange({
  from,
  to,
  disabled,
  onChange,
  variant = "default",
}: {
  from: string;
  to: string;
  disabled?: boolean;
  onChange: (years: { from: string; to: string }) => void;
  /** `discover` renders the bordered Release years card used by Discover filters. */
  variant?: "default" | "discover";
}) {
  const value: [number, number] = [from ? Number(from) : MIN_YEAR, to ? Number(to) : MAX_YEAR];
  const label = !from && !to ? "Any year" : `${from || MIN_YEAR} – ${to || MAX_YEAR}`;
  const hasRange = Boolean(from || to);
  const slider = (
    <Slider
      aria-label="Release years"
      disabled={disabled}
      value={value}
      min={MIN_YEAR}
      max={MAX_YEAR}
      step={1}
      onValueChange={(next) => {
        const [lower, upper] = next as [number, number];
        onChange({
          from: lower > MIN_YEAR ? String(lower) : "",
          to: upper < MAX_YEAR ? String(upper) : "",
        });
      }}
      className={cn(
        "px-1 [&_[data-slot=slider-thumb]]:size-4 [&_[data-slot=slider-thumb]]:bg-fg",
        variant === "discover"
          ? "h-6 [&_[data-slot=slider-track]]:h-1.5 [&_[data-slot=slider-track]]:bg-surface [&_[data-slot=slider-range]]:bg-accent [&_[data-slot=slider-thumb]]:border-0 [&_[data-slot=slider-thumb]]:after:-inset-3.5"
          : "[&_[data-slot=slider-thumb]]:after:-inset-3",
      )}
    />
  );

  if (variant === "discover") {
    return (
      <fieldset
        disabled={disabled}
        aria-label="Release years"
        className="m-0 min-w-0 rounded-2xl border border-line bg-raised/60 px-4 py-3.5"
      >
        <div className="flex items-center justify-between gap-3">
          <span className="text-[11px] uppercase tracking-wider text-faint">Release years</span>
          <span className={cn("text-[13px] tabular-nums", hasRange ? "text-fg" : "text-dim")}>
            {label}
          </span>
        </div>
        <div className="mt-2">{slider}</div>
      </fieldset>
    );
  }

  return (
    <div className="flex flex-col gap-1.5">
      <p className="text-[13px] tabular-nums text-dim">{label}</p>
      {slider}
    </div>
  );
}
