import type { GalleryImage } from "./types";

export type GalleryFilter = "all" | "backdrop" | "poster";

const MAX_BACKDROPS = 24;
const MAX_POSTERS = 18;

function isImagePath(value: unknown): value is string {
  return typeof value === "string" && value.startsWith("/") && value.length > 1;
}

function positiveNum(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : fallback;
}

function normalizeEntries(
  rawList: unknown,
  kind: GalleryImage["kind"],
  limit: number,
  seen: Set<string>,
): GalleryImage[] {
  if (!Array.isArray(rawList)) return [];
  const defaultRatio = kind === "backdrop" ? 16 / 9 : 2 / 3;
  const defaultW = kind === "backdrop" ? 1280 : 500;
  const defaultH = kind === "backdrop" ? 720 : 750;
  const out: GalleryImage[] = [];

  for (const entry of rawList) {
    if (!entry || typeof entry !== "object") continue;
    const r = entry as Record<string, unknown>;
    if (!isImagePath(r.file_path)) continue;
    if (seen.has(r.file_path)) continue;
    seen.add(r.file_path);

    const width = Math.round(positiveNum(r.width, defaultW));
    const height = Math.round(positiveNum(r.height, defaultH));
    const aspectRatio = positiveNum(r.aspect_ratio, width / height || defaultRatio);
    out.push({ path: r.file_path, kind, aspectRatio, width, height });
    if (out.length >= limit) break;
  }

  return out;
}

/** Extract, deduplicate, and normalize TMDB backdrops and posters for the Gallery tab. */
export function galleryFrom(
  value: unknown,
  fallbackBackdrop?: string | null,
  fallbackPoster?: string | null,
): GalleryImage[] {
  const images = (value && typeof value === "object" ? value : {}) as {
    backdrops?: unknown;
    posters?: unknown;
  };
  const seen = new Set<string>();
  const backdrops = normalizeEntries(images.backdrops, "backdrop", MAX_BACKDROPS, seen);
  const posters = normalizeEntries(images.posters, "poster", MAX_POSTERS, seen);

  if (backdrops.length === 0 && isImagePath(fallbackBackdrop) && !seen.has(fallbackBackdrop)) {
    seen.add(fallbackBackdrop);
    backdrops.push({ path: fallbackBackdrop, kind: "backdrop", aspectRatio: 16 / 9, width: 1280, height: 720 });
  }
  if (posters.length === 0 && isImagePath(fallbackPoster) && !seen.has(fallbackPoster)) {
    seen.add(fallbackPoster);
    posters.push({ path: fallbackPoster, kind: "poster", aspectRatio: 2 / 3, width: 500, height: 750 });
  }

  return [...backdrops, ...posters];
}

/** TMDB backdrop URL. `null`/`undefined`/empty paths return null so callers can fall back. */
export function backdropUrl(path: string | null | undefined, w: 300 | 780 | 1280 = 300): string | null {
  if (!isImagePath(path)) return null;
  return `https://image.tmdb.org/t/p/w${w}${path}`;
}

export function galleryThumbUrl(path: string, kind: GalleryImage["kind"]): string | null {
  if (kind === "backdrop") return backdropUrl(path, 780);
  if (!isImagePath(path)) return null;
  return `https://image.tmdb.org/t/p/w342${path}`;
}

export function galleryFullUrl(path: string, kind: GalleryImage["kind"]): string | null {
  if (kind === "backdrop") return backdropUrl(path, 1280);
  if (!isImagePath(path)) return null;
  return `https://image.tmdb.org/t/p/w780${path}`;
}

export function galleryOriginalUrl(path: string): string | null {
  if (!isImagePath(path)) return null;
  return `https://image.tmdb.org/t/p/original${path}`;
}

export function filterGallery(images: readonly GalleryImage[], filter: GalleryFilter): GalleryImage[] {
  if (filter === "all") return [...images];
  return images.filter((img) => img.kind === filter);
}

export function galleryCounts(images: readonly GalleryImage[]): { all: number; backdrop: number; poster: number } {
  let backdrop = 0;
  let poster = 0;
  for (const img of images) {
    if (img.kind === "backdrop") backdrop++;
    else poster++;
  }
  return { all: images.length, backdrop, poster };
}
