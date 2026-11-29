import { DEFAULT_DISCOVER_FILTERS, normalizeFilters, tmdbDiscoverParams } from "@/lib/discover";
import type { Category, MediaType, SearchResult } from "@/lib/types";
import { jsonError, pageResponse, positivePage, tmdb, toSearchResult } from "@/lib/tmdb-server";

export const dynamic = "force-dynamic";

/** Default Browse columns stay shallow; Discover follows TMDB's own page count. */
const MAX_PAGE = 500;

type Shelf = { path: string; params: Record<string, string>; type?: MediaType };

/** Endpoints without media_type get an explicit type. Discover is filtered per request. */
const SHELVES: Record<Exclude<Category, "discover">, Shelf> = {
  trending: { path: "/trending/all/week", params: {} },
  popular: { path: "/movie/popular", params: {}, type: "movie" },
  "top-rated": { path: "/movie/top_rated", params: {}, type: "movie" },
  "in-cinema": { path: "/movie/now_playing", params: {}, type: "movie" },
};

function discoverShelf(url: URL): Shelf {
  const raw = (key: string) => url.searchParams.get(key) ?? "";
  // An unset client type is the default TV feed; only Movie switches endpoint.
  const type: MediaType = raw("type") === "movie" ? "movie" : "tv";
  // Rebuild from whitelisted values: no raw client param ever reaches TMDB.
  const f = normalizeFilters({
    ...DEFAULT_DISCOVER_FILTERS,
    type,
    genre: raw("genre").split(",").filter(Boolean),
    language: raw("language"),
    minRating: Number(raw("minRating") || 0),
    yearFrom: raw("yearFrom"),
    yearTo: raw("yearTo"),
  });
  return { path: `/discover/${type}`, params: tmdbDiscoverParams(f), type };
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const category = (url.searchParams.get("category") ?? "") as Category;
  const shelf: Shelf | undefined =
    category === "discover"
      ? discoverShelf(url)
      : Object.hasOwn(SHELVES, category)
        ? SHELVES[category as Exclude<Category, "discover">]
        : undefined;
  if (!shelf) return jsonError("Unknown category", 400);
  const capped = category === "discover" ? Infinity : MAX_PAGE;
  const page = positivePage(url.searchParams.get("page"), capped);
  try {
    const data = await tmdb(shelf.path, { ...(shelf.params ?? {}), page: String(page) });
    const results = (data.results as any[])
      .map((r) => toSearchResult(r, shelf.type))
      .filter((r): r is SearchResult => r !== null)
      .slice(0, 20);
    return Response.json(pageResponse(results, data, page, capped));
  } catch (e) {
    return jsonError(String(e), 502);
  }
}
