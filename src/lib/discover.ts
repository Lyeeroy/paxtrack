import { todayStr } from "./episodes";
import { touchPrefUpdatedAt } from "./prefs-sync";
import type { MediaType } from "./types";

export type DiscoverSort = "popularity" | "rating" | "newest";

export interface DiscoverFilters {
  /** Empty until the user explicitly picks a medium (mixed TV + Movies for platform filters); genre ids differ per type. */
  type: MediaType | "";
  /** Sort order for Discover results; applies to both single-type and mixed TV + Movie feeds. */
  sort: DiscoverSort;
  /** TMDB genre ids, valid for the selected type. All of them must match (AND). */
  genre: string[];
  /** TMDB genre ids, valid for the selected type. All of them are excluded (without_genres). */
  excludeGenre: string[];
  /** TMDB watch provider ids for the selected watchRegion. Any selected platform matches (OR). */
  providers: string[];
  /** ISO 3166-1 alpha-2 country code for watch providers (e.g. "CZ", "US"). Empty means auto-detect. */
  watchRegion: string;
  /** ISO 639-1 original language. */
  language: string;
  /** vote_average.gte, 0–10. */
  minRating: number;
  /** Four-digit release years, inclusive. */
  yearFrom: string;
  yearTo: string;
}

export const DEFAULT_DISCOVER_FILTERS: DiscoverFilters = {
  type: "",
  sort: "popularity",
  genre: [],
  excludeGenre: [],
  providers: [],
  watchRegion: "",
  language: "",
  minRating: 0,
  yearFrom: "",
  yearTo: "",
};

/** Movie and TV genre ids differ for a few names, so keep both lists. */
export const GENRES: Record<MediaType, { id: string; label: string }[]> = {
  movie: [
    { id: "28", label: "Action" },
    { id: "12", label: "Adventure" },
    { id: "16", label: "Animation" },
    { id: "35", label: "Comedy" },
    { id: "80", label: "Crime" },
    { id: "99", label: "Documentary" },
    { id: "18", label: "Drama" },
    { id: "10751", label: "Family" },
    { id: "14", label: "Fantasy" },
    { id: "36", label: "History" },
    { id: "27", label: "Horror" },
    { id: "10402", label: "Music" },
    { id: "9648", label: "Mystery" },
    { id: "10749", label: "Romance" },
    { id: "878", label: "Science fiction" },
    { id: "53", label: "Thriller" },
    { id: "10752", label: "War" },
    { id: "37", label: "Western" },
  ],
  tv: [
    { id: "10759", label: "Action & adventure" },
    { id: "16", label: "Animation" },
    { id: "35", label: "Comedy" },
    { id: "80", label: "Crime" },
    { id: "99", label: "Documentary" },
    { id: "18", label: "Drama" },
    { id: "10751", label: "Family" },
    { id: "10762", label: "Kids" },
    { id: "9648", label: "Mystery" },
    { id: "10763", label: "News" },
    { id: "10764", label: "Reality" },
    { id: "10765", label: "Sci-fi & fantasy" },
    { id: "10766", label: "Soap" },
    { id: "10767", label: "Talk" },
    { id: "10768", label: "War & politics" },
    { id: "37", label: "Western" },
  ],
};

export const LANGUAGES: { code: string; label: string }[] = [
  { code: "en", label: "English" },
  { code: "ja", label: "Japanese" },
  { code: "ko", label: "Korean" },
  { code: "zh", label: "Chinese" },
  { code: "es", label: "Spanish" },
  { code: "fr", label: "French" },
  { code: "de", label: "German" },
  { code: "it", label: "Italian" },
  { code: "pt", label: "Portuguese" },
  { code: "ru", label: "Russian" },
  { code: "hi", label: "Hindi" },
  { code: "th", label: "Thai" },
  { code: "tr", label: "Turkish" },
  { code: "pl", label: "Polish" },
  { code: "nl", label: "Dutch" },
  { code: "sv", label: "Swedish" },
  { code: "da", label: "Danish" },
  { code: "no", label: "Norwegian" },
  { code: "fi", label: "Finnish" },
  { code: "ar", label: "Arabic" },
  { code: "he", label: "Hebrew" },
  { code: "id", label: "Indonesian" },
  { code: "vi", label: "Vietnamese" },
  { code: "cs", label: "Czech" },
  { code: "el", label: "Greek" },
];

export interface WatchProvider {
  id: string;
  label: string;
  logo: string | null;
}

/** Curated streaming providers used as instant fallback before TMDB regional list loads. */
export const FALLBACK_PROVIDERS: WatchProvider[] = [
  { id: "8", label: "Netflix", logo: null },
  { id: "119", label: "Amazon Prime Video", logo: null },
  { id: "9", label: "Amazon Prime Video (US)", logo: null },
  { id: "337", label: "Disney Plus", logo: null },
  { id: "1899", label: "Max", logo: null },
  { id: "350", label: "Apple TV+", logo: null },
  { id: "1773", label: "SkyShowtime", logo: null },
  { id: "283", label: "Crunchyroll", logo: null },
  { id: "15", label: "Hulu", logo: null },
  { id: "531", label: "Paramount Plus", logo: null },
  { id: "386", label: "Peacock Premium", logo: null },
  { id: "626", label: "Voyo", logo: null },
  { id: "381", label: "Canal+", logo: null },
  { id: "11", label: "MUBI", logo: null },
  { id: "2", label: "Apple TV", logo: null },
  { id: "3", label: "Google Play Movies", logo: null },
];

/** Common watch regions used as fallback before TMDB regions list loads. */
export const FALLBACK_REGIONS: { code: string; label: string }[] = [
  { code: "AU", label: "Australia" },
  { code: "AT", label: "Austria" },
  { code: "BE", label: "Belgium" },
  { code: "BR", label: "Brazil" },
  { code: "CA", label: "Canada" },
  { code: "CZ", label: "Czech Republic" },
  { code: "DK", label: "Denmark" },
  { code: "FI", label: "Finland" },
  { code: "FR", label: "France" },
  { code: "DE", label: "Germany" },
  { code: "IN", label: "India" },
  { code: "IE", label: "Ireland" },
  { code: "IT", label: "Italy" },
  { code: "JP", label: "Japan" },
  { code: "MX", label: "Mexico" },
  { code: "NL", label: "Netherlands" },
  { code: "NZ", label: "New Zealand" },
  { code: "NO", label: "Norway" },
  { code: "PL", label: "Poland" },
  { code: "PT", label: "Portugal" },
  { code: "SK", label: "Slovakia" },
  { code: "KR", label: "South Korea" },
  { code: "ES", label: "Spain" },
  { code: "SE", label: "Sweden" },
  { code: "CH", label: "Switzerland" },
  { code: "GB", label: "United Kingdom" },
  { code: "US", label: "United States" },
];

export const RATINGS = [0, 6, 7, 8, 9];

const WATCH_REGION_KEY = "tracker:watch-region";
const PROVIDER_NAMES_KEY = "tracker:provider-names";
const providerNameMap = new Map<string, string>(FALLBACK_PROVIDERS.map((p) => [p.id, p.label]));
let providerNamesLoaded = false;

function loadStoredProviderNames() {
  if (providerNamesLoaded || typeof localStorage === "undefined") return;
  providerNamesLoaded = true;
  try {
    const raw = localStorage.getItem(PROVIDER_NAMES_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== "object") return;
    for (const [id, name] of Object.entries(parsed)) {
      if (/^\d{1,6}$/.test(id) && typeof name === "string" && name) {
        providerNameMap.set(id, name);
      }
    }
  } catch {
    // Ignore storage/corrupt JSON issues; fallbacks remain available.
  }
}

export function registerProviderNames(list: readonly { id: string; label: string }[]) {
  loadStoredProviderNames();
  let changed = false;
  for (const item of list) {
    if (/^\d{1,6}$/.test(item.id) && item.label && providerNameMap.get(item.id) !== item.label) {
      providerNameMap.set(item.id, item.label);
      changed = true;
    }
  }
  if (changed && typeof localStorage !== "undefined") {
    try {
      const entries = Object.fromEntries([...providerNameMap.entries()].slice(-150));
      localStorage.setItem(PROVIDER_NAMES_KEY, JSON.stringify(entries));
    } catch {
      // Private mode / quota exceeded.
    }
  }
}

export function providerLabel(id: string): string {
  loadStoredProviderNames();
  return providerNameMap.get(id) ?? `Platform #${id}`;
}

export function isValidRegionCode(code: string): boolean {
  return /^[A-Z]{2}$/.test(code);
}

/** Resolve an ISO 3166-1 alpha-2 region code from a BCP-47 tag (e.g. "cs-CZ" or "cs"). */
export function regionFromTag(tag: string): string {
  const clean = tag.split(";")[0].trim();
  if (!clean) return "US";
  try {
    const locale = new Intl.Locale(clean);
    const region = (locale.region || locale.maximize().region || "US").toUpperCase();
    return isValidRegionCode(region) ? region : "US";
  } catch {
    return "US";
  }
}

let preferredWatchRegion: string | null | undefined = undefined;
const watchRegionListeners = new Set<() => void>();

function loadPreferredWatchRegion(): string | null {
  if (typeof localStorage === "undefined") return null;
  try {
    const saved = (localStorage.getItem(WATCH_REGION_KEY) ?? "").trim().toUpperCase();
    return isValidRegionCode(saved) ? saved : null;
  } catch {
    return null;
  }
}

export function getPreferredWatchRegion(): string | null {
  if (preferredWatchRegion === undefined) preferredWatchRegion = loadPreferredWatchRegion();
  return preferredWatchRegion;
}

export function detectWatchRegion(): string {
  const saved = getPreferredWatchRegion();
  if (saved) return saved;
  if (typeof navigator !== "undefined") {
    const tag = navigator.languages?.[0] || navigator.language || "";
    if (tag) return regionFromTag(tag);
  }
  return "US";
}

export function subscribePreferredWatchRegion(cb: () => void): () => void {
  watchRegionListeners.add(cb);
  return () => {
    watchRegionListeners.delete(cb);
  };
}

function commitWatchRegion(next: string | null, touch: boolean) {
  preferredWatchRegion = next;
  if (typeof localStorage !== "undefined") {
    try {
      if (next) localStorage.setItem(WATCH_REGION_KEY, next);
      else localStorage.removeItem(WATCH_REGION_KEY);
    } catch {
      // Private mode / quota exceeded.
    }
  }
  if (touch) touchPrefUpdatedAt("settings");
  watchRegionListeners.forEach((cb) => cb());
}

export function savePreferredWatchRegion(region: string) {
  const clean = region.trim().toUpperCase();
  if (!isValidRegionCode(clean)) return;
  if (getPreferredWatchRegion() === clean) return;
  commitWatchRegion(clean, true);
}

export function applyRemoteWatchRegion(region: string | null): void {
  const clean = typeof region === "string" ? region.trim().toUpperCase() : "";
  const next = isValidRegionCode(clean) ? clean : null;
  if (getPreferredWatchRegion() === next) return;
  commitWatchRegion(next, false);
}

export function resetPreferredWatchRegion(): void {
  commitWatchRegion(null, false);
}

/** Only allow values we can validate; the same normalizer runs on client and server. */
export function normalizeFilters(f: DiscoverFilters): DiscoverFilters {
  const type: MediaType | "" = f.type === "movie" || f.type === "tv" ? f.type : "";
  const sort: DiscoverSort = f.sort === "rating" || f.sort === "newest" ? f.sort : "popularity";
  // Sorted ids keep the cache key and TMDB params stable regardless of pick order.
  const validGenreIds = type ? new Set(GENRES[type].map((g) => g.id)) : null;
  const isGenre = (id: string) => validGenreIds?.has(id) ?? false;
  const excludeGenre = type
    ? [...new Set(f.excludeGenre ?? [])].filter(isGenre).sort()
    : [];
  // If malformed input includes and excludes the same id, exclusion wins.
  const excludedIds = new Set(excludeGenre);
  const genre = type
    ? [...new Set(f.genre ?? [])].filter((id) => isGenre(id) && !excludedIds.has(id)).sort()
    : [];
  const providers = [...new Set((f.providers ?? []).map((id) => id.trim()))]
    .filter((id) => /^\d{1,6}$/.test(id))
    .slice(0, 12)
    .sort((a, b) => Number(a) - Number(b));
  const rawRegion = (f.watchRegion ?? "").trim().toUpperCase();
  const watchRegion = isValidRegionCode(rawRegion) ? rawRegion : "";
  const language = LANGUAGES.some((l) => l.code === f.language) ? f.language : "";
  const rating = Number(f.minRating);
  const minRating = Number.isFinite(rating) && rating > 0 ? Math.min(10, Math.round(rating * 10) / 10) : 0;
  const maxYear = new Date().getFullYear() + 1;
  const year = (raw: string) => (/^\d{4}$/.test(raw) && Number(raw) >= 1990 && Number(raw) <= maxYear ? raw : "");
  const from = year(f.yearFrom);
  const to = year(f.yearTo);
  // A reversed range is almost always a typo; swap instead of returning nothing.
  return {
    type,
    sort,
    genre,
    excludeGenre,
    providers,
    watchRegion,
    language,
    minRating,
    yearFrom: from && to && from > to ? to : from,
    yearTo: from && to && from > to ? from : to,
  };
}

/** One count per independent control, so the filter sheet can badge itself. */
export function activeFilterCount(f: DiscoverFilters) {
  return (
    (f.type ? 1 : 0) +
    (f.sort !== "popularity" ? 1 : 0) +
    (f.genre.length || f.excludeGenre.length ? 1 : 0) +
    (f.providers.length ? 1 : 0) +
    (f.language ? 1 : 0) +
    (f.minRating > 0 ? 1 : 0) +
    (f.yearFrom || f.yearTo ? 1 : 0)
  );
}

export function filtersActive(f: DiscoverFilters) {
  return activeFilterCount(f) > 0;
}

/** Stable cache-key suffix: changing any filter gives Discover its own page slots. */
export function discoverCacheKey(f: DiscoverFilters) {
  const region = f.providers.length ? f.watchRegion : "";
  const sortSuffix = f.sort !== "popularity" ? `:${f.sort}` : "";
  return `discover:${f.type}:${f.genre.join(",")}:${f.excludeGenre.join(",")}:${f.providers.join(",")}:${region}:${f.language}:${f.minRating}:${f.yearFrom}:${f.yearTo}${sortSuffix}`;
}

/** Parameters sent to our own API; the route rebuilds TMDB params from these. */
export function discoverQuery(f: DiscoverFilters): Record<string, string> {
  return {
    category: "discover",
    ...(f.type ? { type: f.type } : {}),
    ...(f.sort !== "popularity" ? { sort: f.sort } : {}),
    ...(f.genre.length ? { genre: f.genre.join(",") } : {}),
    ...(f.excludeGenre.length ? { excludeGenre: f.excludeGenre.join(",") } : {}),
    ...(f.providers.length ? { providers: f.providers.join(",") } : {}),
    ...(f.providers.length && f.watchRegion ? { region: f.watchRegion } : {}),
    ...(f.language ? { language: f.language } : {}),
    ...(f.minRating ? { minRating: String(f.minRating) } : {}),
    ...(f.yearFrom ? { yearFrom: f.yearFrom } : {}),
    ...(f.yearTo ? { yearTo: f.yearTo } : {}),
  };
}

/** TMDB discover parameters, shared by the client query and the server route. */
export function tmdbDiscoverParams(
  f: DiscoverFilters,
  fallbackRegion = "US",
  explicitType?: MediaType,
  today = todayStr(),
): Record<string, string> {
  // An unset type defaults to TV for single-endpoint callers; mixed mode passes explicitType per call.
  const effectiveType = explicitType ?? (f.type === "movie" ? "movie" : "tv");
  const date = effectiveType === "movie" ? "primary_release_date" : "first_air_date";
  const region = f.watchRegion || (isValidRegionCode(fallbackRegion) ? fallbackRegion : "US");
  const sortBy =
    f.sort === "rating"
      ? "vote_average.desc"
      : f.sort === "newest"
        ? `${date}.desc`
        : "popularity.desc";
  const dateLte = f.yearTo ? `${f.yearTo}-12-31` : f.sort === "newest" ? today : "";
  return {
    sort_by: sortBy,
    include_adult: "false",
    ...(f.sort === "rating" ? { "vote_count.gte": "50" } : f.sort === "newest" ? { "vote_count.gte": "1" } : {}),
    // TMDB treats commas as AND: included genres must all match, excluded genres must all be absent.
    ...(f.genre.length ? { with_genres: f.genre.join(",") } : {}),
    ...(f.excludeGenre.length ? { without_genres: f.excludeGenre.join(",") } : {}),
    ...(f.providers.length ? { with_watch_providers: f.providers.join("|"), watch_region: region } : {}),
    ...(f.language ? { with_original_language: f.language } : {}),
    ...(f.minRating ? { "vote_average.gte": String(f.minRating) } : {}),
    ...(f.yearFrom ? { [`${date}.gte`]: `${f.yearFrom}-01-01` } : {}),
    ...(dateLte ? { [`${date}.lte`]: dateLte } : {}),
  };
}
