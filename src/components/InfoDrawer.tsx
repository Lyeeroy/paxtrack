"use client";

import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { Empty, SectionHeading, SkeletonRows } from "@/components/ui";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  DEFAULT_TEMPLATE,
  MAX_LINK_NAME_LEN,
  TEMPLATE_TOKENS,
  addCustomLink,
  expandTemplate,
  imdbUrl,
  removeCustomLink,
  restoreCustomLink,
  tmdbUrl,
  traktUrl,
  updateCustomLink,
  useCustomLinks,
  type CustomLink,
  type LinkContext,
} from "@/lib/links";
import type { TitleInfo } from "@/lib/refresh";
import { haptic, showToast } from "@/lib/toast";
import { byId, itemId, type Item } from "@/lib/types";
import { cn } from "@/lib/utils";
import GalleryPage from "./Gallery";
import MediaRow from "./MediaRow";
import PagedDrawer, { type PagedDrawerPage } from "./PagedDrawer";
import {
  IconCast,
  IconClose,
  IconCopy,
  IconExternal,
  IconGallery,
  IconInfo,
  IconLink,
  IconPencil,
  IconSimilar,
  posterUrl,
} from "./ui";

type Page = "info" | "cast" | "gallery" | "similar" | "links";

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

function InfoRow({ label, value }: { label: string; value: string | null }) {
  return (
    <div className="flex items-baseline justify-between gap-4 px-4 py-3.5">
      <dt className="shrink-0 text-xs text-faint">{label}</dt>
      <dd className="text-right text-[15px] text-fg">{value || "—"}</dd>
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
    <span className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-raised text-xs text-faint">
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" width={40} height={40} loading="lazy" decoding="async" className="size-full object-cover" />
      ) : (
        name.slice(0, 1)
      )}
    </span>
  );
}

function ProviderGroup({ title, names }: { title: string; names: string[] }) {
  if (!names.length) return null;
  return (
    <div className="mt-3">
      <p className="text-[11px] uppercase tracking-wider text-faint">{title}</p>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {names.map((name) => (
          <Badge key={name} variant="secondary" className="h-auto rounded-full bg-raised px-3 py-1.5 text-[13px] text-dim">
            {name}
          </Badge>
        ))}
      </div>
    </div>
  );
}

function WatchSection({ info, infoResolved }: { info: TitleInfo | null; infoResolved: boolean }) {
  const watch = info?.watch;
  const region = watch?.country ?? "";
  let regionName = region;
  try {
    regionName = new Intl.DisplayNames(["en"], { type: "region" }).of(region) ?? region;
  } catch {
    // Old browsers: the country code is still readable.
  }
  if (!watch) {
    return (
      <div className="mt-6">
        <SectionHeading>Where to watch</SectionHeading>
        {infoResolved ? (
          <Empty className="px-0 py-3" title="No watch providers listed for your region." />
        ) : (
          <p role="status" className="mt-2 text-[13px] text-faint">Loading watch providers…</p>
        )}
      </div>
    );
  }
  return (
    <div className="mt-6">
      <SectionHeading>Streaming in {regionName}</SectionHeading>
      <ProviderGroup title="Stream" names={watch.flatrate} />
      <ProviderGroup title="Free" names={watch.free} />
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
          className="mt-4 flex min-h-11 items-center gap-2 rounded-xl bg-raised px-4 text-[13px] text-dim active:opacity-80"
        >
          <span className="min-w-0 flex-1">See all options on TMDB</span>
          <IconExternal className="size-4 shrink-0 text-faint" />
        </a>
      ) : null}
    </div>
  );
}

function InfoPage({ item, info, infoResolved }: { item: Item; info: TitleInfo | null; infoResolved: boolean }) {
  return (
    <>
      {info?.overview ? (
        <p className="text-[14px] leading-relaxed text-dim">{info.overview}</p>
      ) : !infoResolved ? (
        <p role="status" className="text-[13px] text-faint">Loading synopsis…</p>
      ) : (
        <Empty className="px-0 py-3" title="No synopsis available." />
      )}
      {info?.genres?.length ? (
        <div className="mt-4 flex flex-wrap gap-1.5">
          {info.genres.map((g) => (
            <Badge key={g} variant="secondary" className="h-auto rounded-full bg-raised px-3 py-1.5 text-[13px] text-dim">
              {g}
            </Badge>
          ))}
        </div>
      ) : null}
      <dl className="mt-5 divide-y divide-line/70 overflow-hidden rounded-2xl bg-raised">
        <InfoRow label="Rating" value={info?.voteAverage ? `${info.voteAverage.toFixed(1)} / 10` : null} />
        <InfoRow label={item.type === "movie" ? "Runtime" : "Episode length"} value={formatRuntime(info?.runtime ?? null)} />
        <InfoRow label="Release date" value={item.releaseDate?.slice(0, 10) ?? null} />
        <InfoRow label="Type" value={item.anime ? "Anime" : item.type === "tv" ? "TV series" : "Movie"} />
        <InfoRow label={item.type === "tv" ? "Series status" : "Release status"} value={item.tvStatus ?? null} />
        <InfoRow label="Added" value={new Date(item.addedAt).toISOString().slice(0, 10)} />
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
      <p className="text-[13px] text-faint">Loading cast…</p>
    );
  }
  return (
    <ul className="divide-y divide-line/60">
      {info.cast.map((c, i) => (
        <li key={`${c.name}-${i}`} className="flex items-center gap-3 py-2.5">
          <CastAvatar path={c.profile} name={c.name} />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[15px] text-fg">{c.name}</span>
            <span className="block truncate text-[11px] text-faint">{c.character ?? "Cast"}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

function SimilarPage({
  info,
  infoResolved,
  tracked,
  onOpenTitle,
}: {
  info: TitleInfo | null;
  infoResolved: boolean;
  tracked: Map<string, Item>;
  onOpenTitle: (id: string, preview?: Item) => void;
}) {
  const similar = info?.similar ?? [];
  if (!similar.length) {
    return infoResolved ? (
      <Empty className="px-0 py-3" title="No similar titles found." />
    ) : (
      <div className="space-y-1">
        <p role="status" className="text-[13px] text-faint">Loading similar titles…</p>
        <SkeletonRows count={6} />
      </div>
    );
  }
  return (
    <ul>
      {similar.map((r) => {
        const id = itemId(r.type, r.tmdbId);
        return (
          <li key={id} className="cv">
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
  onEdit,
  onRemove,
}: {
  label: string;
  value?: string | null;
  href: string | null;
  editing?: boolean;
  onEdit?: () => void;
  onRemove?: () => void;
}) {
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
      className="flex min-h-[52px] min-w-0 flex-1 items-center gap-3 px-4 py-2.5 active:bg-surface"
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
  ctx,
  info,
  name,
  onNameChange,
  template,
  onTemplateChange,
  editingId,
  customLinks,
  onSubmit,
  onStartEdit,
  onCancelEdit,
  onRemoveLink,
  customUrl,
  onCopy,
}: {
  ctx: LinkContext;
  info: TitleInfo | null;
  name: string;
  onNameChange: (value: string) => void;
  template: string;
  onTemplateChange: (value: string) => void;
  editingId: string | null;
  customLinks: { link: CustomLink; url: string | null }[];
  onSubmit: () => void;
  onStartEdit: (link: CustomLink) => void;
  onCancelEdit: () => void;
  onRemoveLink: (link: CustomLink) => void;
  customUrl: string | null;
  onCopy: () => void;
}) {
  const builderRef = useRef<HTMLDivElement | null>(null);
  const templateRef = useRef<HTMLTextAreaElement | null>(null);
  const selectionRef = useRef<{ start: number; end: number } | null>(null);
  const pendingCursorRef = useRef<number | null>(null);
  const isEditing = editingId !== null;

  useLayoutEffect(() => {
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
  }, [template]);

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

  return (
    <>
      <div className="divide-y divide-line/60 overflow-hidden rounded-2xl bg-raised">
        <LinkRow label="IMDb" value={info?.imdbId ?? null} href={imdbUrl(info?.imdbId)} />
        <LinkRow label="Trakt" href={traktUrl(ctx)} />
        <LinkRow label="TMDB" href={tmdbUrl(ctx)} />
        {customLinks.map(({ link, url }) => {
          const rowLabel = link.name || (url ? linkHost(url) : link.template);
          return (
            <LinkRow
              key={link.id}
              label={rowLabel}
              value={url ?? link.template}
              href={url}
              editing={editingId === link.id}
              onEdit={() => handleStartEdit(link)}
              onRemove={() => onRemoveLink(link)}
            />
          );
        })}
      </div>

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
              Tap a token to insert at cursor. Use {"{media(tv:movie)}"} for custom type prefixes.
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

        <div className="mt-3 rounded-xl bg-raised p-3">
          <p className="text-[11px] uppercase tracking-wider text-faint">Preview</p>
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

export default function InfoDrawer({
  item,
  items,
  info,
  infoResolved,
  open,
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
  onClose: () => void;
  onOpenTitle: (id: string, preview?: Item) => void;
  season: number;
  episode: number;
}) {
  const [page, setPage] = useState<Page>("info");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [linkName, setLinkName] = useState("");
  const [template, setTemplate] = useState(DEFAULT_TEMPLATE);
  const [prevOpen, setPrevOpen] = useState(open);
  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open) {
      setPage("info");
      setEditingId(null);
      setLinkName("");
      setTemplate(DEFAULT_TEMPLATE);
    }
  }
  const tracked = useMemo(() => byId(items), [items]);
  const customLinks = useCustomLinks();

  const ctx: LinkContext = {
    type: item.type,
    tmdbId: item.tmdbId,
    title: item.title,
    season: Math.max(1, season),
    episode: Math.max(1, episode),
    imdbId: info?.imdbId,
  };
  const customUrl = expandTemplate(template, ctx);

  const copyText = async (text: string, success: string, failure: string) => {
    try {
      await navigator.clipboard.writeText(text);
      showToast(success);
      haptic(8);
    } catch {
      showToast(failure);
    }
  };
  const copyUrl = () => {
    if (customUrl) void copyText(customUrl, "Link copied", "Could not copy link");
  };
  const copyTitle = () => void copyText(item.title, "Title copied", "Could not copy title");

  // Rows keep the template, not the expanded URL: every render re-expands it
  // with the title's current up-next season/episode.
  const savedLinks = customLinks.map((link) => ({ link, url: expandTemplate(link.template, ctx) }));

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
          className="block h-auto w-full min-w-0 gap-0 truncate rounded px-0 py-0 text-left text-[16px] font-semibold leading-tight text-fg hover:bg-transparent hover:text-fg active:opacity-80"
        >
          {item.title}
        </Button>
      }
      description={PAGE_LABEL[page]}
      pages={PAGES}
      page={page}
      onPageChange={setPage}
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
              tracked={tracked}
              onOpenTitle={onOpenTitle}
            />
          ) : null}
          {id === "links" ? (
            <LinksPage
              ctx={ctx}
              info={info}
              name={linkName}
              onNameChange={setLinkName}
              template={template}
              onTemplateChange={setTemplate}
              editingId={editingId}
              customLinks={savedLinks}
              onSubmit={submitLink}
              onStartEdit={startEdit}
              onCancelEdit={cancelEdit}
              onRemoveLink={removeLink}
              customUrl={customUrl}
              onCopy={copyUrl}
            />
          ) : null}
        </>
      )}
    />
  );
}
