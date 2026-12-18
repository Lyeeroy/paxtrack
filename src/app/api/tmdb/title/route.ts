import { galleryFrom } from "@/lib/gallery";
import { isAnime, regionFrom, tmdb, toSearchResult } from "@/lib/tmdb-server";
import type { CastMember, MediaType, SearchResult, WatchInfo } from "@/lib/types";

export const dynamic = "force-dynamic";

const TITLE_CACHE_TTL_MS = 3600_000;
const TITLE_CACHE_MAX = 200;
const titleCache = new Map<string, { payload: unknown; expiresAt: number }>();

function getCachedTitle(key: string): unknown | undefined {
  const entry = titleCache.get(key);
  if (!entry) return undefined;
  if (Date.now() > entry.expiresAt) {
    titleCache.delete(key);
    return undefined;
  }
  // Refresh LRU order on hit.
  titleCache.delete(key);
  titleCache.set(key, entry);
  return entry.payload;
}

function setCachedTitle(key: string, payload: unknown) {
  if (titleCache.has(key)) titleCache.delete(key);
  else if (titleCache.size >= TITLE_CACHE_MAX) {
    const oldest = titleCache.keys().next().value;
    if (oldest !== undefined) titleCache.delete(oldest);
  }
  titleCache.set(key, { payload, expiresAt: Date.now() + TITLE_CACHE_TTL_MS });
}

function castFrom(value: unknown): CastMember[] {
  const list = (value as { cast?: unknown[] } | undefined)?.cast ?? [];
  return (list as Record<string, unknown>[])
    .slice(0, 12)
    .map((c) => ({
      name: String(c.name ?? ""),
      character: c.character ? String(c.character) : null,
      profile: typeof c.profile_path === "string" ? c.profile_path : null,
    }))
    .filter((c) => c.name);
}

function similarFrom(recommendations: unknown, similar: unknown, type: MediaType, currentId: number): SearchResult[] {
  const recList = (recommendations as { results?: unknown[] } | undefined)?.results ?? [];
  const simList = (similar as { results?: unknown[] } | undefined)?.results ?? [];
  const seen = new Set<string>();
  const out: SearchResult[] = [];
  for (const raw of [...recList, ...simList]) {
    if (!raw || typeof raw !== "object") continue;
    const item = toSearchResult(raw as Parameters<typeof toSearchResult>[0], type);
    if (!item || !item.title) continue;
    if (item.type === type && item.tmdbId === currentId) continue;
    const key = `${item.type}-${item.tmdbId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
    if (out.length >= 20) break;
  }
  return out;
}

function watchFrom(value: unknown, region: string): WatchInfo | null {
  const regions = value as Record<string, Record<string, unknown>> | undefined;
  const r = regions?.[region] ?? regions?.US;
  if (!r) return null;
  const names = (key: string) =>
    ((r[key] as Record<string, unknown>[] | undefined) ?? [])
      .map((p) => String(p.provider_name ?? ""))
      .filter(Boolean)
      .slice(0, 10);
  return {
    country: region,
    link: typeof r.link === "string" ? r.link : null,
    flatrate: names("flatrate"),
    free: [...names("free"), ...names("ads")],
    rent: names("rent"),
    buy: names("buy"),
  };
}

/** Watch providers are a separate v3 endpoint; append_to_response ignores it. */
async function loadWatch(type: "movie" | "tv", id: number, region: string): Promise<WatchInfo | null> {
  try {
    const r = await tmdb(`/${type}/${id}/watch/providers`, { region });
    return watchFrom(r.results, region);
  } catch {
    return null;
  }
}

export async function GET(req: Request) {
  const sp = new URL(req.url).searchParams;
  const type = sp.get("type");
  const id = Number(sp.get("id"));
  if (!id || (type !== "tv" && type !== "movie")) {
    return Response.json({ error: "bad params" }, { status: 400 });
  }
  const region = regionFrom(req);
  const cacheKey = `${type}:${id}:${region}`;
  const cached = getCachedTitle(cacheKey);
  if (cached !== undefined) return Response.json(cached);

  const extra = {
    append_to_response: "external_ids,credits,images,recommendations,similar",
    include_image_language: "en,null",
    region,
  };
  try {
    if (type === "movie") {
      // Skip Next.js fetch cache (2 MB limit) on full title payloads and cache
      // the slim projected JSON in memory instead.
      const m = await tmdb(`/movie/${id}`, extra, 0);
      const payload = {
        type,
        tmdbId: id,
        title: m.title,
        poster: m.poster_path ?? null,
        backdrop: m.backdrop_path ?? null,
        releaseDate: m.release_date || null,
        runtime: m.runtime ?? null,
        overview: m.overview || null,
        genres: (m.genres ?? []).map((g: any) => g.name as string).filter(Boolean),
        voteAverage: m.vote_average ?? null,
        anime: isAnime((m.genres ?? []).map((g: any) => g.id as number), m.original_language),
        imdbId: (m.external_ids as any)?.imdb_id ?? null,
        cast: castFrom(m.credits),
        watch: await loadWatch("movie", id, region),
        gallery: galleryFrom(m.images, m.backdrop_path, m.poster_path),
        similar: similarFrom(m.recommendations, m.similar, "movie", id),
        seasons: [],
        status: m.status || null,
      };
      setCachedTitle(cacheKey, payload);
      return Response.json(payload);
    }

    const d = await tmdb(`/tv/${id}`, extra, 0);
    const seasonNums: number[] = ((d.seasons as any[] | undefined) ?? [])
      .map((s) => s.season_number as number)
      .filter((n) => n > 0);
    const seasons: { n: number; eps: { e: number; name: string; air: string | null }[] }[] = [];
    for (let i = 0; i < seasonNums.length; i += 6) {
      const chunk = seasonNums.slice(i, i + 6);
      const loaded = await Promise.all(
        chunk.map(async (n) => {
          try {
            const s = await tmdb(`/tv/${id}/season/${n}`, {}, 0);
            return {
              n,
              eps: ((s.episodes as any[] | undefined) ?? []).map((e) => ({
                e: e.episode_number as number,
                name: (e.name ?? `Episode ${e.episode_number}`) as string,
                air: (e.air_date ?? null) as string | null,
              })),
            };
          } catch (err) {
            if (err instanceof Error && err.message === "TMDB 404") return null;
            throw err;
          }
        }),
      );
      for (const s of loaded) if (s) seasons.push(s);
    }
    const payload = {
      type,
      tmdbId: id,
      title: d.name,
      poster: d.poster_path ?? null,
      backdrop: d.backdrop_path ?? null,
      anime: isAnime(
        (d.genres ?? []).map((g: any) => g.id as number),
        d.original_language,
        d.origin_country as string[] | undefined,
      ),
      status: d.status || null,
      releaseDate: d.first_air_date || null,
      lastAirDate: d.last_air_date || null,
      overview: d.overview || null,
      genres: (d.genres ?? []).map((g: any) => g.name as string).filter(Boolean),
      voteAverage: d.vote_average ?? null,
      runtime: (d.episode_run_time as number[] | undefined)?.[0] ?? null,
      imdbId: (d.external_ids as any)?.imdb_id ?? null,
      cast: castFrom(d.credits),
      watch: await loadWatch("tv", id, region),
      gallery: galleryFrom(d.images, d.backdrop_path, d.poster_path),
      similar: similarFrom(d.recommendations, d.similar, "tv", id),
      seasons,
    };
    setCachedTitle(cacheKey, payload);
    return Response.json(payload);
  } catch (e) {
    return Response.json({ error: String(e) }, { status: 502 });
  }
}
