"use client";

import { useLayoutEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import { Empty, SectionHeading, SkeletonRows } from "@/components/ui";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import {
  DEFAULT_TEMPLATE,
  MAX_LINK_NAME_LEN,
  TEMPLATE_TOKENS,
  addCustomLink,
  expandTemplate,
  exportCustomLinks,
  getCustomLinks,
  importCustomLinks,
  moveCustomLink,
  parseCustomLinksImport,
  removeCustomLink,
  restoreCustomLink,
  saveCustomLinks,
  updateCustomLink,
  useCustomLinks,
  type CustomLink,
  type CustomLinkExportFormat,
  type LinkContext,
} from "@/lib/links";
import { copyText } from "@/lib/clipboard";
import type { TitleInfo } from "@/lib/refresh";
import { haptic, showToast } from "@/lib/toast";
import { byId, itemId, type Item } from "@/lib/types";
import { cn } from "@/lib/utils";
import { FilterToggle, type FilterOption } from "./FilterControls";
import GalleryPage from "./Gallery";
import MediaRow from "./MediaRow";
import PagedDrawer, { type PagedDrawerPage } from "./PagedDrawer";
import {
  IconCast,
  IconClose,
  IconCopy,
  IconDownload,
  IconExpandDown,
  IconExpandUp,
  IconExternal,
  IconGallery,
  IconInfo,
  IconLink,
  IconPencil,
  IconSimilar,
  IconUpload,
  posterUrl,
} from "./ui";

const EXPORT_FORMATS: readonly FilterOption<CustomLinkExportFormat>[] = [
  { value: "base64", label: "Base64" },
  { value: "json", label: "JSON" },
];

export type InfoDrawerPage = "info" | "cast" | "gallery" | "similar" | "links";
type Page = InfoDrawerPage;

const PAGES: readonly PagedDrawerPage<Page>[] = [
  { id: "info", label: "Info", panelLabel: "Info & streaming", Icon: IconInfo },
  { id: "cast", label: "Cast", panelLabel: "Cast", Icon: IconCast },
  { id: "gallery", label: "Gallery", panelLabel: "Gallery", Icon: IconGallery },
  { id: "similar", label: "Similar to watch", panelLabel: "Similar to watch", Icon: IconSimilar },
  { id: "links", label: "Links", panelLabel: "Links", Icon: IconLink },
];

const PAGE_LABEL: Record<Page, string> = {
  info: "Info & streaming",
  cast: "Cast",
  gallery: "Gallery",
  similar: "Similar to watch",
  links: "Links",
};

function InfoRow({
  label,
  value,
  loading = false,
  tone,
}: {
  label: string;
  value: string | null;
  loading?: boolean;
  tone?: "accent";
}) {
  return (
    <div className="flex items-baseline justify-between gap-4 px-4 py-3">
      <dt className="shrink-0 text-xs text-dim">{label}</dt>
      {loading ? (
        <dd aria-hidden="true" className="flex items-center py-0.5">
          <Skeleton className="h-4 w-20 rounded bg-line" />
        </dd>
      ) : (
        <dd
          className={cn(
            "text-right text-[14px] font-medium tabular-nums",
            tone === "accent" ? "text-accent" : "text-fg",
          )}
        >
          {value || "—"}
        </dd>
      )}
    </div>
  );
}

function formatRuntime(min: number | null) {
  if (!min || min <= 0) return null;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h ? `${h}h${m ? ` ${m}m` : ""}` : `${m}m`;
}

function linkHost(url: string) {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}

function CastAvatar({ path, name }: { path: string | null; name: string }) {
  const src = posterUrl(path, 92);
  return (
    <span className="flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-full bg-surface text-xs text-faint ring-1 ring-white/10">
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" width={44} height={44} loading="lazy" decoding="async" className="size-full object-cover" />
      ) : (
        name.slice(0, 1)
      )}
    </span>
  );
}

function ProviderGroup({
  title,
  names,
  tone = "dim",
}: {
  title: string;
  names: string[];
  tone?: "fg" | "dim";
}) {
  if (!names.length) return null;
  return (
    <div className="mt-3">
      <p className="text-[11px] font-medium uppercase tracking-wider text-faint">{title}</p>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {names.map((name) => (
          <Badge
            key={name}
            variant="secondary"
            className={cn(
              "h-auto rounded-full border border-line bg-raised/80 px-3 py-1.5 text-[13px] font-medium",
              tone === "fg" ? "text-fg" : "text-dim",
            )}
          >
            {name}
          </Badge>
        ))}
      </div>
    </div>
  );
}

let regionNames: Intl.DisplayNames | null | undefined;

function regionDisplayName(region: string) {
  if (!region) return "";
  if (regionNames === undefined) {
    try {
      regionNames = new Intl.DisplayNames(["en"], { type: "region" });
    } catch {
      // Old browsers: the country code is still readable.
      regionNames = null;
    }
  }
  try {
    return regionNames?.of(region) ?? region;
  } catch {
    return region;
  }
}

function WatchSection({ info, infoResolved }: { info: TitleInfo | null; infoResolved: boolean }) {
  const watch = info?.watch;
  if (!watch) {
    return (
      <div className="mt-6">
        <SectionHeading tone="accent">Where to watch</SectionHeading>
        {infoResolved ? (
          <Empty className="px-0 py-3" title="No watch providers listed for your region." />
        ) : (
          <div className="mt-3 space-y-2">
            <p role="status" className="sr-only">Loading watch providers…</p>
            <div aria-hidden="true" className="space-y-2">
              <Skeleton className="h-3 w-14 rounded bg-raised" />
              <div className="flex flex-wrap gap-1.5">
                <Skeleton className="h-8 w-20 rounded-full bg-raised" />
                <Skeleton className="h-8 w-24 rounded-full bg-raised" />
                <Skeleton className="h-8 w-16 rounded-full bg-raised" />
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }
  const regionName = regionDisplayName(watch.country);
  return (
    <div className="mt-6">
      <SectionHeading tone="accent">Streaming in {regionName}</SectionHeading>
      <ProviderGroup title="Stream" names={watch.flatrate} tone="fg" />
      <ProviderGroup title="Free" names={watch.free} tone="fg" />
      <ProviderGroup title="Rent" names={watch.rent} />
      <ProviderGroup title="Buy" names={watch.buy} />
      {!watch.flatrate.length && !watch.free.length && !watch.rent.length && !watch.buy.length ? (
        <Empty className="px-0 py-3" title="No providers listed for this region." />
      ) : null}
      {watch.link ? (
        <a
          href={watch.link}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-4 flex min-h-11 items-center gap-2 rounded-2xl border border-line bg-raised/60 px-4 text-[13px] font-medium text-fg active:opacity-80"
        >
          <span className="min-w-0 flex-1">See all options on TMDB</span>
          <IconExternal className="size-4 shrink-0 text-dim" />
        </a>
      ) : null}
    </div>
  );
}

function formatReleaseValue(
  type: Item["type"],
  releaseDate: string | null,
  lastAirDate: string | null,
  status: string | null,
): string | null {
  if (type === "movie") {
    return releaseDate?.slice(0, 10) || null;
  }
  const startYear = releaseDate?.slice(0, 4) || "";
  const endYear = lastAirDate?.slice(0, 4) || "";
  const closed = status === "Ended" || status === "Canceled" || status === "Cancelled";
  if (startYear) {
    if (closed && endYear && endYear !== startYear) return `${startYear}–${endYear}`;
    return startYear;
  }
  if (closed && endYear) return endYear;
  return null;
}

function InfoPage({ item, info, infoResolved }: { item: Item; info: TitleInfo | null; infoResolved: boolean }) {
  const status = info?.status ?? item.tvStatus ?? null;
  const releaseDate = info?.releaseDate ?? item.releaseDate ?? null;
  const lastAirDate = info?.lastAirDate ?? item.lastAirDate ?? null;
  const releaseValue = formatReleaseValue(item.type, releaseDate, lastAirDate, status);

  const loading = !info && !infoResolved;

  return (
    <>
      {info?.overview ? (
        <p className="text-[14px] leading-relaxed text-fg/85">{info.overview}</p>
      ) : !infoResolved ? (
        <>
          <p role="status" className="sr-only">Loading synopsis…</p>
          <div aria-hidden="true" className="space-y-2 py-0.5">
            <Skeleton className="h-3.5 w-full rounded bg-raised" />
            <Skeleton className="h-3.5 w-11/12 rounded bg-raised" />
            <Skeleton className="h-3.5 w-3/4 rounded bg-raised" />
          </div>
        </>
      ) : (
        <Empty className="px-0 py-3" title="No synopsis available." />
      )}
      {info?.genres?.length ? (
        <div className="mt-4 flex flex-wrap gap-1.5">
          {info.genres.map((g) => (
            <Badge
              key={g}
              variant="secondary"
              className="h-auto rounded-full border border-line bg-raised/80 px-3 py-1.5 text-xs font-medium text-dim"
            >
              {g}
            </Badge>
          ))}
        </div>
      ) : !infoResolved ? (
        <div aria-hidden="true" className="mt-4 flex flex-wrap gap-1.5">
          <Skeleton className="h-8 w-16 rounded-full bg-raised" />
          <Skeleton className="h-8 w-20 rounded-full bg-raised" />
          <Skeleton className="h-8 w-14 rounded-full bg-raised" />
        </div>
      ) : null}
      <dl className="mt-5 divide-y divide-line/80 overflow-hidden rounded-2xl border border-line bg-raised/60">
        <InfoRow
          label="Rating"
          value={info?.voteAverage ? `${info.voteAverage.toFixed(1)} / 10` : null}
          loading={loading}
          tone="accent"
        />
        <InfoRow label={item.type === "movie" ? "Runtime" : "Episode length"} value={formatRuntime(info?.runtime ?? null)} loading={loading} />
        <InfoRow label={item.type === "movie" ? "Release date" : "Released"} value={releaseValue} loading={!releaseValue && loading} />
        <InfoRow label="Type" value={item.anime ? "Anime" : item.type === "tv" ? "TV series" : "Movie"} />
        <InfoRow label={item.type === "tv" ? "Series status" : "Release status"} value={status} loading={!status && loading} />
      </dl>
      <WatchSection info={info} infoResolved={infoResolved} />
    </>
  );
}

function CastPage({ info, infoResolved }: { info: TitleInfo | null; infoResolved: boolean }) {
  if (!info?.cast?.length) {
    return infoResolved ? (
      <Empty className="px-0 py-3" title="No cast available." />
    ) : (
      <>
        <p role="status" className="sr-only">Loading cast…</p>
        <ul
          aria-hidden="true"
          className="divide-y divide-line/80 overflow-hidden rounded-2xl border border-line bg-raised/60"
        >
          {Array.from({ length: 6 }, (_, i) => (
            <li key={i} className="flex items-center gap-3 px-4 py-3">
              <Skeleton className="size-11 shrink-0 rounded-full bg-surface" />
              <div className="min-w-0 flex-1 space-y-2">
                <Skeleton className="h-3.5 w-36 rounded bg-surface" />
                <Skeleton className="h-2.5 w-24 rounded bg-surface" />
              </div>
            </li>
          ))}
        </ul>
      </>
    );
  }
  return (
    <ul className="divide-y divide-line/80 overflow-hidden rounded-2xl border border-line bg-raised/60">
      {info.cast.map((c, i) => (
        <li key={`${c.name}-${i}`} className="flex items-center gap-3 px-4 py-3">
          <CastAvatar path={c.profile} name={c.name} />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[14px] font-medium text-fg">{c.name}</span>
            <span className="mt-0.5 block truncate text-xs text-dim">{c.character ?? "Cast"}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

function SimilarPage({
  info,
  infoResolved,
  items,
  onOpenTitle,
}: {
  info: TitleInfo | null;
  infoResolved: boolean;
  items: Item[];
  onOpenTitle: (id: string, preview?: Item) => void;
}) {
  const tracked = useMemo(() => byId(items), [items]);
  const similar = info?.similar ?? [];
  if (!similar.length) {
    return infoResolved ? (
      <Empty className="px-0 py-3" title="No similar titles found." />
    ) : (
      <div className="space-y-1">
        <p role="status" className="sr-only">Loading similar titles…</p>
        <SkeletonRows count={6} surface="drawer" />
      </div>
    );
  }
  return (
    <ul className="space-y-2">
      {similar.map((r) => {
        const id = itemId(r.type, r.tmdbId);
        return (
          <li key={id} className="cv overflow-hidden rounded-2xl">
            <MediaRow result={r} have={tracked.get(id)} onOpen={onOpenTitle} surface="drawer" />
          </li>
        );
      })}
    </ul>
  );
}

function LinkRow({
  label,
  value,
  href,
  editing,
  reordering,
  isFirst,
  isLast,
  onMoveUp,
  onMoveDown,
  onEdit,
  onRemove,
}: {
  label: string;
  value?: string | null;
  href: string | null;
  editing?: boolean;
  reordering?: boolean;
  isFirst?: boolean;
  isLast?: boolean;
  onMoveUp?: () => void;
  onMoveDown?: () => void;
  onEdit?: () => void;
  onRemove?: () => void;
}) {
  if (reordering) {
    return (
      <div className="flex min-h-[52px] items-center gap-0.5 px-4 py-1.5">
        <span className="min-w-0 flex-1 pr-2">
          <span className="block truncate text-[15px] text-fg">{label}</span>
          {value ? <span className="block truncate text-[11px] text-faint">{value}</span> : null}
        </span>
        <Button
          variant="ghost"
          size="icon"
          type="button"
          disabled={isFirst}
          onClick={onMoveUp}
          aria-label={`Move ${label} up`}
          className="size-11 shrink-0 rounded-full text-dim hover:bg-transparent hover:text-fg active:bg-raised disabled:opacity-30"
        >
          <IconExpandUp className="size-5" />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          type="button"
          disabled={isLast}
          onClick={onMoveDown}
          aria-label={`Move ${label} down`}
          className="mr-[-8px] size-11 shrink-0 rounded-full text-dim hover:bg-transparent hover:text-fg active:bg-raised disabled:opacity-30"
        >
          <IconExpandDown className="size-5" />
        </Button>
      </div>
    );
  }

  const body = (
    <>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] text-fg">{label}</span>
        {value ? <span className="block truncate text-[11px] text-faint">{value}</span> : null}
      </span>
      {href ? (
        <IconExternal className="size-4 shrink-0 text-faint" />
      ) : (
        <span className="shrink-0 text-xs text-faint">Unavailable</span>
      )}
    </>
  );

  const main = href ? (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="flex min-h-[52px] min-w-0 flex-1 items-center gap-3 px-4 py-2.5"
    >
      {body}
    </a>
  ) : (
    <div className="flex min-h-[52px] min-w-0 flex-1 items-center gap-3 px-4 py-2.5">{body}</div>
  );

  if (!onEdit && !onRemove) {
    return main;
  }

  return (
    <div className={cn("flex items-center gap-0.5", editing && "bg-accent/10")}>
      {main}
      {onEdit ? (
        <Button
          variant="ghost"
          size="icon"
          type="button"
          onClick={onEdit}
          aria-label={`Edit ${label} link`}
          aria-pressed={editing}
          className={cn(
            "size-11 shrink-0 rounded-full hover:bg-transparent active:bg-raised",
            editing ? "text-accent hover:text-accent" : "text-dim hover:text-fg",
          )}
        >
          <IconPencil className="size-4" />
        </Button>
      ) : null}
      {onRemove ? (
        <Button
          variant="ghost"
          size="icon"
          type="button"
          onClick={onRemove}
          aria-label={`Remove ${label} link`}
          className="mr-1.5 size-11 shrink-0 rounded-full text-faint hover:bg-transparent hover:text-danger active:bg-raised active:text-danger"
        >
          <IconClose className="size-4" />
        </Button>
      ) : null}
    </div>
  );
}

function LinksPage({
  active,
  name,
  onNameChange,
  template,
  onTemplateChange,
  editingId,
  customLinks,
  onSubmit,
  onStartEdit,
  onCancelEdit,
  onMoveLink,
  onRemoveLink,
  onCopyText,
  customUrl,
  onCopy,
}: {
  active: boolean;
  name: string;
  onNameChange: (value: string) => void;
  template: string;
  onTemplateChange: (value: string) => void;
  editingId: string | null;
  customLinks: { link: CustomLink; url: string | null }[];
  onSubmit: () => void;
  onStartEdit: (link: CustomLink) => void;
  onCancelEdit: () => void;
  onMoveLink: (id: string, dir: -1 | 1) => void;
  onRemoveLink: (link: CustomLink) => void;
  onCopyText: (text: string, success: string, failure: string) => Promise<void>;
  customUrl: string | null;
  onCopy: () => void;
}) {
  const builderRef = useRef<HTMLDivElement | null>(null);
  const templateRef = useRef<HTMLTextAreaElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const selectionRef = useRef<{ start: number; end: number } | null>(null);
  const pendingCursorRef = useRef<number | null>(null);
  const [reordering, setReordering] = useState(false);
  const [showTransfer, setShowTransfer] = useState(false);
  const [exportFormat, setExportFormat] = useState<CustomLinkExportFormat>("base64");
  const [importText, setImportText] = useState("");
  const isEditing = editingId !== null;
  const isReordering = reordering && customLinks.length > 1;
  const rawLinks = customLinks.map((entry) => entry.link);

  useLayoutEffect(() => {
    if (!active) return;
    const el = templateRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(Math.max(el.scrollHeight, 88), 176)}px`;
    if (pendingCursorRef.current !== null) {
      const pos = pendingCursorRef.current;
      pendingCursorRef.current = null;
      if (document.activeElement === el) {
        el.setSelectionRange(pos, pos);
      }
    }
  }, [active, template]);

  const syncSelection = (el: HTMLTextAreaElement) => {
    if (el.selectionStart !== null && el.selectionEnd !== null) {
      selectionRef.current = { start: el.selectionStart, end: el.selectionEnd };
    }
  };

  const insertToken = (token: string) => {
    const el = templateRef.current;
    const isFocused = typeof document !== "undefined" && el !== null && document.activeElement === el;
    const fallback = selectionRef.current ?? { start: template.length, end: template.length };
    const start = isFocused && el.selectionStart !== null ? el.selectionStart : fallback.start;
    const end = isFocused && el.selectionEnd !== null ? el.selectionEnd : fallback.end;
    const clampedStart = Math.max(0, Math.min(start, template.length));
    const clampedEnd = Math.max(clampedStart, Math.min(end, template.length));
    const nextValue = template.slice(0, clampedStart) + token + template.slice(clampedEnd);
    const nextCursor = clampedStart + token.length;
    selectionRef.current = { start: nextCursor, end: nextCursor };
    pendingCursorRef.current = nextCursor;
    onTemplateChange(nextValue);
    haptic(8);
  };

  const handleStartEdit = (link: CustomLink) => {
    selectionRef.current = { start: link.template.length, end: link.template.length };
    onStartEdit(link);
    requestAnimationFrame(() => {
      builderRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    });
  };

  const handleCopyExport = () => {
    if (!rawLinks.length) return;
    const payload = exportCustomLinks(exportFormat, rawLinks);
    const label = exportFormat === "base64" ? "Base64" : "JSON";
    void onCopyText(payload, `${label} links copied`, "Could not copy exported links");
  };

  const handleDownloadExport = () => {
    if (!rawLinks.length) return;
    const payload = exportCustomLinks(exportFormat, rawLinks);
    const isJson = exportFormat === "json";
    const blob = new Blob([payload], { type: isJson ? "application/json" : "text/plain" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = isJson ? "paxtr-links.json" : "paxtr-links.txt";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    haptic(8);
  };

  const runImport = (text: string, clearInput: boolean) => {
    try {
      const parsed = parseCustomLinksImport(text);
      const before = getCustomLinks();
      const { added, skipped } = importCustomLinks(parsed);
      if (!added) {
        showToast("All links already saved");
        return;
      }
      if (clearInput) setImportText("");
      haptic(8);
      const summary = skipped
        ? `Imported ${added} link${added === 1 ? "" : "s"} · ${skipped} skipped`
        : `Imported ${added} link${added === 1 ? "" : "s"}`;
      showToast(summary, () => saveCustomLinks(before));
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not import links");
    }
  };

  const handleImportFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      runImport(await file.text(), false);
    } catch {
      showToast("Could not read that file");
    }
  };

  return (
    <>
      <div className="mb-2 flex items-center justify-between gap-2">
        <SectionHeading>{isReordering ? "Reorder links" : "Links"}</SectionHeading>
        <div className="flex shrink-0 items-center gap-1.5">
          {customLinks.length > 1 ? (
            <Button
              variant="ghost"
              type="button"
              onClick={() => {
                haptic(8);
                if (!isReordering && isEditing) onCancelEdit();
                setReordering((v) => !v);
              }}
              aria-pressed={isReordering}
              className={cn(
                "h-8 rounded-full px-3 text-xs font-medium",
                isReordering
                  ? "bg-fg text-black hover:bg-fg hover:text-black"
                  : "border border-line bg-raised text-dim hover:bg-raised hover:text-fg",
              )}
            >
              {isReordering ? "Done" : "Reorder"}
            </Button>
          ) : null}
          <Button
            variant="ghost"
            type="button"
            onClick={() => {
              haptic(8);
              setShowTransfer((v) => !v);
            }}
            aria-pressed={showTransfer}
            className={cn(
              "h-8 rounded-full px-3 text-xs font-medium",
              showTransfer
                ? "bg-fg text-black hover:bg-fg hover:text-black"
                : "border border-line bg-raised text-dim hover:bg-raised hover:text-fg",
            )}
          >
            Import / Export
          </Button>
        </div>
      </div>

      {showTransfer ? (
        <section aria-label="Import and export custom links" className="mb-4 rounded-2xl border border-line bg-raised/60 p-4">
          <div className="flex items-center justify-between gap-2">
            <SectionHeading>Export</SectionHeading>
            <span className="text-xs tabular-nums text-faint">
              {rawLinks.length} {rawLinks.length === 1 ? "link" : "links"}
            </span>
          </div>
          <div className="mt-2">
            <FilterToggle
              label="Export format"
              value={exportFormat}
              options={EXPORT_FORMATS}
              onChange={(fmt) => {
                haptic(8);
                setExportFormat(fmt);
              }}
            />
          </div>
          <div className="mt-2.5 flex gap-2">
            <Button
              variant="ghost"
              type="button"
              disabled={!rawLinks.length}
              onClick={handleCopyExport}
              className="h-11 flex-1 gap-2 rounded-xl bg-raised px-3 text-[13px] font-medium text-fg hover:bg-raised active:opacity-80 disabled:text-faint disabled:opacity-60"
            >
              <IconCopy className="size-4" />
              Copy {exportFormat === "base64" ? "Base64" : "JSON"}
            </Button>
            <Button
              variant="ghost"
              type="button"
              disabled={!rawLinks.length}
              onClick={handleDownloadExport}
              aria-label={`Download ${exportFormat === "base64" ? "Base64" : "JSON"} file`}
              className="h-11 shrink-0 gap-1.5 rounded-xl bg-raised px-4 text-[13px] font-medium text-dim hover:bg-raised hover:text-fg active:opacity-80 disabled:text-faint disabled:opacity-60"
            >
              <IconDownload className="size-4" />
              File
            </Button>
          </div>
          {!rawLinks.length ? (
            <p className="mt-2 text-xs text-faint">Add at least one custom link below to export.</p>
          ) : null}

          <Separator className="my-4 bg-line/70" />

          <div className="flex items-center justify-between gap-2">
            <SectionHeading>Import</SectionHeading>
            <Button
              variant="ghost"
              type="button"
              onClick={() => fileRef.current?.click()}
              className="h-8 gap-1.5 rounded-full border border-line bg-raised px-3 text-xs font-normal text-dim hover:bg-raised hover:text-fg active:scale-95"
            >
              <IconUpload className="size-3.5" />
              Choose file
            </Button>
            <input
              ref={fileRef}
              type="file"
              accept=".json,.txt,application/json,text/plain"
              onChange={(e) => void handleImportFile(e)}
              className="hidden"
              aria-label="Import custom links file"
            />
          </div>
          <textarea
            rows={3}
            value={importText}
            onChange={(e) => setImportText(e.target.value)}
            placeholder="Paste Base64 or JSON links here…"
            aria-label="Paste Base64 or JSON custom links"
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            style={{ touchAction: "pan-y" }}
            className="mt-2.5 min-h-[84px] max-h-40 w-full resize-none overflow-y-auto rounded-xl border border-line bg-raised px-3 py-2.5 text-[16px] leading-relaxed text-fg break-all outline-none placeholder:text-faint focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          />
          <div className="mt-2.5 flex gap-2">
            {importText ? (
              <Button
                variant="ghost"
                type="button"
                onClick={() => setImportText("")}
                className="h-11 shrink-0 rounded-xl bg-raised px-4 text-[13px] font-medium text-dim hover:bg-raised hover:text-fg active:opacity-80"
              >
                Clear
              </Button>
            ) : null}
            <Button
              variant="ghost"
              type="button"
              disabled={!importText.trim()}
              onClick={() => runImport(importText, true)}
              className={cn(
                "flex h-11 flex-1 items-center justify-center rounded-xl text-[14px] font-semibold disabled:opacity-100",
                importText.trim()
                  ? "bg-accent text-black hover:bg-accent hover:text-black active:opacity-80"
                  : "bg-raised font-normal text-dim hover:bg-raised hover:text-dim",
              )}
            >
              Import
            </Button>
          </div>
        </section>
      ) : null}

      {customLinks.length ? (
        <div className="divide-y divide-line/80 overflow-hidden rounded-2xl border border-line bg-raised/60">
          {customLinks.map(({ link, url }, index) => {
            const rowLabel = link.name || (url ? linkHost(url) : link.template);
            return (
              <LinkRow
                key={link.id}
                label={rowLabel}
                value={url ?? link.template}
                href={url}
                editing={editingId === link.id}
                reordering={isReordering}
                isFirst={index === 0}
                isLast={index === customLinks.length - 1}
                onMoveUp={() => onMoveLink(link.id, -1)}
                onMoveDown={() => onMoveLink(link.id, 1)}
                onEdit={() => handleStartEdit(link)}
                onRemove={() => onRemoveLink(link)}
              />
            );
          })}
        </div>
      ) : (
        <Empty
          className="rounded-2xl border border-line bg-raised/60 px-4 py-6"
          title="No links saved"
          hint="Add a custom URL template below or import a saved list."
        />
      )}

      <div ref={builderRef} className="mt-6">
        <div className="flex items-center justify-between gap-2">
          <p className="text-[11px] uppercase tracking-wider text-faint">
            {isEditing ? "Edit link" : "Your link"}
          </p>
          {isEditing ? (
            <span className="text-[11px] font-medium text-accent">Editing saved link</span>
          ) : null}
        </div>

        <FieldGroup className="mt-3 gap-3.5">
          <Field>
            <FieldLabel htmlFor="link-name" className="text-[13px] text-dim">
              Name <span className="font-normal text-faint">(optional)</span>
            </FieldLabel>
            <div className="flex h-11 items-center gap-1 overflow-hidden rounded-xl border border-line bg-raised px-3 focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50">
              <Input
                id="link-name"
                value={name}
                maxLength={MAX_LINK_NAME_LEN}
                onChange={(e) => onNameChange(e.target.value)}
                placeholder="e.g. JustWatch, Letterboxd"
                className="h-full min-w-0 flex-1 rounded-none border-0 bg-transparent px-0 py-0 text-[16px] text-fg outline-none placeholder:text-faint focus-visible:border-transparent focus-visible:ring-0 md:text-[16px] dark:bg-transparent"
              />
              {name ? (
                <Button
                  variant="ghost"
                  size="icon"
                  type="button"
                  onClick={() => onNameChange("")}
                  aria-label="Clear link name"
                  className="-mr-2 size-9 shrink-0 rounded-full text-dim hover:bg-transparent hover:text-fg active:bg-surface"
                >
                  <IconClose className="size-4" />
                </Button>
              ) : null}
            </div>
          </Field>

          <Field>
            <div className="flex items-center justify-between gap-2">
              <FieldLabel htmlFor="link-template" className="text-[13px] text-dim">
                URL template
              </FieldLabel>
              {template ? (
                <Button
                  variant="ghost"
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    selectionRef.current = { start: 0, end: 0 };
                    pendingCursorRef.current = 0;
                    onTemplateChange("");
                  }}
                  className="h-8 rounded-full px-2.5 text-xs font-normal text-faint hover:bg-raised hover:text-dim active:bg-line"
                >
                  Clear
                </Button>
              ) : null}
            </div>
            <textarea
              ref={templateRef}
              id="link-template"
              rows={3}
              value={template}
              onChange={(e) => {
                syncSelection(e.currentTarget);
                onTemplateChange(e.target.value);
              }}
              onSelect={(e) => syncSelection(e.currentTarget)}
              onClick={(e) => syncSelection(e.currentTarget)}
              onKeyUp={(e) => syncSelection(e.currentTarget)}
              onBlur={(e) => syncSelection(e.currentTarget)}
              placeholder={DEFAULT_TEMPLATE}
              spellCheck={false}
              autoCapitalize="off"
              autoCorrect="off"
              style={{ touchAction: "pan-y" }}
              className="min-h-[88px] max-h-44 w-full resize-none overflow-y-auto rounded-xl border border-line bg-raised px-3 py-2.5 text-[16px] leading-relaxed text-fg break-all outline-none placeholder:text-faint focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
            />
            <FieldDescription className="text-xs text-faint">
              Tap a token to insert at cursor. Movies automatically omit {"{season}"} and {"{episode}"}; use{" "}
              {"{media(tv:movie)}"} and {"{name(+)}"} to customize prefixes.
            </FieldDescription>
          </Field>
        </FieldGroup>

        <div className="mt-3 flex flex-wrap gap-1.5">
          {TEMPLATE_TOKENS.map((token) => (
            <Button
              key={token}
              variant="ghost"
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => insertToken(token)}
              className="h-9 rounded-full bg-raised px-3 text-[13px] font-normal text-dim hover:bg-raised hover:text-fg active:scale-95 active:bg-line"
            >
              {token}
            </Button>
          ))}
        </div>

        <div className="mt-3 rounded-xl border border-line bg-surface/60 p-3">
          <p className="text-[11px] font-medium uppercase tracking-wider text-faint">Preview</p>
          <p className="mt-1 max-h-24 overflow-y-auto break-all text-xs text-dim">
            {customUrl ?? "Enter a valid http(s) URL above."}
          </p>
        </div>

        <div className="mt-3 flex gap-2">
          {isEditing ? (
            <Button
              variant="ghost"
              type="button"
              onClick={() => {
                selectionRef.current = null;
                onCancelEdit();
              }}
              className="h-12 shrink-0 rounded-xl bg-raised px-4 text-[15px] font-medium text-dim hover:bg-raised hover:text-fg active:opacity-80"
            >
              Cancel
            </Button>
          ) : null}
          <Button
            variant="ghost"
            type="button"
            onClick={onSubmit}
            disabled={!customUrl}
            className={cn(
              "flex h-12 flex-1 items-center justify-center rounded-xl text-[15px] font-semibold disabled:opacity-100",
              customUrl
                ? "bg-accent text-black hover:bg-accent hover:text-black active:opacity-80"
                : "bg-surface font-normal text-dim hover:bg-surface hover:text-dim",
            )}
          >
            {isEditing ? "Save" : "Add"}
          </Button>
          <Button
            variant="ghost"
            size="icon"
            type="button"
            onClick={onCopy}
            disabled={!customUrl}
            aria-label="Copy custom URL"
            className="size-12 shrink-0 rounded-xl bg-raised text-dim hover:bg-raised hover:text-dim active:opacity-80 disabled:opacity-100 disabled:text-faint"
          >
            <IconCopy className="size-5" />
          </Button>
        </div>
      </div>
    </>
  );
}

function LinksPanel({
  active,
  open,
  item,
  info,
  season,
  episode,
}: {
  active: boolean;
  open: boolean;
  item: Item;
  info: TitleInfo | null;
  season: number;
  episode: number;
}) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [linkName, setLinkName] = useState("");
  const [template, setTemplate] = useState(DEFAULT_TEMPLATE);
  const [prevOpen, setPrevOpen] = useState(open);
  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open) {
      setEditingId(null);
      setLinkName("");
      setTemplate(DEFAULT_TEMPLATE);
    }
  }
  const customLinks = useCustomLinks();

  const ctxSeason = Math.max(1, season);
  const ctxEpisode = Math.max(1, episode);
  const imdbId = info?.imdbId;
  const ctx = useMemo<LinkContext>(
    () => ({
      type: item.type,
      tmdbId: item.tmdbId,
      title: item.title,
      season: ctxSeason,
      episode: ctxEpisode,
      imdbId,
    }),
    [ctxEpisode, ctxSeason, imdbId, item.title, item.tmdbId, item.type],
  );
  const customUrl = useMemo(() => expandTemplate(template, ctx), [template, ctx]);

  const copyUrl = () => {
    if (customUrl) void copyText(customUrl, "Link copied", "Could not copy link");
  };

  const moveLink = (id: string, dir: -1 | 1) => {
    haptic(8);
    moveCustomLink(id, dir);
  };

  // Rows keep the template, not the expanded URL: re-expand it whenever the
  // title's current up-next season/episode changes.
  const savedLinks = useMemo(
    () => customLinks.map((link) => ({ link, url: expandTemplate(link.template, ctx) })),
    [customLinks, ctx],
  );

  const startEdit = (link: CustomLink) => {
    haptic(8);
    setEditingId(link.id);
    setLinkName(link.name ?? "");
    setTemplate(link.template);
  };

  const cancelEdit = () => {
    haptic(8);
    setEditingId(null);
    setLinkName("");
    setTemplate(DEFAULT_TEMPLATE);
  };

  const submitLink = () => {
    if (!customUrl || !template.trim()) return;
    if (editingId) {
      const res = updateCustomLink(editingId, template, linkName);
      if (!res.ok) {
        if (res.reason === "duplicate") showToast("Link already exists");
        else if (res.reason === "not_found") cancelEdit();
        return;
      }
      showToast("Link updated");
      haptic(8);
      setEditingId(null);
      setLinkName("");
      setTemplate(DEFAULT_TEMPLATE);
      return;
    }
    const res = addCustomLink(template, linkName);
    if (!res.ok) {
      if (res.reason === "duplicate") showToast("Link already added");
      return;
    }
    showToast("Link added");
    haptic(8);
    setLinkName("");
    setTemplate(DEFAULT_TEMPLATE);
  };

  const removeLink = (link: CustomLink) => {
    const removed = removeCustomLink(link.id);
    if (!removed) return;
    if (editingId === link.id) {
      setEditingId(null);
      setLinkName("");
      setTemplate(DEFAULT_TEMPLATE);
    }
    showToast("Link removed", () => {
      restoreCustomLink(removed.link, removed.index);
    });
    haptic(8);
  };

  return (
    <LinksPage
      active={active}
      name={linkName}
      onNameChange={setLinkName}
      template={template}
      onTemplateChange={setTemplate}
      editingId={editingId}
      customLinks={savedLinks}
      onSubmit={submitLink}
      onStartEdit={startEdit}
      onCancelEdit={cancelEdit}
      onMoveLink={moveLink}
      onRemoveLink={removeLink}
      onCopyText={copyText}
      customUrl={customUrl}
      onCopy={copyUrl}
    />
  );
}

export default function InfoDrawer({
  item,
  items,
  info,
  infoResolved,
  open,
  initialPage = "info",
  onPageChange,
  onClose,
  onOpenTitle,
  season,
  episode,
}: {
  item: Item;
  items: Item[];
  info: TitleInfo | null;
  infoResolved: boolean;
  open: boolean;
  initialPage?: Page;
  onPageChange?: (page: Page) => void;
  onClose: () => void;
  onOpenTitle: (id: string, preview?: Item) => void;
  season: number;
  episode: number;
}) {
  const [page, setPage] = useState<Page>(initialPage);
  const [prevOpen, setPrevOpen] = useState(open);
  const [everOpened, setEverOpened] = useState(open);
  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open) setPage(initialPage);
  }
  if (open && !everOpened) setEverOpened(true);
  // The drawer portal is unmounted while closed, but keep this component alive
  // after its first open so the close transition can finish.
  if (!everOpened) return null;

  const copyTitle = () => void copyText(item.title, "Title copied", "Could not copy title");

  const metaType = item.anime ? "Anime" : item.type === "tv" ? "TV" : "Movie";
  const metaYear = (info?.releaseDate ?? item.releaseDate)?.slice(0, 4);
  const description = [metaType, metaYear, PAGE_LABEL[page]].filter(Boolean).join(" · ");

  return (
    <PagedDrawer
      open={open}
      onClose={onClose}
      title={item.title}
      titleNode={
        <Button
          variant="ghost"
          type="button"
          onClick={copyTitle}
          aria-label={`Copy title: ${item.title}`}
          className="block h-auto w-full min-w-0 gap-0 truncate rounded px-0 py-0 text-left text-[18px] font-semibold leading-tight tracking-tight text-fg hover:bg-transparent hover:text-fg active:opacity-80"
        >
          {item.title}
        </Button>
      }
      description={description}
      pages={PAGES}
      page={page}
      initialPage={initialPage}
      onPageChange={(next) => {
        setPage(next);
        onPageChange?.(next);
      }}
      navLabel="Details sections"
      pagerLabel="Details pages"
      idPrefix="info-drawer-tab"
      expandSubject="details"
      renderPage={(id) => (
        <>
          {id === "info" ? <InfoPage item={item} info={info} infoResolved={infoResolved} /> : null}
          {id === "cast" ? <CastPage info={info} infoResolved={infoResolved} /> : null}
          {id === "gallery" ? <GalleryPage item={item} info={info} infoResolved={infoResolved} /> : null}
          {id === "similar" ? (
            <SimilarPage
              info={info}
              infoResolved={infoResolved}
              items={items}
              onOpenTitle={onOpenTitle}
            />
          ) : null}
          {id === "links" ? (
            <LinksPanel
              active={page === "links"}
              open={open}
              item={item}
              info={info}
              season={season}
              episode={episode}
            />
          ) : null}
        </>
      )}
    />
  );
}
