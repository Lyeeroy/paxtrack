import {
  TIMEFRAMES_BY_CATEGORY,
  normalizeBrowseMediaType,
  resolveBrowseEndpoint,
  type BrowseNonDiscoverCategory,
} from "@/lib/browse-timeframes";
import { DEFAULT_DISCOVER_FILTERS, normalizeFilters, tmdbDiscoverParams } from "@/lib/discover";
import { getClientKey, rateLimitResponse, tmdbRateLimiter } from "@/lib/rate-limit";
import type { Category, MediaType, SearchResult } from "@/lib/types";
import { jsonError, pageResponse, positivePage, regionFrom, tmdb, toSearchResult } from "@/lib/tmdb-server";

export const dynamic = "force-dynamic";

/** TMDB's upstream pagination ceiling across browse/discover endpoints. */
const TMDB_MAX_PAGE = 500;

type Shelf = { path: string; params: Record<string, string>; type?: MediaType };

function discoverShelf(url: URL, fallbackRegion: string): Shelf {
  const raw = (key: string) => url.searchParams.get(key) ?? "";
  // An unset client type is the default TV feed; only Movie switches endpoint.
  const type: MediaType = raw("type") === "movie" ? "movie" : "tv";
  // Rebuild from whitelisted values: no raw client param ever reaches TMDB.
  const f = normalizeFilters({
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
  return { path: `/discover/${type}`, params: tmdbDiscoverParams(f, fallbackRegion), type };
}

export async function GET(req: Request) {
  const limit = tmdbRateLimiter.check(getClientKey(req));
  if (!limit.ok) return rateLimitResponse(limit.retryAfterSec);

  const url = new URL(req.url);
  const category = (url.searchParams.get("category") ?? "") as Category;
  const mediaType = normalizeBrowseMediaType(url.searchParams.get("type"));
  const shelf: Shelf | undefined =
    category === "discover"
      ? discoverShelf(url, regionFrom(req))
      : Object.hasOwn(TIMEFRAMES_BY_CATEGORY, category)
        ? resolveBrowseEndpoint(
            category as BrowseNonDiscoverCategory,
            url.searchParams.get("timeFrame"),
            mediaType,
          )
        : undefined;
  if (!shelf) return jsonError("Unknown category", 400);
  const page = positivePage(url.searchParams.get("page"), TMDB_MAX_PAGE);
  try {
    const data = await tmdb(shelf.path, { ...(shelf.params ?? {}), page: String(page) });
    const results = (data.results as any[])
      .map((r) => toSearchResult(r, shelf.type))
      .filter((r): r is SearchResult => r !== null)
      .slice(0, 20);
    return Response.json(pageResponse(results, data, page, TMDB_MAX_PAGE));
  } catch (e) {
    return jsonError(String(e), 502);
  }
}
