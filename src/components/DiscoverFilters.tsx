"use client";

import { useEffect, useMemo, useReducer, useState } from "react";
import {
  activeFilterCount,
  DEFAULT_DISCOVER_FILTERS,
  detectWatchRegion,
  discoverCacheKey,
  FALLBACK_PROVIDERS,
  FALLBACK_REGIONS,
  GENRES,
  LANGUAGES,
  normalizeFilters,
  providerLabel,
  RATINGS,
  registerProviderNames,
  savePreferredWatchRegion,
  subscribePreferredWatchRegion,
  type DiscoverFilters,
  type DiscoverSort,
  type WatchProvider,
} from "@/lib/discover";
import { useExternalStore } from "@/lib/external-store";
import {
  clearDiscoverHistory,
  describeDiscoverFilters,
  recordDiscoverFilters,
  removeDiscoverHistoryEntry,
  renameDiscoverHistoryEntry,
  restoreDiscoverHistoryEntries,
  toggleDiscoverHistoryStar,
  useDiscoverFilterHistory,
  type DiscoverHistoryEntry,
} from "@/lib/filter-history";
import { haptic, showToast } from "@/lib/toast";
import type { MediaType } from "@/lib/types";
import { cn } from "@/lib/utils";
import {
  Empty,
  IconCheck,
  IconClose,
  IconFilterList,
  IconHistory,
  IconPencil,
  IconStar,
  IconWatch,
  posterUrl,
  SectionHeading,
  SwipeRow,
} from "@/components/ui";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import PagedDrawer, { type PagedDrawerPage } from "./PagedDrawer";
import {
  FilterCombobox,
  FilterSection,
  FilterToggle,
  FilterYearRange,
  type FilterOption,
} from "./FilterControls";
import { SettingDropdown } from "./SettingDropdown";

type Page = "filters" | "streaming" | "history";
type DropdownId = "sort" | "rating" | "language" | "genre";

const PAGES: readonly PagedDrawerPage<Page>[] = [
  { id: "filters", label: "Filters", panelLabel: "Filters", Icon: IconFilterList },
  { id: "streaming", label: "Streaming", panelLabel: "Streaming", Icon: IconWatch },
  { id: "history", label: "History", panelLabel: "History", Icon: IconHistory },
];

const TYPES: FilterOption<DiscoverFilters["type"]>[] = [
  { value: "tv", label: "TV series" },
  { value: "movie", label: "Movies" },
];

const SORTS: FilterOption<DiscoverSort>[] = [
  { value: "popularity", label: "Popular" },
  { value: "rating", label: "Top rated" },
  { value: "newest", label: "Newest" },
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

function formatRegionFallback(code: string): string {
  try {
    return new Intl.DisplayNames(["en"], { type: "region" }).of(code) ?? code;
  } catch {
    return code;
  }
}

type ProviderScope = MediaType | "all";

async function ensureProvidersLoaded(type: ProviderScope, region: string, onDone: () => void) {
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

function HistoryRow({
  entry,
  isActive,
  onApply,
  onToggleStar,
  onRemove,
}: {
  entry: DiscoverHistoryEntry;
  isActive: boolean;
  onApply: () => void;
  onToggleStar: () => void;
  onRemove: () => void;
}) {
  const summary = describeDiscoverFilters(entry.filters);
  return (
    <li className="border-b border-line/60 last:border-0">
      <SwipeRow
        contentClassName="bg-surface"
        leftTone="danger"
        onSwipeLeft={onRemove}
        leftLabel="Remove"
        onSwipeRight={onToggleStar}
        rightLabel={entry.starred ? "Unstar" : "Star"}
      >
        <div className="flex items-center gap-1 py-0.5">
          <Button
            variant="ghost"
            type="button"
            onClick={onApply}
            className="flex h-auto min-h-[52px] min-w-0 flex-1 flex-col items-start gap-0 whitespace-normal rounded-none px-0 py-2 text-left font-normal hover:bg-transparent active:opacity-80"
          >
            {entry.label ? (
              <>
                <span className="w-full truncate text-[15px] font-medium leading-snug text-fg">
                  {entry.label}
                </span>
                <span className="mt-0.5 w-full break-words text-xs leading-snug text-dim">
                  {summary}
                </span>
              </>
            ) : (
              <span className="w-full break-words text-[14px] leading-snug text-fg">
                {summary}
              </span>
            )}
            <span className="mt-0.5 flex items-center gap-1.5 text-[11px] text-faint">
              {isActive ? <span className="font-medium text-accent">Active</span> : null}
              {isActive ? <span aria-hidden="true">·</span> : null}
              <span>{entry.starred ? "Starred" : "Recent"}</span>
            </span>
          </Button>
          <Button
            variant="ghost"
            size="icon"
            type="button"
            onClick={onToggleStar}
            aria-label={entry.starred ? "Unstar filter" : "Star filter"}
            aria-pressed={entry.starred}
            className="size-11 shrink-0 rounded-full text-dim hover:bg-transparent hover:text-fg active:bg-raised"
          >
            <IconStar className={cn("size-5", entry.starred && "fill-accent text-accent")} />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            type="button"
            onClick={onRemove}
            aria-label="Remove from history"
            className="size-11 shrink-0 rounded-full text-faint hover:bg-transparent hover:text-danger active:bg-raised active:text-danger"
          >
            <IconClose className="size-4" />
          </Button>
        </div>
      </SwipeRow>
    </li>
  );
}

function HistoryEditRow({
  entry,
  onEditFilters,
  onToggleStar,
  onRemove,
}: {
  entry: DiscoverHistoryEntry;
  onEditFilters: () => void;
  onToggleStar: () => void;
  onRemove: () => void;
}) {
  const [draft, setDraft] = useState(entry.label ?? "");
  const summary = describeDiscoverFilters(entry.filters);

  return (
    <li className="flex flex-col gap-2 border-b border-line/60 py-3 last:border-0">
      <div className="flex items-center gap-2">
        <label className="flex h-11 min-w-0 flex-1 items-center gap-1 overflow-hidden rounded-xl bg-raised px-3 focus-within:ring-1 focus-within:ring-accent/60">
          <Input
            type="text"
            value={draft}
            maxLength={80}
            onChange={(e) => {
              const next = e.target.value;
              setDraft(next);
              renameDiscoverHistoryEntry(entry.id, next);
            }}
            onBlur={() => setDraft((d) => d.trim())}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.currentTarget.blur();
            }}
            placeholder="Name this filter set"
            aria-label="Filter set name"
            className="h-full min-w-0 flex-1 rounded-none border-0 bg-transparent px-0 py-0 text-[16px] text-fg outline-none placeholder:text-faint focus-visible:border-transparent focus-visible:ring-0 md:text-[16px] dark:bg-transparent"
          />
          {draft ? (
            <Button
              variant="ghost"
              size="icon"
              type="button"
              onClick={() => {
                setDraft("");
                renameDiscoverHistoryEntry(entry.id, "");
              }}
              aria-label="Clear filter name"
              className="-mr-2 size-9 shrink-0 rounded-full text-dim hover:bg-transparent hover:text-fg active:bg-surface"
            >
              <IconClose className="size-4" />
            </Button>
          ) : null}
        </label>
        <Button
          variant="ghost"
          size="icon"
          type="button"
          onClick={onToggleStar}
          aria-label={entry.starred ? "Unstar filter" : "Star filter"}
          aria-pressed={entry.starred}
          className="size-11 shrink-0 rounded-full text-dim hover:bg-transparent hover:text-fg active:bg-raised"
        >
          <IconStar className={cn("size-5", entry.starred && "fill-accent text-accent")} />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          type="button"
          onClick={onRemove}
          aria-label="Remove from history"
          className="size-11 shrink-0 rounded-full text-danger/80 hover:bg-transparent hover:text-danger active:bg-danger/15"
        >
          <IconClose className="size-4" />
        </Button>
      </div>
      <div className="flex items-center justify-between gap-3">
        <p className="min-w-0 flex-1 break-words text-xs leading-snug text-dim">{summary}</p>
        <Button
          variant="ghost"
          type="button"
          onClick={onEditFilters}
          className="h-9 shrink-0 gap-1.5 rounded-full border border-line bg-raised px-3 text-xs font-medium text-fg hover:bg-raised active:scale-95"
        >
          <IconPencil className="size-3.5 text-accent" />
          Edit filters
        </Button>
      </div>
    </li>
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
  const [editingHistory, setEditingHistory] = useState(false);
  const [openDropdown, setOpenDropdown] = useState<DropdownId | null>(null);
  const [prevOpen, setPrevOpen] = useState(open);
  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open) {
      setPage("filters");
      setEditingHistory(false);
      setOpenDropdown(null);
    }
  }
  const [, bump] = useReducer((n: number) => n + 1, 0);
  const history = useDiscoverFilterHistory();
  const isEditingHistory = editingHistory && history.length > 0;
  const preferredRegion = useExternalStore(subscribePreferredWatchRegion, detectWatchRegion, () => "US");
  const activeRegion = filters.watchRegion || preferredRegion;
  const activeType: MediaType = filters.type || "tv";
  const providerScope: ProviderScope = filters.type || "all";
  const set = (patch: Partial<DiscoverFilters>) => onChange(normalizeFilters({ ...filters, ...patch }));
  const count = activeFilterCount(filters);
  const currentFilterKey = count > 0 ? discoverCacheKey(filters) : "";
  const starredHistory = useMemo(() => history.filter((e) => e.starred), [history]);
  const recentHistory = useMemo(() => history.filter((e) => !e.starred), [history]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void ensureProvidersLoaded(providerScope, activeRegion, () => {
      if (!cancelled) bump();
    });
    return () => {
      cancelled = true;
    };
  }, [open, providerScope, activeRegion]);

  const close = () => {
    // Auto-remember the set the user just used; starring happens in the list.
    recordDiscoverFilters(filters);
    onClose();
  };

  const applyHistory = (f: DiscoverFilters) => {
    if (f.watchRegion) savePreferredWatchRegion(f.watchRegion);
    onChange(f);
    recordDiscoverFilters(f);
    onClose();
  };

  const editHistoryFilters = (f: DiscoverFilters) => {
    haptic(8);
    if (f.watchRegion) savePreferredWatchRegion(f.watchRegion);
    onChange(f);
    setEditingHistory(false);
    setPage("filters");
  };

  const toggleHistoryStar = (id: string) => {
    haptic(8);
    toggleDiscoverHistoryStar(id);
  };

  const removeHistoryRow = (id: string) => {
    const removed = removeDiscoverHistoryEntry(id);
    if (!removed) return;
    haptic(8);
    showToast("Removed from history", () => restoreDiscoverHistoryEntries([removed]));
  };

  const clearUnstarredHistory = () => {
    const removed = clearDiscoverHistory();
    if (!removed.length) return;
    haptic(8);
    showToast(`Cleared ${removed.length} recent`, () => restoreDiscoverHistoryEntries(removed));
  };

  const genreOptions = useMemo<FilterOption<string>[]>(
    () => GENRES[activeType].map((genre) => ({ value: genre.id, label: genre.label })),
    [activeType],
  );

  const cachedProviderList = providerCache.get(`${providerScope}:${activeRegion}`);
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

  const handleDropdownOpen = (id: DropdownId, next: boolean) => {
    setOpenDropdown((current) => (next ? id : current === id ? null : current));
  };

  const activeRegionLabel = regionOptions.find((o) => o.value === activeRegion)?.label ?? activeRegion;

  const toggleProvider = (id: string) => {
    haptic(8);
    const exists = filters.providers.includes(id);
    const nextProviders = exists
      ? filters.providers.filter((p) => p !== id)
      : [...filters.providers, id];
    set({
      providers: nextProviders,
      watchRegion: nextProviders.length ? activeRegion : "",
    });
  };

  const typeBadge = filters.type === "tv" ? "TV" : filters.type === "movie" ? "Movies" : "TV & Movies";
  const description =
    page === "history"
      ? isEditingHistory
        ? "Name a set, load it into Filters, or remove rows"
        : "Tap to apply · swipe left to remove"
      : page === "streaming"
        ? filters.providers.length
          ? `${filters.providers.length} platform${filters.providers.length === 1 ? "" : "s"} · ${typeBadge} · ${activeRegionLabel}`
          : `Tap logos to filter · ${activeRegionLabel}`
        : filters.type
          ? "Results update as you choose"
          : filters.providers.length || filters.sort !== "popularity"
            ? "Mixed TV & Movies · pick a type for more filters"
            : "Pick TV or Movies to filter";

  return (
    <PagedDrawer
      open={open}
      onClose={close}
      title="Discover filters"
      badge={count}
      description={description}
      pages={PAGES}
      page={page}
      onPageChange={setPage}
      navLabel="Discover filter sections"
      pagerLabel="Discover filter pages"
      idPrefix="discover-drawer-tab"
      expandSubject="filters"
      renderPage={(id) => {
        if (id === "filters") {
          const dropdownOpen = openDropdown !== null;
          return (
            <div
              className={cn(
                "flex flex-col gap-4",
                dropdownOpen ? "pb-[340px]" : "pb-28",
              )}
            >
              <FilterToggle
                variant="pill"
                label="Type"
                value={filters.type}
                options={TYPES}
                clearValue=""
                onChange={(type) => {
                  setOpenDropdown(null);
                  if (type) {
                    set({ type });
                  } else {
                    set({
                      type: "",
                      genre: [],
                      excludeGenre: [],
                      language: "",
                      minRating: 0,
                      yearFrom: "",
                      yearTo: "",
                    });
                  }
                }}
              />

              <section className="flex flex-col">
                <SectionHeading as="h2" className="pb-2">
                  Results
                </SectionHeading>
                <div
                  className={cn(
                    "divide-y divide-line/80 rounded-2xl border border-line bg-raised/60",
                    !dropdownOpen && "overflow-hidden",
                  )}
                >
                  <SettingDropdown
                    variant="compact"
                    label="Sort by"
                    value={filters.sort}
                    options={SORTS}
                    emphasized={filters.sort !== "popularity"}
                    onOpenChange={(next) => handleDropdownOpen("sort", next)}
                    onChange={(sort) => set({ sort })}
                  />
                  <SettingDropdown
                    variant="compact"
                    label="Minimum rating"
                    value={String(filters.minRating)}
                    options={RATING_OPTIONS}
                    disabled={!filters.type}
                    emphasized={filters.minRating > 0}
                    onOpenChange={(next) => handleDropdownOpen("rating", next)}
                    onChange={(minRating) => set({ minRating: Number(minRating) })}
                  />
                  <SettingDropdown
                    variant="compact"
                    label="Language"
                    value={filters.language}
                    options={LANGUAGE_OPTIONS}
                    disabled={!filters.type}
                    emphasized={Boolean(filters.language)}
                    searchPlaceholder="Filter languages…"
                    emptyLabel="No languages found."
                    onOpenChange={(next) => handleDropdownOpen("language", next)}
                    onChange={(language) => set({ language })}
                  />
                  <SettingDropdown
                    variant="compact"
                    multiple
                    label="Genres"
                    value={filters.genre}
                    excludedValues={filters.excludeGenre}
                    options={genreOptions}
                    disabled={!filters.type}
                    emphasized={filters.genre.length > 0 || filters.excludeGenre.length > 0}
                    searchPlaceholder="Filter genres…"
                    emptyLabel="No genres found."
                    onOpenChange={(next) => handleDropdownOpen("genre", next)}
                    onChange={(genre, excludeGenre) => set({ genre, excludeGenre })}
                  />
                </div>
              </section>

              <FilterYearRange
                variant="discover"
                from={filters.yearFrom}
                to={filters.yearTo}
                disabled={!filters.type}
                onChange={(years) => set({ yearFrom: years.from, yearTo: years.to })}
              />

              <Button
                variant="ghost"
                type="button"
                onClick={() => onChange(DEFAULT_DISCOVER_FILTERS)}
                disabled={count === 0}
                className="h-11 w-full shrink-0 rounded-2xl bg-transparent px-0 text-[13px] font-medium text-dim hover:bg-transparent hover:text-fg active:bg-transparent active:opacity-70 disabled:text-faint/50 dark:hover:bg-transparent"
              >
                Reset filters
              </Button>
            </div>
          );
        }

        if (id === "streaming") {
          return (
            <div className="flex flex-col gap-3">
              <FilterSection title="Region">
                <FilterCombobox
                  label="Streaming region"
                  value={activeRegion}
                  options={regionOptions}
                  onChange={(watchRegion) => {
                    savePreferredWatchRegion(watchRegion);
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
                      <IconClose className="size-3" />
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
          );
        }

        const historySummary = [
          starredHistory.length ? `${starredHistory.length} starred` : "",
          recentHistory.length ? `${recentHistory.length} recent` : "",
        ]
          .filter(Boolean)
          .join(" · ");

        const renderHistoryGroup = (items: DiscoverHistoryEntry[], heading: string, topSpace: boolean) =>
          items.length ? (
            <section className={topSpace ? "pt-4" : undefined}>
              <SectionHeading className="pb-1">{heading}</SectionHeading>
              <ul>
                {items.map((entry) =>
                  isEditingHistory ? (
                    <HistoryEditRow
                      key={entry.id}
                      entry={entry}
                      onEditFilters={() => editHistoryFilters(entry.filters)}
                      onToggleStar={() => toggleHistoryStar(entry.id)}
                      onRemove={() => removeHistoryRow(entry.id)}
                    />
                  ) : (
                    <HistoryRow
                      key={entry.id}
                      entry={entry}
                      isActive={entry.id === currentFilterKey}
                      onApply={() => applyHistory(entry.filters)}
                      onToggleStar={() => toggleHistoryStar(entry.id)}
                      onRemove={() => removeHistoryRow(entry.id)}
                    />
                  ),
                )}
              </ul>
            </section>
          ) : null;

        return (
          <div className="flex min-h-full flex-col">
            {history.length ? (
              <>
                <div className="flex items-center justify-between gap-2 pb-2">
                  <p className="min-w-0 truncate text-xs tabular-nums text-dim">{historySummary}</p>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <Button
                      variant="ghost"
                      type="button"
                      onClick={() => {
                        haptic(8);
                        setEditingHistory((v) => !v);
                      }}
                      aria-pressed={isEditingHistory}
                      className={cn(
                        "h-9 rounded-full px-3 text-xs font-medium",
                        isEditingHistory
                          ? "bg-fg text-black hover:bg-fg hover:text-black"
                          : "border border-line bg-raised text-dim hover:bg-raised hover:text-fg",
                      )}
                    >
                      {isEditingHistory ? "Done" : "Edit"}
                    </Button>
                    <Button
                      variant="ghost"
                      type="button"
                      onClick={clearUnstarredHistory}
                      disabled={recentHistory.length === 0}
                      aria-label="Clear unstarred history"
                      className="h-9 gap-1 rounded-full border border-line bg-raised px-3 text-xs font-normal text-dim hover:bg-raised hover:text-fg active:bg-line disabled:opacity-40"
                    >
                      <IconClose className="size-3.5" />
                      Clear recent
                    </Button>
                  </div>
                </div>
                {renderHistoryGroup(starredHistory, "Starred", false)}
                {renderHistoryGroup(recentHistory, "Recent", starredHistory.length > 0)}
                {!isEditingHistory ? (
                  <p className="px-2 pt-4 text-center text-[11px] text-faint">
                    Swipe ← to remove · → to star
                  </p>
                ) : null}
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
        );
      }}
    />
  );
}
