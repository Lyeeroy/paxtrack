import { useExternalStore } from "./external-store";
import { getPrefUpdatedAt, seedPrefUpdatedAtIfMissing, setPrefUpdatedAt, touchPrefUpdatedAt } from "./prefs-sync";
import { readStoredArray } from "./storage";
import type { MediaType } from "./types";

const CUSTOM_LINKS_KEY = "tracker:customLinks";
const EMPTY_TEMPLATES: string[] = [];
const MAX_CUSTOM_LINKS = 100;
const MAX_TEMPLATE_LEN = 500;

/** A bare TMDB URL is valid on its own and shows that `{…}` tokens are supported. */
export const DEFAULT_TEMPLATE = "{tmdburl}";

/** Tokens offered in the Links page and substituted by expandTemplate(). */
export const TEMPLATE_TOKENS = ["{tmdburl}", "{tmdbid}", "{media}", "{season}", "{episode}", "{name}", "{imdbid}"] as const;

export interface LinkContext {
  type: MediaType;
  tmdbId: number;
  title: string;
  season: number;
  episode: number;
  imdbId?: string | null;
}

const VALIDATION_CONTEXT: LinkContext = {
  type: "tv",
  tmdbId: 1,
  title: "test",
  season: 1,
  episode: 1,
  imdbId: "tt0000001",
};

let customLinks: string[] | null = null;
const listeners = new Set<() => void>();

export function normalizeCustomLinks(raw: unknown): string[] {
  if (!Array.isArray(raw)) return EMPTY_TEMPLATES;
  const seen = new Set<string>();
  const out: string[] = [];
  for (const entry of raw) {
    if (out.length >= MAX_CUSTOM_LINKS) break;
    if (typeof entry !== "string") continue;
    if (!entry.trim() || entry.length > MAX_TEMPLATE_LEN) continue;
    if (seen.has(entry)) continue;
    if (!expandTemplate(entry, VALIDATION_CONTEXT)) continue;
    seen.add(entry);
    out.push(entry);
  }
  return out.length ? out : EMPTY_TEMPLATES;
}

function load(): string[] {
  const seen = new Set<string>();
  const found = readStoredArray<string>(
    CUSTOM_LINKS_KEY,
    (link) => {
      if (typeof link !== "string" || !link.trim() || link.length > MAX_TEMPLATE_LEN) return null;
      if (seen.has(link) || !expandTemplate(link, VALIDATION_CONTEXT)) return null;
      seen.add(link);
      return link;
    },
    EMPTY_TEMPLATES,
  ).slice(0, MAX_CUSTOM_LINKS);
  if (found.length && getPrefUpdatedAt("custom_links") === 0) {
    seedPrefUpdatedAtIfMissing("custom_links");
  }
  return found;
}

/** Saved custom links are templates, not frozen URLs: expandTemplate() runs
 * on use so {season}/{episode} follow the library's current progress. */
export function getCustomLinks(): string[] {
  if (customLinks === null) customLinks = load();
  return customLinks;
}

export function useCustomLinks(): string[] {
  return useExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => {
        listeners.delete(cb);
      };
    },
    getCustomLinks,
    () => EMPTY_TEMPLATES,
  );
}

function listsEqual(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

function commit(next: string[], options: { touch?: boolean; remoteUpdatedAt?: number } = {}) {
  const { touch = true, remoteUpdatedAt } = options;
  customLinks = next;
  if (typeof window !== "undefined") {
    try {
      if (next.length) localStorage.setItem(CUSTOM_LINKS_KEY, JSON.stringify(next));
      else localStorage.removeItem(CUSTOM_LINKS_KEY);
    } catch {
      // Private mode / storage disabled: the links still work for this session.
    }
  }
  if (remoteUpdatedAt !== undefined) {
    setPrefUpdatedAt("custom_links", remoteUpdatedAt);
  } else if (touch) {
    touchPrefUpdatedAt("custom_links");
  }
  listeners.forEach((l) => l());
}

export function saveCustomLinks(templates: string[]) {
  const next = normalizeCustomLinks(templates);
  if (listsEqual(getCustomLinks(), next)) return;
  commit(next, { touch: true });
}

/** Apply custom link templates pulled from the cloud (last-write-wins). Returns true if applied. */
export function applyRemoteCustomLinks(raw: unknown, updatedAt: number): boolean {
  if (!Array.isArray(raw) || !Number.isFinite(updatedAt) || updatedAt <= 0) return false;
  getCustomLinks(); // Seed any legacy local links before comparing timestamps.
  if (updatedAt <= getPrefUpdatedAt("custom_links")) return false;
  commit(normalizeCustomLinks(raw), { touch: false, remoteUpdatedAt: updatedAt });
  return true;
}

export function resetCustomLinks(): void {
  commit(EMPTY_TEMPLATES, { touch: false });
}

export function tmdbUrl(ctx: LinkContext) {
  return `https://www.themoviedb.org/${ctx.type}/${ctx.tmdbId}`;
}

export function imdbUrl(imdbId: string | null | undefined) {
  return imdbId ? `https://www.imdb.com/title/${encodeURIComponent(imdbId)}/` : null;
}

/** Trakt resolves IMDb ids through /search/imdb; fall back to a title search. */
export function traktUrl(ctx: LinkContext) {
  return ctx.imdbId
    ? `https://trakt.tv/search/imdb/${encodeURIComponent(ctx.imdbId)}`
    : `https://trakt.tv/search?query=${encodeURIComponent(ctx.title)}`;
}

/** Expand a user template and reject anything that is not an http(s) URL. */
export function expandTemplate(template: string, ctx: LinkContext): string | null {
  const values: Record<string, string> = {
    tmdburl: tmdbUrl(ctx),
    tmdbid: String(ctx.tmdbId),
    media: ctx.type,
    season: String(ctx.season),
    episode: String(ctx.episode),
    name: encodeURIComponent(ctx.title),
    imdbid: ctx.imdbId ?? "",
  };
  const raw = template.replace(/\{([a-z0-9]+)\}/gi, (match, key: string) => {
    const value = values[key.toLowerCase()];
    return value === undefined ? match : value;
  });
  try {
    const url = new URL(raw);
    return url.protocol === "http:" || url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}
