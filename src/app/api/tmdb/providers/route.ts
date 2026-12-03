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
  const rawType = sp.get("type") ?? "all";
  if (rawType !== "tv" && rawType !== "movie" && rawType !== "all") {
    return jsonError("Invalid media type", 400);
  }

  const rawRegion = (sp.get("region") ?? "").trim().toUpperCase();
  const region = isValidRegionCode(rawRegion) ? rawRegion : regionFrom(req);

  try {
    const types: MediaType[] = rawType === "all" ? ["tv", "movie"] : [rawType];
    const [regionsRes, ...providerResponses] = await Promise.all([
      tmdb<{ results?: TmdbRegion[] }>("/watch/providers/regions", {}, PROVIDERS_REVALIDATE_SEC),
      ...types.map((t) =>
        tmdb<{ results?: TmdbProvider[] }>(`/watch/providers/${t}`, { watch_region: region }, PROVIDERS_REVALIDATE_SEC),
      ),
    ]);

    const merged = new Map<string, { id: string; label: string; logo: string | null; priority: number }>();
    for (const res of providerResponses) {
      for (const p of res.results ?? []) {
        if (!Number.isFinite(p.provider_id) || p.provider_id! <= 0 || !p.provider_name) continue;
        const id = String(p.provider_id);
        const label = String(p.provider_name).trim();
        if (!label) continue;
        const logo = typeof p.logo_path === "string" && p.logo_path ? p.logo_path : null;
        const priority = p.display_priorities?.[region] ?? p.display_priority ?? 9999;
        const existing = merged.get(id);
        if (!existing) {
          merged.set(id, { id, label, logo, priority });
        } else {
          merged.set(id, {
            id,
            label: existing.label || label,
            logo: existing.logo ?? logo,
            priority: Math.min(existing.priority, priority),
          });
        }
      }
    }

    const providers = [...merged.values()]
      .sort((a, b) => {
        if (a.priority !== b.priority) return a.priority - b.priority;
        return a.label.localeCompare(b.label);
      })
      .slice(0, 48)
      .map(({ id, label, logo }) => ({ id, label, logo }));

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
