import { isValidRegionCode } from "@/lib/discover";
import { getClientKey, rateLimitResponse, tmdbRateLimiter } from "@/lib/rate-limit";
import { jsonError, regionFrom, tmdb } from "@/lib/tmdb-server";
import type { MediaType } from "@/lib/types";

export const dynamic = "force-dynamic";

const PROVIDERS_REVALIDATE_SEC = 86400;

type TmdbProvider = {
  provider_id?: number;
  provider_name?: string;
  logo_path?: string | null;
  display_priority?: number;
  display_priorities?: Record<string, number>;
};

type TmdbRegion = {
  iso_3166_1?: string;
  english_name?: string;
  native_name?: string;
};

export async function GET(req: Request) {
  const limit = tmdbRateLimiter.check(getClientKey(req));
  if (!limit.ok) return rateLimitResponse(limit.retryAfterSec);

  const sp = new URL(req.url).searchParams;
  const rawType = sp.get("type") ?? "tv";
  if (rawType !== "tv" && rawType !== "movie") {
    return jsonError("Invalid media type", 400);
  }
  const type: MediaType = rawType;

  const rawRegion = (sp.get("region") ?? "").trim().toUpperCase();
  const region = isValidRegionCode(rawRegion) ? rawRegion : regionFrom(req);

  try {
    const [providersRes, regionsRes] = await Promise.all([
      tmdb<{ results?: TmdbProvider[] }>(`/watch/providers/${type}`, { watch_region: region }, PROVIDERS_REVALIDATE_SEC),
      tmdb<{ results?: TmdbRegion[] }>("/watch/providers/regions", {}, PROVIDERS_REVALIDATE_SEC),
    ]);

    const seenProviders = new Set<string>();
    const providers = (providersRes.results ?? [])
      .filter((p) => Number.isFinite(p.provider_id) && p.provider_id! > 0 && p.provider_name)
      .sort((a, b) => {
        const pa = a.display_priorities?.[region] ?? a.display_priority ?? 9999;
        const pb = b.display_priorities?.[region] ?? b.display_priority ?? 9999;
        if (pa !== pb) return pa - pb;
        return String(a.provider_name).localeCompare(String(b.provider_name));
      })
      .map((p) => ({
        id: String(p.provider_id),
        label: String(p.provider_name).trim(),
        logo: typeof p.logo_path === "string" && p.logo_path ? p.logo_path : null,
      }))
      .filter((p) => {
        if (!p.label || seenProviders.has(p.id)) return false;
        seenProviders.add(p.id);
        return true;
      })
      .slice(0, 48);

    const seenRegions = new Set<string>();
    const regions = (regionsRes.results ?? [])
      .map((r) => ({
        code: String(r.iso_3166_1 ?? "").trim().toUpperCase(),
        label: String(r.english_name || r.native_name || r.iso_3166_1 || "").trim(),
      }))
      .filter((r) => {
        if (!isValidRegionCode(r.code) || !r.label || seenRegions.has(r.code)) return false;
        seenRegions.add(r.code);
        return true;
      })
      .sort((a, b) => a.label.localeCompare(b.label));

    return Response.json({ region, providers, regions });
  } catch (e) {
    return jsonError(String(e), 502);
  }
}
