import { getClientKey, rateLimitResponse, tmdbRateLimiter } from "@/lib/rate-limit";
import { jsonError, pageResponse, positivePage, tmdb, toSearchResult } from "@/lib/tmdb-server";
import type { SearchResult } from "@/lib/types";

export const dynamic = "force-dynamic";

/** TMDB's upstream pagination ceiling and query length cap. */
const TMDB_MAX_PAGE = 500;
const MAX_QUERY_LEN = 200;

export async function GET(req: Request) {
  const limit = tmdbRateLimiter.check(getClientKey(req));
  if (!limit.ok) return rateLimitResponse(limit.retryAfterSec);

  const url = new URL(req.url);
  const q = (url.searchParams.get("q") ?? "").trim();
  if (q.length > MAX_QUERY_LEN) return jsonError("Query too long", 400);

  const page = positivePage(url.searchParams.get("page"), TMDB_MAX_PAGE);
  try {
    const data = q
      ? await tmdb("/search/multi", { query: q, include_adult: "false", page: String(page) }, 600)
      : await tmdb("/trending/all/week", { page: String(page) });
    const results = (data.results as any[])
      .map((r) => toSearchResult(r))
      .filter((r): r is SearchResult => r !== null);
    return Response.json(pageResponse(results, data, page, TMDB_MAX_PAGE));
  } catch (e) {
    return jsonError(String(e), 502);
  }
}
