import { jsonError, pageResponse, positivePage, tmdb, toSearchResult } from "@/lib/tmdb-server";
import type { SearchResult } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const q = (url.searchParams.get("q") ?? "").trim();
  // No app-side ceiling: the user can pull results until TMDB runs out.
  const page = positivePage(url.searchParams.get("page"));
  try {
    const data = q
      ? await tmdb("/search/multi", { query: q, include_adult: "false", page: String(page) }, 600)
      : await tmdb("/trending/all/week", { page: String(page) });
    const results = (data.results as any[])
      .map((r) => toSearchResult(r))
      .filter((r): r is SearchResult => r !== null);
    return Response.json(pageResponse(results, data, page));
  } catch (e) {
    return jsonError(String(e), 502);
  }
}
