import type { DiscoverSort } from "./discover";
import { toSearchResult } from "./tmdb-server";
import { itemId, type MediaType, type SearchResult } from "./types";

export const MIXED_PAGE_SIZE = 20;

const MIN_POP_SCALE = 0.25;
const MAX_POP_SCALE = 4.0;
const MIN_CALIBRATION_ITEMS = 3;
const MIN_CALIBRATION_MEDIAN_VOTES = 50;

export interface MixedStreamPage {
  results?: unknown[];
  total_pages?: number;
}

export interface MixedCursor {
  tvPage: number;
  tvIdx: number;
  moviePage: number;
  movieIdx: number;
  scale: number | null;
}

interface RankedCandidate {
  item: SearchResult;
  pop: number;
  votes: number;
  rating: number;
  date: string;
  nextPage: number;
  nextIdx: number;
}

export function parseMixedCursor(
  raw: string | null | undefined,
  fallbackPage: number,
  maxPage: number,
): MixedCursor {
  const match = raw?.trim().match(/^(\d{1,3}):(\d{1,2}),(\d{1,3}):(\d{1,2})(?:,(\d+(?:\.\d+)?))?$/);
  if (!match) {
    return { tvPage: fallbackPage, tvIdx: 0, moviePage: fallbackPage, movieIdx: 0, scale: null };
  }
  const clampPage = (v: string) => Math.min(Math.max(Number(v) || 0, 0), maxPage);
  const clampIdx = (v: string) => Math.min(Math.max(Number(v) || 0, 0), MIXED_PAGE_SIZE - 1);
  const parsedScale = match[5] ? Number(match[5]) : NaN;
  const scale =
    Number.isFinite(parsedScale) && parsedScale > 0
      ? Math.min(MAX_POP_SCALE, Math.max(MIN_POP_SCALE, parsedScale))
      : null;
  return {
    tvPage: clampPage(match[1]),
    tvIdx: clampIdx(match[2]),
    moviePage: clampPage(match[3]),
    movieIdx: clampIdx(match[4]),
    scale,
  };
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/**
 * TMDB's raw `popularity` runs ~2-3x higher for TV shows than for Movies of
 * comparable prominence. Calibrate Movie popularity to TV's page-1 baseline so
 * neither medium dominates by scale alone, while skipping calibration when one
 * side only has low-vote obscure entries (e.g. anime OVAs on a TV-first service).
 */
export function computePopularityScale(tvRaw: unknown[], movieRaw: unknown[]): number {
  const extract = (raw: unknown[]) =>
    raw
      .map((entry) => {
        const rec = entry as Record<string, unknown>;
        return {
          pop: Number(rec?.popularity) || 0,
          votes: Number(rec?.vote_count) || 0,
        };
      })
      .filter((x) => x.pop > 0);

  const tv = extract(tvRaw);
  const movie = extract(movieRaw);
  if (tv.length < MIN_CALIBRATION_ITEMS || movie.length < MIN_CALIBRATION_ITEMS) return 1;

  const tvMedVotes = median(tv.map((x) => x.votes));
  const movieMedVotes = median(movie.map((x) => x.votes));
  if (tvMedVotes < MIN_CALIBRATION_MEDIAN_VOTES || movieMedVotes < MIN_CALIBRATION_MEDIAN_VOTES) {
    return 1;
  }

  const tvMedPop = median(tv.map((x) => x.pop));
  const movieMedPop = median(movie.map((x) => x.pop));
  if (tvMedPop <= 0 || movieMedPop <= 0) return 1;

  const clamped = Math.min(MAX_POP_SCALE, Math.max(MIN_POP_SCALE, tvMedPop / movieMedPop));
  return Math.round(clamped * 100) / 100;
}

function popularityScore(c: Pick<RankedCandidate, "item" | "pop" | "votes">, scale: number): number {
  const calibratedPop = c.item.type === "movie" ? c.pop * scale : c.pop;
  return Math.log10(calibratedPop + 1) * 1.3 + Math.log10(c.votes + 10) * 0.4;
}

function compareCandidates(
  a: RankedCandidate,
  b: RankedCandidate,
  sort: DiscoverSort,
  scale: number,
): number {
  if (sort === "rating") {
    return (
      b.rating - a.rating ||
      b.votes - a.votes ||
      popularityScore(b, scale) - popularityScore(a, scale) ||
      a.item.tmdbId - b.item.tmdbId
    );
  }
  if (sort === "newest") {
    if (a.date !== b.date) return b.date > a.date ? 1 : -1;
    return (
      popularityScore(b, scale) - popularityScore(a, scale) ||
      b.votes - a.votes ||
      a.item.tmdbId - b.item.tmdbId
    );
  }
  const diff = popularityScore(b, scale) - popularityScore(a, scale);
  if (Math.abs(diff) > 1e-9) return diff;
  return b.votes - a.votes || b.rating - a.rating || a.item.tmdbId - b.item.tmdbId;
}

function parsePageItems(raw: unknown[], type: MediaType, sort: DiscoverSort, scale: number): RankedCandidate[] {
  const parsed: RankedCandidate[] = [];
  for (const entry of raw) {
    const rec = entry as Record<string, unknown>;
    const item = toSearchResult(rec as Parameters<typeof toSearchResult>[0], type);
    if (!item) continue;
    parsed.push({
      item,
      pop: Number(rec?.popularity) || 0,
      votes: Number(rec?.vote_count) || 0,
      rating: Number(rec?.vote_average) || 0,
      date: String(rec?.release_date ?? rec?.first_air_date ?? ""),
      nextPage: 0,
      nextIdx: 0,
    });
  }
  // Sort deterministically within the TMDB page so low-vote items never block
  // higher-scoring items behind them, while keeping cursor offsets repeatable.
  parsed.sort((a, b) => compareCandidates(a, b, sort, scale));
  return parsed;
}

function attachCursorPositions(
  items: RankedCandidate[],
  pageNum: number,
  fromIdx: number,
  hasMoreAfterPage: boolean,
): RankedCandidate[] {
  const out: RankedCandidate[] = [];
  for (let i = fromIdx; i < items.length; i++) {
    const nextPos =
      i + 1 < items.length
        ? { nextPage: pageNum, nextIdx: i + 1 }
        : hasMoreAfterPage
          ? { nextPage: pageNum + 1, nextIdx: 0 }
          : { nextPage: 0, nextIdx: 0 };
    out.push({ ...items[i], ...nextPos });
  }
  return out;
}

interface InitialStream {
  raw1: unknown[];
  totalPages: number;
  startPage: number;
  startIdx: number;
}

async function fetchInitialStream(
  type: MediaType,
  startPage: number,
  startIdx: number,
  maxPage: number,
  fetchPage: (type: MediaType, page: number) => Promise<MixedStreamPage>,
): Promise<InitialStream> {
  if (startPage <= 0 || startPage > maxPage) {
    return { raw1: [], totalPages: 0, startPage, startIdx };
  }
  const p1 = await fetchPage(type, startPage);
  const totalPages = Math.min(Math.max(Number(p1.total_pages) || 0, 0), maxPage);
  const raw1 = Array.isArray(p1.results) ? p1.results : [];
  if ((totalPages > 0 && startPage > totalPages) || raw1.length === 0) {
    return { raw1: [], totalPages, startPage, startIdx };
  }
  return { raw1, totalPages, startPage, startIdx };
}

async function finalizeStream(
  type: MediaType,
  initial: InitialStream,
  sort: DiscoverSort,
  scale: number,
  fetchPage: (type: MediaType, page: number) => Promise<MixedStreamPage>,
): Promise<{ candidates: RankedCandidate[]; totalPages: number }> {
  const { raw1, totalPages, startPage, startIdx } = initial;
  if (raw1.length === 0) return { candidates: [], totalPages };

  const sorted1 = parsePageItems(raw1, type, sort, scale);
  const remainingOnP1 = Math.max(0, sorted1.length - startIdx);
  const needSecond = remainingOnP1 < MIXED_PAGE_SIZE && startPage < totalPages;
  const p2 = needSecond ? await fetchPage(type, startPage + 1) : null;
  const raw2 = p2 && Array.isArray(p2.results) ? p2.results : [];
  const sorted2 = raw2.length > 0 ? parsePageItems(raw2, type, sort, scale) : [];

  const candidates = [
    ...attachCursorPositions(sorted1, startPage, startIdx, startPage < totalPages && (sorted2.length > 0 || !needSecond)),
    ...(sorted2.length > 0 ? attachCursorPositions(sorted2, startPage + 1, 0, startPage + 1 < totalPages) : []),
  ];
  return { candidates, totalPages };
}

/**
 * True cursor-based 2-way merge across TMDB's separate TV and Movie discover
 * endpoints. In popularity mode it calibrates TV/Movie baseline scale and blends
 * engagement so neither medium dominates by raw TMDB score inflation nor falls
 * into rigid TV > Movie > TV > Movie alternation.
 */
export async function fetchMixedDiscoverPage({
  page,
  rawCursor,
  sort,
  maxPage,
  fetchPage,
}: {
  page: number;
  rawCursor?: string | null;
  sort: DiscoverSort;
  maxPage: number;
  fetchPage: (type: MediaType, page: number) => Promise<MixedStreamPage>;
}): Promise<{
  results: SearchResult[];
  page: number;
  totalPages: number;
  nextCursor: string | null;
}> {
  const cursor = parseMixedCursor(rawCursor, page, maxPage);
  const [tvInitial, movieInitial] = await Promise.all([
    fetchInitialStream("tv", cursor.tvPage, cursor.tvIdx, maxPage, fetchPage),
    fetchInitialStream("movie", cursor.moviePage, cursor.movieIdx, maxPage, fetchPage),
  ]);

  const scale =
    sort !== "popularity"
      ? 1
      : cursor.scale ?? computePopularityScale(tvInitial.raw1, movieInitial.raw1);

  const [tv, movie] = await Promise.all([
    finalizeStream("tv", tvInitial, sort, scale, fetchPage),
    finalizeStream("movie", movieInitial, sort, scale, fetchPage),
  ]);

  const results: SearchResult[] = [];
  const seen = new Set<string>();
  let ti = 0;
  let mi = 0;

  while (results.length < MIXED_PAGE_SIZE && (ti < tv.candidates.length || mi < movie.candidates.length)) {
    let pickTv: boolean;
    if (ti < tv.candidates.length && mi < movie.candidates.length) {
      pickTv = compareCandidates(tv.candidates[ti], movie.candidates[mi], sort, scale) <= 0;
    } else {
      pickTv = ti < tv.candidates.length;
    }
    const chosen = pickTv ? tv.candidates[ti++] : movie.candidates[mi++];
    const id = itemId(chosen.item.type, chosen.item.tmdbId);
    if (!seen.has(id)) {
      seen.add(id);
      results.push(chosen.item);
    }
  }

  const nextPos = (
    candidates: RankedCandidate[],
    consumed: number,
    startPage: number,
    startIdx: number,
  ) => {
    if (candidates.length === 0) return { page: 0, idx: 0 };
    if (consumed === 0) return { page: startPage, idx: startIdx };
    const last = candidates[consumed - 1];
    return { page: last.nextPage, idx: last.nextIdx };
  };

  const nextTv = nextPos(tv.candidates, ti, cursor.tvPage, cursor.tvIdx);
  const nextMovie = nextPos(movie.candidates, mi, cursor.moviePage, cursor.movieIdx);
  const hasMore = nextTv.page > 0 || nextMovie.page > 0;
  const scaleSuffix = sort === "popularity" && scale !== 1 ? `,${scale}` : "";
  const nextCursor = hasMore
    ? `${nextTv.page}:${nextTv.idx},${nextMovie.page}:${nextMovie.idx}${scaleSuffix}`
    : null;
  const estimatedTotal = tv.totalPages + movie.totalPages;
  const totalPages = hasMore ? Math.min(Math.max(estimatedTotal, page + 1), maxPage) : page;

  return { results, page, totalPages, nextCursor };
}
