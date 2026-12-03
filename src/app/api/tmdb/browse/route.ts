import {
  TIMEFRAMES_BY_CATEGORY,
  normalizeBrowseMediaType,
  resolveBrowseEndpoint,
  type BrowseNonDiscoverCategory,
} from "@/lib/browse-timeframes";
import { DEFAULT_DISCOVER_FILTERS, filtersActive, normalizeFilters, tmdbDiscoverParams, type DiscoverFilters } from "@/lib/discover";
import { getClientKey, rateLimitResponse, tmdbRateLimiter } from "@/lib/rate-limit";
import type { Category, MediaType, SearchResult } from "@/lib/types";
import { jsonError, pageResponse, positivePage, regionFrom, tmdb, toSearchResult } from "@/lib/tmdb-server";

export const dynamic = "force-dynamic";

/** TMDB's upstream pagination ceiling across browse/discover endpoints. */
const TMDB_MAX_PAGE = 500;

type Shelf = { path: string; params: Record<string, string>; type?: MediaType };

function parseDiscoverFilters(url: URL, type: MediaType | ""): DiscoverFilters {
  const raw = (key: string) => url.searchParams.get(key) ?? "";
  // Rebuild from whitelisted values: no raw client param ever reaches TMDB.
  return normalizeFilters({
    ...DEFAULT_DISCOVER_FILTERS,
    type,
    genre: raw("genre").split(",").filter(Boolean),
    providers: raw("providers").split(",").filter(Boolean),
    watchRegion: raw("region"),
    language: raw("language"),
    minRating: Number(raw("minRating") || 0),
    yearFrom: raw("yearFrom"),
    yearTo: raw("yearTo"),
  });
}

function discoverShelf(url: URL, fallbackRegion: string): Shelf | { mixed: true; filters: DiscoverFilters } {
  const rawType = url.searchParams.get("type") ?? "";
  if (rawType === "tv" || rawType === "movie") {
    const f = parseDiscoverFilters(url, rawType);
    return { path: `/discover/${rawType}`, params: tmdbDiscoverParams(f, fallbackRegion, rawType), type: rawType };
  }
  const f = parseDiscoverFilters(url, "");
  if (filtersActive(f)) {
    return { mixed: true, filters: f };
  }
  // Unfiltered Discover without an explicit type keeps the default TV feed.
  return { path: "/discover/tv", params: tmdbDiscoverParams(f, fallbackRegion, "tv"), type: "tv" };
}

function mergeTvAndMovie(tvRaw: any[], movieRaw: any[]): SearchResult[] {
  const toRanked = (rawList: any[], type: MediaType) =>
    rawList
      .slice(0, 20)
      .map((r) => ({ item: toSearchResult(r, type), pop: Number(r?.popularity) || 0 }))
      .filter((x): x is { item: SearchResult; pop: number } => x.item !== null);

  const tvItems = toRanked(tvRaw, "tv");
  const movieItems = toRanked(movieRaw, "movie");
  const merged: SearchResult[] = [];
  const maxLen = Math.max(tvItems.length, movieItems.length);
  for (let i = 0; i < maxLen; i++) {
    const tv = tvItems[i];
    const movie = movieItems[i];
    if (tv && movie) {
      if (movie.pop > tv.pop) merged.push(movie.item, tv.item);
      else merged.push(tv.item, movie.item);
    } else if (tv) {
      merged.push(tv.item);
    } else if (movie) {
      merged.push(movie.item);
    }
  }
  return merged;
}

export async function GET(req: Request) {
  const limit = tmdbRateLimiter.check(getClientKey(req));
  if (!limit.ok) return rateLimitResponse(limit.retryAfterSec);

  const url = new URL(req.url);
  const category = (url.searchParams.get("category") ?? "") as Category;
  const mediaType = normalizeBrowseMediaType(url.searchParams.get("type"));
  const fallbackRegion = regionFrom(req);
  const resolved =
    category === "discover"
      ? discoverShelf(url, fallbackRegion)
      : Object.hasOwn(TIMEFRAMES_BY_CATEGORY, category)
        ? resolveBrowseEndpoint(
            category as BrowseNonDiscoverCategory,
            url.searchParams.get("timeFrame"),
            mediaType,
          )
        : undefined;
  if (!resolved) return jsonError("Unknown category", 400);
  const page = positivePage(url.searchParams.get("page"), TMDB_MAX_PAGE);
  try {
    if ("mixed" in resolved) {
      const [tvData, movieData] = await Promise.all([
        tmdb("/discover/tv", { ...tmdbDiscoverParams(resolved.filters, fallbackRegion, "tv"), page: String(page) }),
        tmdb("/discover/movie", { ...tmdbDiscoverParams(resolved.filters, fallbackRegion, "movie"), page: String(page) }),
      ]);
      const results = mergeTvAndMovie(tvData.results ?? [], movieData.results ?? []);
      const totalPages = Math.min(
        Math.max(Number(tvData.total_pages) || 0, Number(movieData.total_pages) || 0, 1),
        TMDB_MAX_PAGE,
      );
      return Response.json({ results, page, totalPages });
    }

    const data = await tmdb(resolved.path, { ...(resolved.params ?? {}), page: String(page) });
    const results = (data.results as any[])
      .map((r) => toSearchResult(r, resolved.type))
      .filter((r): r is SearchResult => r !== null)
      .slice(0, 20);
    return Response.json(pageResponse(results, data, page, TMDB_MAX_PAGE));
  } catch (e) {
    return jsonError(String(e), 502);
  }
}
