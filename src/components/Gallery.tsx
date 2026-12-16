"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Dialog } from "@base-ui/react/dialog";
import { Empty } from "@/components/ui";
import { Skeleton } from "@/components/ui/skeleton";
import {
  filterGallery,
  galleryCounts,
  galleryFullUrl,
  galleryOriginalUrl,
  galleryThumbUrl,
  type GalleryFilter,
} from "@/lib/gallery";
import type { TitleInfo } from "@/lib/refresh";
import { haptic } from "@/lib/toast";
import type { GalleryImage, Item } from "@/lib/types";
import { cn } from "@/lib/utils";
import { IconBack, IconClose, IconExternal, IconGallery, IconNext, SectionHeading } from "./ui";

const FILTER_OPTIONS: readonly { id: GalleryFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "backdrop", label: "Backdrops" },
  { id: "poster", label: "Posters" },
];

function GalleryThumb({
  image,
  title,
  label,
  className,
  onOpen,
}: {
  image: GalleryImage;
  title: string;
  label: string;
  className?: string;
  onOpen: () => void;
}) {
  const [failed, setFailed] = useState(false);
  const src = galleryThumbUrl(image.path, image.kind);

  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={label}
      className={cn(
        "group relative block w-full overflow-hidden rounded-xl bg-raised text-left transition-transform duration-150 active:scale-[0.97]",
        className,
      )}
    >
      {src && !failed ? (
        // eslint-disable-next-line @next/next/no-img-element -- TMDB external host avoids Next image optimizer overhead
        <img
          src={src}
          alt={`${title} ${image.kind}`}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="h-full w-full object-cover"
        />
      ) : (
        <span className="flex h-full w-full flex-col items-center justify-center gap-1.5 px-2 text-center text-faint">
          <IconGallery className="size-5" />
          <span className="text-[11px]">Unavailable</span>
        </span>
      )}
    </button>
  );
}

function GalleryLightbox({
  title,
  images,
  index,
  onChangeIndex,
  onClose,
}: {
  title: string;
  images: readonly GalleryImage[];
  index: number | null;
  onChangeIndex: (next: number) => void;
  onClose: () => void;
}) {
  const [failedPath, setFailedPath] = useState<string | null>(null);
  const dragStart = useRef<{ id: number; x: number; y: number } | null>(null);
  const stopDragWindow = useRef<(() => void) | null>(null);

  const clearDrag = useCallback(() => {
    dragStart.current = null;
    stopDragWindow.current?.();
    stopDragWindow.current = null;
  }, []);

  const open = index !== null && index >= 0 && index < images.length;
  useEffect(() => {
    if (!open) clearDrag();
  }, [open, clearDrag]);
  useEffect(() => clearDrag, [clearDrag]);

  const current = open ? images[index] : null;
  const src = current ? galleryFullUrl(current.path, current.kind) : null;
  const originalHref = current ? galleryOriginalUrl(current.path) : null;

  const canPrev = open && index > 0;
  const canNext = open && index < images.length - 1;

  const goPrev = () => {
    if (!canPrev || index === null) return;
    haptic(6);
    onChangeIndex(index - 1);
  };

  const goNext = () => {
    if (!canNext || index === null) return;
    haptic(6);
    onChangeIndex(index + 1);
  };

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-[55] bg-black/95 transition-opacity duration-150 data-ending-style:opacity-0 data-starting-style:opacity-0 supports-[-webkit-touch-callout:none]:absolute supports-[-webkit-touch-callout:none]:bottom-auto supports-[-webkit-touch-callout:none]:h-(--app-vh)" />
        <Dialog.Popup
          data-gallery-lightbox=""
          onKeyDown={(e) => {
            if (e.key === "ArrowLeft") {
              e.preventDefault();
              goPrev();
            } else if (e.key === "ArrowRight") {
              e.preventDefault();
              goNext();
            }
          }}
          className="fixed inset-0 z-[55] flex flex-col justify-between bg-black outline-none select-none supports-[-webkit-touch-callout:none]:absolute supports-[-webkit-touch-callout:none]:bottom-auto supports-[-webkit-touch-callout:none]:h-(--app-vh)"
        >
          <div className="mx-auto flex w-full max-w-xl items-center justify-between gap-2 px-4 pb-2 pt-[calc(env(safe-area-inset-top)+12px)]">
            <div className="min-w-0 flex-1">
              <Dialog.Title className="truncate text-[15px] font-medium text-fg">
                {title}
              </Dialog.Title>
              <Dialog.Description className="truncate text-xs tabular-nums text-dim">
                {current && index !== null
                  ? `${index + 1} / ${images.length} · ${current.kind === "backdrop" ? "Backdrop" : "Poster"} · ${current.width}×${current.height}`
                  : ""}
              </Dialog.Description>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              {originalHref ? (
                <a
                  href={originalHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Open original image"
                  className="flex size-11 items-center justify-center rounded-full text-dim active:bg-surface hover:text-fg"
                >
                  <IconExternal className="size-5" />
                </a>
              ) : null}
              <Dialog.Close
                aria-label="Close image viewer"
                className="flex size-11 items-center justify-center rounded-full text-dim active:bg-surface hover:text-fg"
              >
                <IconClose className="size-5" />
              </Dialog.Close>
            </div>
          </div>

          <div
            className="mx-auto flex min-h-0 w-full max-w-3xl flex-1 items-center justify-center px-4 py-2"
            onPointerDown={(e) => {
              if (!e.isPrimary || (e.pointerType === "mouse" && e.button !== 0)) return;
              clearDrag();
              const pointerId = e.pointerId;
              dragStart.current = { id: pointerId, x: e.clientX, y: e.clientY };

              const onWindowUp = (ev: PointerEvent) => {
                if (ev.pointerId !== pointerId) return;
                const start = dragStart.current;
                clearDrag();
                if (!start || start.id !== pointerId) return;
                const dx = ev.clientX - start.x;
                const dy = ev.clientY - start.y;
                if (Math.abs(dx) >= 48 && Math.abs(dx) > Math.abs(dy)) {
                  if (dx < 0) goNext();
                  else goPrev();
                }
              };
              const onWindowCancel = (ev: PointerEvent) => {
                if (ev.pointerId === pointerId) clearDrag();
              };
              const onWindowEscape = () => clearDrag();

              window.addEventListener("pointerup", onWindowUp, true);
              window.addEventListener("pointercancel", onWindowCancel, true);
              window.addEventListener("blur", onWindowEscape);
              window.addEventListener("pagehide", onWindowEscape);
              stopDragWindow.current = () => {
                window.removeEventListener("pointerup", onWindowUp, true);
                window.removeEventListener("pointercancel", onWindowCancel, true);
                window.removeEventListener("blur", onWindowEscape);
                window.removeEventListener("pagehide", onWindowEscape);
              };
            }}
            onPointerCancel={(e) => {
              if (dragStart.current?.id === e.pointerId) clearDrag();
            }}
          >
            {current && src && failedPath !== current.path ? (
              // eslint-disable-next-line @next/next/no-img-element -- TMDB external host avoids Next image optimizer overhead
              <img
                key={current.path}
                src={src}
                alt={`${title} ${current.kind} ${index !== null ? index + 1 : ""}`}
                referrerPolicy="no-referrer"
                onError={() => setFailedPath(current.path)}
                className="max-h-full max-w-full rounded-xl object-contain"
              />
            ) : current ? (
              <div className="flex flex-col items-center gap-2 rounded-2xl bg-surface px-6 py-8 text-dim">
                <IconGallery className="size-7 text-faint" />
                <p className="text-xs">Image unavailable</p>
              </div>
            ) : null}
          </div>

          <div className="mx-auto flex w-full max-w-xl items-center justify-between gap-3 px-4 pb-[calc(var(--app-bottom-inset,env(safe-area-inset-bottom))+16px)] pt-3">
            <button
              type="button"
              onClick={goPrev}
              disabled={!canPrev}
              aria-label="Previous image"
              className="flex h-11 items-center gap-1.5 rounded-full border border-line bg-surface px-4 text-xs font-semibold text-fg active:bg-raised disabled:opacity-40"
            >
              <IconBack className="size-4" />
              <span>Prev</span>
            </button>
            <span className="text-xs tabular-nums text-faint">
              {open && index !== null ? `${index + 1} of ${images.length}` : ""}
            </span>
            <button
              type="button"
              onClick={goNext}
              disabled={!canNext}
              aria-label="Next image"
              className="flex h-11 items-center gap-1.5 rounded-full border border-line bg-surface px-4 text-xs font-semibold text-fg active:bg-raised disabled:opacity-40"
            >
              <span>Next</span>
              <IconNext className="size-4" />
            </button>
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export default function GalleryPage({
  item,
  info,
  infoResolved,
}: {
  item: Item;
  info: TitleInfo | null;
  infoResolved: boolean;
}) {
  const [filter, setFilter] = useState<GalleryFilter>("all");
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);

  const images = useMemo(() => info?.gallery ?? [], [info?.gallery]);
  const counts = useMemo(() => galleryCounts(images), [images]);
  const hasBothKinds = counts.backdrop > 0 && counts.poster > 0;
  const activeFilter: GalleryFilter = hasBothKinds ? filter : "all";
  const visible = useMemo(() => filterGallery(images, activeFilter), [images, activeFilter]);

  if (!images.length) {
    if (infoResolved) {
      return <Empty className="px-0 py-3" title="No gallery images available." />;
    }
    return (
      <div className="space-y-3">
        <p role="status" className="sr-only">Loading gallery…</p>
        <div className="space-y-2" aria-hidden="true">
          <Skeleton className="h-3 w-24 rounded bg-raised" />
          <div className="grid grid-cols-2 gap-2">
            <Skeleton className="col-span-2 aspect-video w-full rounded-xl bg-raised" />
            <Skeleton className="aspect-video w-full rounded-xl bg-raised" />
            <Skeleton className="aspect-video w-full rounded-xl bg-raised" />
          </div>
        </div>
      </div>
    );
  }

  const backdrops = visible.filter((img) => img.kind === "backdrop");
  const posters = visible.filter((img) => img.kind === "poster");
  const posterOffset = backdrops.length;

  return (
    <>
      {hasBothKinds ? (
        <div role="group" aria-label="Filter gallery" className="no-scrollbar flex gap-1.5 overflow-x-auto pb-3 pt-0.5">
          {FILTER_OPTIONS.map((opt) => {
            const active = activeFilter === opt.id;
            const count = counts[opt.id];
            return (
              <button
                key={opt.id}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  haptic(6);
                  setFilter(opt.id);
                  setViewerIndex(null);
                }}
                className={cn(
                  "h-9 shrink-0 whitespace-nowrap rounded-full px-3.5 text-xs font-semibold tabular-nums transition-colors active:scale-[0.97]",
                  active ? "bg-accent font-semibold text-black hover:bg-accent-hover" : "bg-chip font-semibold text-white active:bg-raised",
                )}
              >
                {opt.label} {count}
              </button>
            );
          })}
        </div>
      ) : null}

      {backdrops.length ? (
        <div>
          <SectionHeading className="pb-2 tabular-nums">
            Backdrops · {backdrops.length}
          </SectionHeading>
          <div className="grid grid-cols-2 gap-2">
            {backdrops.map((img, i) => (
              <GalleryThumb
                key={img.path}
                image={img}
                title={item.title}
                label={`View backdrop ${i + 1} of ${backdrops.length}`}
                className={i === 0 ? "col-span-2 aspect-video" : "aspect-video"}
                onOpen={() => {
                  haptic(8);
                  setViewerIndex(i);
                }}
              />
            ))}
          </div>
        </div>
      ) : null}

      {posters.length ? (
        <div className={backdrops.length ? "mt-5" : undefined}>
          <SectionHeading className="pb-2 tabular-nums">
            Posters · {posters.length}
          </SectionHeading>
          <div className="grid grid-cols-3 gap-2">
            {posters.map((img, i) => (
              <GalleryThumb
                key={img.path}
                image={img}
                title={item.title}
                label={`View poster ${i + 1} of ${posters.length}`}
                className="aspect-[2/3]"
                onOpen={() => {
                  haptic(8);
                  setViewerIndex(posterOffset + i);
                }}
              />
            ))}
          </div>
        </div>
      ) : null}

      <GalleryLightbox
        title={item.title}
        images={visible}
        index={viewerIndex}
        onChangeIndex={setViewerIndex}
        onClose={() => setViewerIndex(null)}
      />
    </>
  );
}
