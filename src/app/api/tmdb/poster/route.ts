import { getClientKey, rateLimitResponse, tmdbRateLimiter } from "@/lib/rate-limit";
import { jsonError } from "@/lib/tmdb-server";

export const dynamic = "force-dynamic";

const POSTER_PATH_RE = /^\/[A-Za-z0-9_-]+\.(jpg|jpeg|png|webp)$/i;

/**
 * Same-origin proxy for small (w92) TMDB poster thumbnails so Detail can sample
 * dominant colors on an offscreen canvas without cross-origin tainting.
 */
export async function GET(req: Request) {
  const limit = tmdbRateLimiter.check(getClientKey(req));
  if (!limit.ok) return rateLimitResponse(limit.retryAfterSec);

  const path = new URL(req.url).searchParams.get("path") ?? "";
  if (!POSTER_PATH_RE.test(path)) return jsonError("Invalid poster path", 400);

  try {
    const res = await fetch(`https://image.tmdb.org/t/p/w92${path}`, {
      next: { revalidate: 86400 },
    });
    if (!res.ok) return jsonError(`TMDB image ${res.status}`, 502);
    const contentType = res.headers.get("content-type") ?? "";
    if (!contentType.startsWith("image/")) return jsonError("Invalid image response", 502);

    return new Response(res.body, {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Cache-Control": "public, max-age=86400, immutable",
      },
    });
  } catch (e) {
    return jsonError(String(e), 502);
  }
}
