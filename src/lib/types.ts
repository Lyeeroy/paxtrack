export type Status = "watching" | "planned" | "completed" | "dropped";
export type MediaType = "tv" | "movie";
export type TypeFilter = "all" | "anime" | "tv" | "movie";
export type Category = "discover" | "trending" | "popular" | "top-rated" | "in-cinema";

/** Stable library id for a TMDB title. */
export function itemId(type: MediaType, tmdbId: number): string {
  return `${type}-${tmdbId}`;
}

/** Index a library snapshot by id for O(1) lookups. */
export function byId(items: Item[]): Map<string, Item> {
  return new Map(items.map((i) => [i.id, i]));
}

export interface Folder {
  id: string;
  name: string;
}

export interface Item {
  id: string; // `${type}-${tmdbId}`
  tmdbId: number;
  type: MediaType;
  title: string;
  poster: string | null;
  backdrop?: string | null;
  anime: boolean;
  status: Status;
  /** Optional custom library folder id; omitted means the default Library. */
  folderId?: string;
  /** "1x5" -> watched timestamp (ms). Movies use the key "m". */
  watched: Record<string, number>;
  releaseDate?: string | null;
  lastAirDate?: string | null;
  tvStatus?: string;
  addedAt: number;
  updatedAt: number;
  refreshedAt?: number;
  deleted?: boolean;
  /** Opened from search only; not persisted until the user makes a real change. */
  preview?: boolean;
}

export interface EpData {
  id: string;
  seasons: { n: number; eps: { e: number; name: string; air: string | null }[] }[];
}

export interface SearchResult {
  tmdbId: number;
  type: MediaType;
  title: string;
  year: string;
  poster: string | null;
  backdrop?: string | null;
  anime: boolean;
  /** First couple of TMDB genre labels, for the editorial search row. */
  genres?: string[];
}

export interface CastMember {
  name: string;
  character: string | null;
  profile: string | null;
}

/** Provider names for one region, shown in the info drawer's Info & streaming page. */
export interface WatchInfo {
  country: string;
  link: string | null;
  flatrate: string[];
  free: string[];
  rent: string[];
  buy: string[];
}

export interface GalleryImage {
  path: string;
  kind: "backdrop" | "poster";
  aspectRatio: number;
  width: number;
  height: number;
}

export interface TitlePayload {
  type: MediaType;
  tmdbId: number;
  title: string;
  poster: string | null;
  backdrop?: string | null;
  anime: boolean;
  status?: string;
  releaseDate?: string | null;
  lastAirDate?: string | null;
  /** Descriptive metadata for the info sheet; cached in memory, not persisted. */
  overview?: string | null;
  genres?: string[];
  voteAverage?: number | null;
  runtime?: number | null;
  imdbId?: string | null;
  cast?: CastMember[];
  watch?: WatchInfo | null;
  gallery?: GalleryImage[];
  similar?: SearchResult[];
  seasons: EpData["seasons"];
}

/** Shape written by Settings → Export backup. Old backups only had `items`. */
export interface Backup {
  version: 1;
  exportedAt: string;
  items: Item[];
  eps: EpData[];
  folders?: Folder[];
}
