"use client";

import { useEffect, useMemo, useReducer, useRef, useState } from "react";
import {
  activeFilterCount,
  DEFAULT_DISCOVER_FILTERS,
  detectWatchRegion,
  FALLBACK_PROVIDERS,
  FALLBACK_REGIONS,
  GENRES,
  LANGUAGES,
  normalizeFilters,
  providerLabel,
  RATINGS,
  registerProviderNames,
  savePreferredWatchRegion,
  type DiscoverFilters,
  type WatchProvider,
} from "@/lib/discover";
import { useExternalStore } from "@/lib/external-store";
import {
  clearDiscoverHistory,
  describeDiscoverFilters,
  recordDiscoverFilters,
  toggleDiscoverHistoryStar,
  useDiscoverFilterHistory,
} from "@/lib/filter-history";
import { snapIndex, snapJump } from "@/lib/snap";
import { haptic } from "@/lib/toast";
import type { MediaType } from "@/lib/types";
import { cn } from "@/lib/utils";
import {
  Empty,
  IconCheck,
  IconClose,
  IconExpandDown,
  IconExpandUp,
  IconFilterList,
  IconHistory,
  IconWatch,
  posterUrl,
  SectionHeading,
} from "@/components/ui";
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
import { Star, XIcon } from "lucide-react";
import NavCapsule, { type NavEntry } from "./NavCapsule";
import {
  FilterCombobox,
  FilterMultiCombobox,
  FilterSection,
  FilterToggle,
  FilterYearRange,
  type FilterOption,
} from "./FilterControls";

type Page = "filters" | "streaming" | "history";

const PAGES: readonly NavEntry<Page>[] = [
  { id: "filters", label: "Filters", Icon: IconFilterList },
  { id: "streaming", label: "Streaming", Icon: IconWatch },
  { id: "history", label: "History", Icon: IconHistory },
];

const TYPES: FilterOption<DiscoverFilters["type"]>[] = [
  { value: "tv", label: "TV series" },
  { value: "movie", label: "Movies" },
];

const RATING_OPTIONS: FilterOption<string>[] = RATINGS.map((rating) => ({
  value: String(rating),
  label: rating ? `${rating}+` : "Any",
}));

const LANGUAGE_OPTIONS: FilterOption<string>[] = [
  { value: "", label: "Any language" },
  ...LANGUAGES.map((language) => ({ value: language.code, label: language.label })),
];

const DEFAULT_REGION_OPTIONS: FilterOption<string>[] = FALLBACK_REGIONS.map((r) => ({
  value: r.code,
  label: r.label,
}));

const providerCache = new Map<string, WatchProvider[]>();
const providerInflight = new Map<string, Promise<void>>();
let cachedRegions: FilterOption<string>[] | null = null;

const regionListeners = new Set<() => void>();

function usePreferredRegion(): string {
  return useExternalStore(
    (cb) => {
      regionListeners.add(cb);
      return () => {
        regionListeners.delete(cb);
      };
    },
    detectWatchRegion,
    () => "US",
  );
}

function updatePreferredRegion(region: string) {
  savePreferredWatchRegion(region);
  regionListeners.forEach((cb) => cb());
}

function formatRegionFallback(code: string): string {
  try {
    return new Intl.DisplayNames(["en"], { type: "region" }).of(code) ?? code;
  } catch {
    return code;
  }
}

async function ensureProvidersLoaded(type: MediaType, region: string, onDone: () => void) {
  const key = `${type}:${region}`;
  if (providerCache.has(key) && cachedRegions) return;
  const existing = providerInflight.get(key);
  if (existing) {
    await existing;
    onDone();
    return;
  }
  const task = (async () => {
    try {
      const res = await fetch(`/api/tmdb/providers?type=${type}&region=${encodeURIComponent(region)}`);
      if (!res.ok) return;
      const data = (await res.json()) as {
        region?: string;
        providers?: WatchProvider[];
        regions?: { code: string; label: string }[];
      };
      if (Array.isArray(data.providers) && data.providers.length) {
        registerProviderNames(data.providers);
        providerCache.set(
          `${type}:${data.region || region}`,
          data.providers.map((p) => ({
            id: String(p.id),
            label: String(p.label),
            logo: typeof p.logo === "string" && p.logo ? p.logo : null,
          })),
        );
      }
      if (Array.isArray(data.regions) && data.regions.length) {
        cachedRegions = data.regions.map((r) => ({ value: r.code, label: r.label }));
      }
    } catch {
      // Offline / transient network error: keep curated fallback lists.
    } finally {
      providerInflight.delete(key);
    }
  })();
  providerInflight.set(key, task);
  await task;
  onDone();
}

function ProviderLogo({ path, label }: { path: string | null; label: string }) {
  const src = posterUrl(path, 92);
  return (
    <span className="flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-surface text-xs font-semibold text-dim">
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element -- TMDB CDN logo thumbnails bypass Next image optimizer (see 04-conventions.md)
        <img
          src={src}
          alt=""
          width={44}
          height={44}
          loading="lazy"
          decoding="async"
          draggable={false}
          className="size-full select-none object-cover [-webkit-user-drag:none]"
        />
      ) : (
        label.slice(0, 2).toUpperCase()
      )}
    </span>
  );
}

/**
 * Discover filter drawer modeled after InfoDrawer: an expandable bottom sheet
 * with a native horizontal scroll-snap pager and a floating NavCapsule tab bar
 * switching between Filters, Streaming (platform logo grid), and History.
 */
export function DiscoverFilterSheet({
  open,
  onClose,
  filters,
  onChange,
}: {
  open: boolean;
  onClose: () => void;
  filters: DiscoverFilters;
  onChange: (f: DiscoverFilters) => void;
}) {
  const [page, setPage] = useState<Page>("filters");
  const [expanded, setExpanded] = useState(false);
  const pager = useRef<HTMLDivElement | null>(null);
  const jumping = useRef(false);
  const [, bump] = useReducer((n: number) => n + 1, 0);
  const history = useDiscoverFilterHistory();
  const preferredRegion = usePreferredRegion();
  const activeRegion = filters.watchRegion || preferredRegion;
  const activeType: MediaType = filters.type || "tv";
  const set = (patch: Partial<DiscoverFilters>) => onChange(normalizeFilters({ ...filters, ...patch }));
  const count = activeFilterCount(filters);

  useEffect(() => {
    if (open && pager.current) pager.current.scrollLeft = 0;
  }, [open]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void ensureProvidersLoaded(activeType, activeRegion, () => {
      if (!cancelled) bump();
    });
    return () => {
      cancelled = true;
    };
  }, [open, activeType, activeRegion]);

  const close = () => {
    // Auto-remember the set the user just used; starring happens in the list.
    recordDiscoverFilters(filters);
    setPage("filters");
    setExpanded(false);
    onClose();
  };

  const applyHistory = (f: DiscoverFilters) => {
    if (f.watchRegion) updatePreferredRegion(f.watchRegion);
    onChange(f);
    recordDiscoverFilters(f);
    setPage("filters");
    setExpanded(false);
    onClose();
  };

  const onScroll = () => {
    const vp = pager.current;
    if (!vp || jumping.current || vp.clientWidth <= 0) return;
    const index = snapIndex(vp, PAGES.length);
    const next = PAGES[index].id;
    setPage((prev) => (prev === next ? prev : next));
  };

  const goToPage = (id: Page) => {
    const vp = pager.current;
    const index = PAGES.findIndex((entry) => entry.id === id);
    if (vp && index >= 0 && vp.clientWidth > 0) {
      jumping.current = true;
      snapJump(vp, "[data-snap-page]", index * vp.clientWidth, () => {
        jumping.current = false;
      });
    }
    setPage(id);
  };

  const genreOptions = useMemo<FilterOption<string>[]>(
    () => GENRES[activeType].map((genre) => ({ value: genre.id, label: genre.label })),
    [activeType],
  );

  const cachedProviderList = providerCache.get(`${activeType}:${activeRegion}`);
  const providerList = useMemo<WatchProvider[]>(() => {
    const base = cachedProviderList ?? FALLBACK_PROVIDERS;
    const missing = filters.providers
      .filter((id) => !base.some((p) => p.id === id))
      .map((id) => ({ id, label: providerLabel(id), logo: null }));
    return missing.length ? [...missing, ...base] : base;
  }, [cachedProviderList, filters.providers]);

  const regionOptions = useMemo<FilterOption<string>[]>(() => {
    const base = cachedRegions ?? DEFAULT_REGION_OPTIONS;
    if (base.some((o) => o.value === activeRegion)) return base;
    return [{ value: activeRegion, label: formatRegionFallback(activeRegion) }, ...base];
  }, [activeRegion]);

  const activeRegionLabel = regionOptions.find((o) => o.value === activeRegion)?.label ?? activeRegion;

  const toggleProvider = (id: string) => {
    haptic(8);
    const exists = filters.providers.includes(id);
    const nextProviders = exists
      ? filters.providers.filter((p) => p !== id)
      : [...filters.providers, id];
    const nextType: MediaType | "" = filters.type || (nextProviders.length ? "tv" : "");
    set({
      type: nextType,
      providers: nextProviders,
      watchRegion: nextProviders.length ? activeRegion : "",
    });
  };

  const description =
    page === "history"
      ? "Tap an entry to apply it"
      : page === "streaming"
        ? filters.providers.length
          ? `${filters.providers.length} platform${filters.providers.length === 1 ? "" : "s"} · ${activeRegionLabel}`
          : `Tap logos to filter · ${activeRegionLabel}`
        : filters.type
          ? "Results update as you choose"
          : "Pick TV or Movies to filter";

  return (
    <Drawer
      open={open}
      onOpenChange={(next) => {
        if (!next) close();
      }}
      showSwipeHandle
    >
      <DrawerContent
        className={cn(
          "mx-auto max-w-xl rounded-t-2xl border-line bg-surface [--drawer-content-max-height:calc(100dvh-1.5rem)]",
          expanded ? "[--drawer-content-height:calc(100dvh-1.5rem)]" : "[--drawer-content-height:min(78dvh,680px)]",
        )}
      >
        <DrawerHeader className="relative pb-0 text-left group-data-[swipe-axis=y]/drawer-popup:text-left">
          <div className="min-w-0 flex-1 pr-24">
            <div className="flex items-center gap-2">
              <DrawerTitle className="truncate text-[16px] font-semibold leading-tight text-fg">
                Discover filters
              </DrawerTitle>
              {count > 0 ? (
                <Badge
                  variant="secondary"
                  className="h-5 shrink-0 rounded-full px-1.5 text-[11px] tabular-nums text-accent"
                >
                  {count}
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
            aria-label={expanded ? "Collapse filters" : "Expand filters"}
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
          aria-label="Discover filter pages"
        >
          <section data-snap-page className="h-full w-full shrink-0 snap-start snap-always" aria-hidden={page !== "filters"}>
            <div
              className="no-scrollbar flex h-full flex-col gap-3 overflow-y-auto overscroll-contain px-4 pt-2 pb-[calc(env(safe-area-inset-bottom)+96px)]"
              style={{ touchAction: "pan-x pan-y" }}
              role="tabpanel"
              aria-label="Filters"
              aria-labelledby="discover-drawer-tab-filters"
            >
              <FilterSection title="Type">
                <FilterToggle
                  label="Type"
                  value={filters.type}
                  options={TYPES}
                  clearValue=""
                  onChange={(type) => (type ? set({ type }) : onChange(DEFAULT_DISCOVER_FILTERS))}
                />
              </FilterSection>

              {/* Native fieldset disabled is enough for Base UI inputs and buttons. */}
              <fieldset disabled={!filters.type} className="flex flex-col gap-3">
                <FilterSection title="Genre">
                  <FilterMultiCombobox
                    label="Genres"
                    placeholder="Add genre"
                    emptyLabel="No genres found."
                    disabled={!filters.type}
                    options={genreOptions}
                    values={filters.genre}
                    onChange={(genre) => set({ genre })}
                  />
                </FilterSection>

                <FilterSection title="Language">
                  <FilterCombobox
                    label="Original language"
                    value={filters.language}
                    options={LANGUAGE_OPTIONS}
                    disabled={!filters.type}
                    onChange={(language) => set({ language })}
                  />
                </FilterSection>

                <FilterSection title="Minimum rating">
                  <FilterToggle
                    label="Minimum rating"
                    value={String(filters.minRating)}
                    options={RATING_OPTIONS}
                    clearValue="0"
                    onChange={(minRating) => set({ minRating: Number(minRating) })}
                  />
                </FilterSection>

                <FilterSection title="Release years">
                  <FilterYearRange
                    from={filters.yearFrom}
                    to={filters.yearTo}
                    disabled={!filters.type}
                    onChange={(years) => set({ yearFrom: years.from, yearTo: years.to })}
                  />
                </FilterSection>
              </fieldset>

              <Button
                variant="ghost"
                type="button"
                onClick={() => onChange(DEFAULT_DISCOVER_FILTERS)}
                disabled={count === 0}
                className="mt-1 h-11 w-full shrink-0 rounded-xl bg-transparent px-0 text-[13px] font-normal text-dim hover:bg-transparent hover:text-fg active:bg-transparent active:opacity-70 disabled:text-faint/50 dark:hover:bg-transparent"
              >
                Reset filters
              </Button>
            </div>
          </section>

          <section data-snap-page className="h-full w-full shrink-0 snap-start snap-always" aria-hidden={page !== "streaming"}>
            <div
              className="no-scrollbar flex h-full flex-col gap-3 overflow-y-auto overscroll-contain px-4 pt-2 pb-[calc(env(safe-area-inset-bottom)+96px)]"
              style={{ touchAction: "pan-x pan-y" }}
              role="tabpanel"
              aria-label="Streaming"
              aria-labelledby="discover-drawer-tab-streaming"
            >
              <FilterSection title="Type">
                <FilterToggle
                  label="Type"
                  value={filters.type}
                  options={TYPES}
                  clearValue=""
                  onChange={(type) => (type ? set({ type }) : onChange(DEFAULT_DISCOVER_FILTERS))}
                />
              </FilterSection>

              <FilterSection title="Region">
                <FilterCombobox
                  label="Streaming region"
                  value={activeRegion}
                  options={regionOptions}
                  onChange={(watchRegion) => {
                    updatePreferredRegion(watchRegion);
                    if (filters.providers.length) set({ watchRegion });
                  }}
                />
              </FilterSection>

              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <SectionHeading>Platforms</SectionHeading>
                  {filters.providers.length ? (
                    <Badge
                      variant="outline"
                      render={
                        <button
                          type="button"
                          onClick={() => set({ providers: [], watchRegion: "" })}
                          className="h-7 cursor-pointer gap-1 rounded-full border-line px-2.5 text-[11px] text-dim active:bg-raised hover:text-fg"
                        />
                      }
                    >
                      <XIcon className="size-3" />
                      Clear
                    </Badge>
                  ) : null}
                </div>
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                  {providerList.map((p) => {
                    const selected = filters.providers.includes(p.id);
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => toggleProvider(p.id)}
                        aria-pressed={selected}
                        className={cn(
                          "relative flex min-h-[88px] flex-col items-center justify-center gap-1.5 rounded-2xl border p-2 text-center transition-colors active:scale-95",
                          selected
                            ? "border-accent bg-accent/15 text-fg"
                            : "border-line/70 bg-raised text-dim hover:border-line hover:text-fg",
                        )}
                      >
                        {selected ? (
                          <span
                            className="absolute right-1.5 top-1.5 flex size-4 items-center justify-center rounded-full bg-accent text-black"
                            aria-hidden="true"
                          >
                            <IconCheck className="size-2.5" />
                          </span>
                        ) : null}
                        <ProviderLogo path={p.logo} label={p.label} />
                        <span className="line-clamp-2 w-full text-[11px] font-medium leading-tight">
                          {p.label}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </section>

          <section data-snap-page className="h-full w-full shrink-0 snap-start snap-always" aria-hidden={page !== "history"}>
            <div
              className="no-scrollbar flex h-full flex-col overflow-y-auto overscroll-contain px-4 pt-2 pb-[calc(env(safe-area-inset-bottom)+96px)]"
              style={{ touchAction: "pan-x pan-y" }}
              role="tabpanel"
              aria-label="History"
              aria-labelledby="discover-drawer-tab-history"
            >
              {history.length ? (
                <>
                  <div className="flex items-center justify-between gap-2 pb-2">
                    <SectionHeading>Recent filters</SectionHeading>
                    <Badge
                      variant="outline"
                      render={
                        <button
                          type="button"
                          onClick={clearDiscoverHistory}
                          className="h-7 cursor-pointer gap-1 rounded-full border-line px-2.5 text-[11px] text-dim active:bg-raised hover:text-fg"
                        />
                      }
                    >
                      <XIcon className="size-3" />
                      Clear history
                    </Badge>
                  </div>
                  <ul className="divide-y divide-line/70">
                    {history.map((entry) => (
                      <li key={entry.id} className="flex items-center gap-1 border-b border-line/60 last:border-0">
                        <Button
                          variant="ghost"
                          type="button"
                          onClick={() => applyHistory(entry.filters)}
                          className="flex h-auto min-h-[52px] min-w-0 flex-1 flex-col items-start gap-0 whitespace-normal rounded-none px-0 py-2 text-left font-normal hover:bg-transparent active:opacity-80"
                        >
                          <span className="w-full break-words text-[14px] leading-snug text-fg">
                            {describeDiscoverFilters(entry.filters)}
                          </span>
                          <span className="mt-0.5 text-[11px] text-faint">
                            {entry.starred ? "Starred" : "Recent"}
                          </span>
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          type="button"
                          onClick={() => toggleDiscoverHistoryStar(entry.id)}
                          aria-label={entry.starred ? "Unstar filter" : "Star filter"}
                          aria-pressed={entry.starred}
                          className="size-11 shrink-0 rounded-full text-dim hover:bg-transparent hover:text-fg active:bg-raised"
                        >
                          <Star className={cn("size-5", entry.starred && "fill-accent text-accent")} />
                        </Button>
                      </li>
                    ))}
                  </ul>
                </>
              ) : (
                <Empty
                  className="my-auto px-0 py-6"
                  icon={<IconHistory className="size-5 text-faint" />}
                  title="No filter history yet"
                  hint="Filters you use are saved here. Star one to keep it."
                />
              )}
            </div>
          </section>
        </div>

        <NavCapsule
          variant="tab"
          idPrefix="discover-drawer-tab"
          items={PAGES}
          value={page}
          onNavigate={(id) => {
            haptic(8);
            goToPage(id);
          }}
          label="Discover filter sections"
          className="pointer-events-none absolute inset-x-0 bottom-0 z-10 flex justify-center px-3 pb-[calc(env(safe-area-inset-bottom)+10px)]"
        />
      </DrawerContent>
    </Drawer>
  );
}
