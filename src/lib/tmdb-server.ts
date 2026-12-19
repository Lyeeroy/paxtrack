import { GENRES, regionFromTag } from "./discover";
import type { MediaType, SearchResult } from "./types";

const BASE = "https://api.themoviedb.org/3";

/** Region for watch providers. Accept-Language is the only per-user input; the
 * region is part of the TMDB cache key so one user's locale cannot leak into
 * another's cached response. */
export function regionFrom(req: Request): string {
  const first = (req.headers.get("accept-language") ?? "").split(",")[0] ?? "";
  return regionFromTag(first);
}

export async function tmdb<T = any>(path: string, params: Record<string, string> = {}, revalidate = 3600): Promise<T> {
  const key = process.env.TMDB_API_KEY;
  if (!key) throw new Error("TMDB_API_KEY missing");
  const qs = new URLSearchParams({ api_key: key, language: "en-US", ...params });
  const init: RequestInit = revalidate > 0 ? { next: { revalidate } } : { cache: "no-store" };
  const res = await fetch(`${BASE}${path}?${qs}`, init);
  if (!res.ok) throw new Error(`TMDB ${res.status}`);
  return res.json();
}

export function isAnime(genreIds: number[] | undefined, lang: string | undefined, country?: string[]) {
  const animation = (genreIds ?? []).includes(16);
  return animation && (lang === "ja" || (country ?? []).includes("JP"));
}

/** Map TMDB genre ids to display labels; the type-specific list wins over movie fallbacks. */
function genreLabels(ids: number[] | undefined, type: MediaType): string[] {
  if (!ids?.length) return [];
  const labels = new Map<string, string>();
  for (const g of [...GENRES.movie, ...GENRES[type]]) labels.set(g.id, g.label);
  return ids
    .map((id) => labels.get(String(id)))
    .filter((label): label is string => !!label)
    .slice(0, 2);
}

type TmdbResult = {
  id: number;
  media_type?: string;
  title?: string;
  name?: string;
  release_date?: string;
  first_air_date?: string;
  poster_path?: string | null;
  backdrop_path?: string | null;
  genre_ids?: number[];
  original_language?: string;
  origin_country?: string[];
};

/** The one TMDB → library projection, shared by search and browse. */
export function toSearchResult(r: TmdbResult, fallbackType?: MediaType): SearchResult | null {
  const type = (r.media_type ?? fallbackType) as MediaType | undefined;
  if (type !== "tv" && type !== "movie") return null;
  return {
    tmdbId: r.id as number,
    type,
    title: (r.title ?? r.name ?? "") as string,
    year: String(r.release_date ?? r.first_air_date ?? "").slice(0, 4),
    poster: (r.poster_path ?? null) as string | null,
    backdrop: r.backdrop_path ?? null,
    anime: isAnime(r.genre_ids, r.original_language, r.origin_country),
    genres: genreLabels(r.genre_ids, type),
  };
}

export function positivePage(value: string | null, cap = Infinity): number {
  const raw = Number(value ?? "1");
  const page = Number.isFinite(raw) ? Math.max(Math.floor(raw), 1) : 1;
  return Math.min(page, cap);
}

export function pageResponse(results: SearchResult[], data: any, page: number, cap = Infinity) {
  return {
    results,
    page: (data.page as number) || page,
    totalPages: Math.min((data.total_pages as number) || 1, cap),
  };
}

export function jsonError(message: string, status: number) {
  return Response.json({ error: message }, { status });
}
