import { useExternalStore } from "./external-store";
import { getPrefUpdatedAt, seedPrefUpdatedAtIfMissing, setPrefUpdatedAt, touchPrefUpdatedAt } from "./prefs-sync";
import { readStoredArray } from "./storage";
import type { MediaType } from "./types";

const CUSTOM_LINKS_KEY = "tracker:customLinks";
const EMPTY_LINKS: CustomLink[] = [];
const MAX_CUSTOM_LINKS = 100;
const MAX_TEMPLATE_LEN = 500;
export const MAX_LINK_NAME_LEN = 60;

/** A bare TMDB URL is valid on its own and shows that `{…}` tokens are supported. */
export const DEFAULT_TEMPLATE = "{tmdburl}";

/** Tokens offered in the Links page and substituted by expandTemplate(). */
export const TEMPLATE_TOKENS = [
  "{tmdburl}",
  "{tmdbid}",
  "{media}",
  "{media(tv:movie)}",
  "{season}",
  "{episode}",
  "{name}",
  "{imdbid}",
] as const;

export interface CustomLink {
  id: string;
  template: string;
  name?: string;
}

export interface LinkContext {
  type: MediaType;
  tmdbId: number;
  title: string;
  season: number;
  episode: number;
  imdbId?: string | null;
}

const TV_VALIDATION_CONTEXT: LinkContext = {
  type: "tv",
  tmdbId: 1,
  title: "test",
  season: 1,
  episode: 1,
  imdbId: "tt0000001",
};

const MOVIE_VALIDATION_CONTEXT: LinkContext = {
  ...TV_VALIDATION_CONTEXT,
  type: "movie",
};

let customLinks: CustomLink[] | null = null;
const listeners = new Set<() => void>();

export function normalizeLinkName(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const trimmed = raw.trim().replace(/\s+/g, " ").slice(0, MAX_LINK_NAME_LEN);
  return trimmed || undefined;
}

function legacyLinkId(template: string): string {
  let h = 2166136261;
  for (let i = 0; i < template.length; i++) {
    h ^= template.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `lnk_${(h >>> 0).toString(36)}`;
}

function makeLinkId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `lnk_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `lnk_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export function isValidLinkTemplate(template: string): boolean {
  const trimmed = template.trim();
  if (!trimmed || trimmed.length > MAX_TEMPLATE_LEN) return false;
  return Boolean(
    expandTemplate(trimmed, TV_VALIDATION_CONTEXT) || expandTemplate(trimmed, MOVIE_VALIDATION_CONTEXT),
  );
}

function validateLinkEntry(entry: unknown): CustomLink | null {
  if (typeof entry === "string") {
    const template = entry.trim();
    if (!isValidLinkTemplate(template)) return null;
    return { id: legacyLinkId(template), template };
  }
  if (!entry || typeof entry !== "object" || Array.isArray(entry)) return null;
  const candidate = entry as Partial<CustomLink>;
  if (typeof candidate.template !== "string") return null;
  const template = candidate.template.trim();
  if (!isValidLinkTemplate(template)) return null;
  const id =
    typeof candidate.id === "string" && candidate.id.trim() && candidate.id.length <= 64
      ? candidate.id.trim()
      : legacyLinkId(template);
  const name = normalizeLinkName(candidate.name);
  return name ? { id, template, name } : { id, template };
}

export function normalizeCustomLinks(raw: unknown): CustomLink[] {
  if (!Array.isArray(raw)) return EMPTY_LINKS;
  const seenIds = new Set<string>();
  const seenTemplates = new Set<string>();
  const out: CustomLink[] = [];
  for (const entry of raw) {
    if (out.length >= MAX_CUSTOM_LINKS) break;
    const valid = validateLinkEntry(entry);
    if (!valid) continue;
    if (seenIds.has(valid.id) || seenTemplates.has(valid.template)) continue;
    seenIds.add(valid.id);
    seenTemplates.add(valid.template);
    out.push(valid);
  }
  return out.length ? out : EMPTY_LINKS;
}

function load(): CustomLink[] {
  const seenIds = new Set<string>();
  const seenTemplates = new Set<string>();
  const found = readStoredArray<CustomLink>(
    CUSTOM_LINKS_KEY,
    (entry) => {
      const valid = validateLinkEntry(entry);
      if (!valid) return null;
      if (seenIds.has(valid.id) || seenTemplates.has(valid.template)) return null;
      seenIds.add(valid.id);
      seenTemplates.add(valid.template);
      return valid;
    },
    EMPTY_LINKS,
  ).slice(0, MAX_CUSTOM_LINKS);
  if (found.length && getPrefUpdatedAt("custom_links") === 0) {
    seedPrefUpdatedAtIfMissing("custom_links");
  }
  return found;
}

/** Saved custom links store templates, not frozen URLs: expandTemplate() runs
 * on use so {season}/{episode} follow the library's current progress. */
export function getCustomLinks(): CustomLink[] {
  if (customLinks === null) customLinks = load();
  return customLinks;
}

export function useCustomLinks(): CustomLink[] {
  return useExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => {
        listeners.delete(cb);
      };
    },
    getCustomLinks,
    () => EMPTY_LINKS,
  );
}

function listsEqual(a: readonly CustomLink[], b: readonly CustomLink[]): boolean {
  return (
    a.length === b.length &&
    a.every((v, i) => v.id === b[i].id && v.template === b[i].template && v.name === b[i].name)
  );
}

function commit(next: CustomLink[], options: { touch?: boolean; remoteUpdatedAt?: number } = {}) {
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

export function saveCustomLinks(entries: readonly (CustomLink | string)[]) {
  const next = normalizeCustomLinks(entries);
  if (listsEqual(getCustomLinks(), next)) return;
  commit(next, { touch: true });
}

export type CustomLinkMutationResult =
  | { ok: true; link: CustomLink }
  | { ok: false; reason: "invalid" | "duplicate" | "not_found" | "limit" };

export function addCustomLink(rawTemplate: string, rawName?: string): CustomLinkMutationResult {
  const template = rawTemplate.trim();
  if (!isValidLinkTemplate(template)) return { ok: false, reason: "invalid" };
  const current = getCustomLinks();
  if (current.length >= MAX_CUSTOM_LINKS) return { ok: false, reason: "limit" };
  if (current.some((l) => l.template === template)) return { ok: false, reason: "duplicate" };
  const name = normalizeLinkName(rawName);
  const link: CustomLink = name ? { id: makeLinkId(), template, name } : { id: makeLinkId(), template };
  commit([...current, link], { touch: true });
  return { ok: true, link };
}

export function updateCustomLink(id: string, rawTemplate: string, rawName?: string): CustomLinkMutationResult {
  const template = rawTemplate.trim();
  if (!isValidLinkTemplate(template)) return { ok: false, reason: "invalid" };
  const current = getCustomLinks();
  const existing = current.find((l) => l.id === id);
  if (!existing) return { ok: false, reason: "not_found" };
  if (current.some((l) => l.id !== id && l.template === template)) {
    return { ok: false, reason: "duplicate" };
  }
  const name = normalizeLinkName(rawName);
  const updated: CustomLink = name ? { id, template, name } : { id, template };
  if (existing.template === updated.template && existing.name === updated.name) {
    return { ok: true, link: existing };
  }
  commit(
    current.map((l) => (l.id === id ? updated : l)),
    { touch: true },
  );
  return { ok: true, link: updated };
}

export function removeCustomLink(id: string): { link: CustomLink; index: number } | null {
  const current = getCustomLinks();
  const index = current.findIndex((l) => l.id === id);
  if (index < 0) return null;
  const link = current[index];
  commit(
    current.filter((l) => l.id !== id),
    { touch: true },
  );
  return { link, index };
}

export function restoreCustomLink(link: CustomLink, index: number): void {
  const current = getCustomLinks();
  if (current.length >= MAX_CUSTOM_LINKS) return;
  if (current.some((l) => l.id === link.id || l.template === link.template)) return;
  const next = [...current];
  next.splice(Math.min(Math.max(0, index), next.length), 0, link);
  commit(next, { touch: true });
}

export function moveCustomLink(id: string, dir: -1 | 1): void {
  const current = getCustomLinks();
  const index = current.findIndex((l) => l.id === id);
  if (index < 0) return;
  const target = index + dir;
  if (target < 0 || target >= current.length) return;
  const next = [...current];
  const [moved] = next.splice(index, 1);
  next.splice(target, 0, moved);
  commit(next, { touch: true });
}

export type CustomLinkExportFormat = "json" | "base64";

const MAX_IMPORT_CHARS = 512 * 1024;

function encodeUtf8Base64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = "";
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin);
}

function decodeUtf8Base64(b64: string): string {
  const cleaned = b64.trim().replace(/\s+/g, "").replace(/-/g, "+").replace(/_/g, "/");
  if (!cleaned || cleaned.length % 4 === 1) {
    throw new Error("Invalid Base64 string.");
  }
  const padded = cleaned + "=".repeat((4 - (cleaned.length % 4)) % 4);
  const bin = atob(padded);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
}

export function exportCustomLinks(format: CustomLinkExportFormat, links: readonly CustomLink[] = getCustomLinks()): string {
  const payload = links.map(({ name, template }) => (name ? { name, template } : { template }));
  if (format === "json") {
    return JSON.stringify(payload, null, 2);
  }
  return encodeUtf8Base64(JSON.stringify(payload));
}

export function parseCustomLinksImport(rawText: string): CustomLink[] {
  const trimmed = rawText.trim();
  if (!trimmed) {
    throw new Error("Paste Base64 or JSON links, or choose a file.");
  }
  if (trimmed.length > MAX_IMPORT_CHARS) {
    throw new Error("That import is too large.");
  }

  let parsed: unknown;
  const looksLikeJson = trimmed.startsWith("[") || trimmed.startsWith("{");
  if (looksLikeJson) {
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      throw new Error("Invalid JSON format.");
    }
  } else {
    try {
      const decoded = decodeUtf8Base64(trimmed);
      parsed = JSON.parse(decoded);
    } catch {
      try {
        parsed = JSON.parse(trimmed);
      } catch {
        throw new Error("Invalid Base64 or JSON links.");
      }
    }
  }

  let rawList: unknown;
  if (Array.isArray(parsed)) {
    rawList = parsed;
  } else if (parsed && typeof parsed === "object") {
    const obj = parsed as { links?: unknown; customLinks?: unknown };
    if (Array.isArray(obj.links)) rawList = obj.links;
    else if (Array.isArray(obj.customLinks)) rawList = obj.customLinks;
    else throw new Error("Expected a JSON array of custom links.");
  } else {
    throw new Error("Expected a JSON array of custom links.");
  }

  if (!Array.isArray(rawList) || rawList.length === 0) {
    throw new Error("No links found in that import.");
  }

  const normalized = normalizeCustomLinks(rawList);
  if (normalized.length === 0) {
    throw new Error("No valid http(s) URL templates found.");
  }
  return normalized;
}

export function importCustomLinks(incoming: readonly CustomLink[]): { added: number; skipped: number } {
  if (!incoming.length) return { added: 0, skipped: 0 };
  const current = getCustomLinks();
  const ids = new Set(current.map((l) => l.id));
  const templates = new Set(current.map((l) => l.template));
  const additions: CustomLink[] = [];
  let skipped = 0;

  for (const entry of incoming) {
    if (current.length + additions.length >= MAX_CUSTOM_LINKS) {
      skipped++;
      continue;
    }
    const template = entry.template.trim();
    if (!isValidLinkTemplate(template) || templates.has(template)) {
      skipped++;
      continue;
    }
    let id = entry.id;
    while (!id || ids.has(id)) {
      id = makeLinkId();
    }
    const name = normalizeLinkName(entry.name);
    ids.add(id);
    templates.add(template);
    additions.push(name ? { id, template, name } : { id, template });
  }

  if (additions.length) {
    commit([...current, ...additions], { touch: true });
  }
  return { added: additions.length, skipped };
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
  commit(EMPTY_LINKS, { touch: false });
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

/** Expand `{media(tvVal:movieVal)}` blocks before token substitution so nested tokens work too. */
function expandMediaPrefixes(template: string, type: MediaType): string {
  let out = "";
  let i = 0;
  while (i < template.length) {
    if (template.slice(i, i + 7).toLowerCase() === "{media(") {
      let j = i + 7;
      let braceDepth = 1;
      let parenDepth = 1;
      let colonIndex = -1;
      let matched = false;
      while (j < template.length) {
        const ch = template[j];
        if (ch === "{") {
          braceDepth++;
        } else if (ch === "}") {
          braceDepth--;
          if (braceDepth <= 0) break;
        } else if (ch === "(") {
          parenDepth++;
        } else if (ch === ")") {
          parenDepth--;
          if (parenDepth === 0) {
            if (braceDepth === 1 && template[j + 1] === "}" && colonIndex !== -1) {
              const tvVal = template.slice(i + 7, colonIndex);
              const movieVal = template.slice(colonIndex + 1, j);
              out += type === "tv" ? tvVal : movieVal;
              i = j + 2;
              matched = true;
            }
            break;
          }
        } else if (ch === ":" && parenDepth === 1 && braceDepth === 1 && colonIndex === -1) {
          colonIndex = j;
        }
        j++;
      }
      if (matched) continue;
    }
    out += template[i];
    i++;
  }
  return out;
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
  const withMedia = expandMediaPrefixes(template, ctx.type);
  const raw = withMedia.replace(/\{([a-z0-9]+)\}/gi, (match, key: string) => {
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
