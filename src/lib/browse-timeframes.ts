import { addDays, todayStr } from "./episodes";
import type { Category, MediaType } from "./types";

export type BrowseNonDiscoverCategory = Exclude<Category, "discover">;
export type TimeFrame = "day" | "week" | "month" | "year" | "all" | "now" | "upcoming";

export interface TimeFrameOption {
  key: TimeFrame;
  label: string;
}

/**
 * Time-frame options backed by real TMDB v3 endpoints or release-date windows.
 * Discover uses its own dedicated filter drawer and has no bar here.
 */
export const TIMEFRAMES_BY_CATEGORY: Record<BrowseNonDiscoverCategory, TimeFrameOption[]> = {
  trending: [
    { key: "week", label: "This week" },
    { key: "day", label: "Today" },
  ],
  popular: [
    { key: "now", label: "Right now" },
    { key: "week", label: "This week" },
    { key: "month", label: "This month" },
    { key: "year", label: "This year" },
    { key: "all", label: "All time" },
  ],
  "top-rated": [
    { key: "all", label: "All time" },
    { key: "year", label: "This year" },
    { key: "month", label: "This month" },
  ],
  "in-cinema": [
    { key: "now", label: "Now playing" },
    { key: "upcoming", label: "Coming soon" },
  ],
};

const ON_TV_TIMEFRAMES: TimeFrameOption[] = [
  { key: "now", label: "Airing today" },
  { key: "upcoming", label: "On the air" },
];

export type DefaultTimeFrames = Record<BrowseNonDiscoverCategory, TimeFrame>;

export const DEFAULT_TIMEFRAMES: DefaultTimeFrames = {
  trending: "week",
  popular: "now",
  "top-rated": "all",
  "in-cinema": "now",
};

export function normalizeBrowseMediaType(raw: string | null | undefined): MediaType {
  return raw === "movie" ? "movie" : "tv";
}

export function timeFramesFor(category: Category, mediaType: MediaType = "movie"): TimeFrameOption[] {
  if (category === "discover") return [];
  if (category === "in-cinema" && mediaType === "tv") return ON_TV_TIMEFRAMES;
  return TIMEFRAMES_BY_CATEGORY[category];
}

export function normalizeTimeFrame(category: BrowseNonDiscoverCategory, raw: string | null | undefined): TimeFrame {
  const options = TIMEFRAMES_BY_CATEGORY[category];
  const match = options.find((o) => o.key === raw);
  return match ? match.key : DEFAULT_TIMEFRAMES[category];
}

export interface ResolvedBrowseEndpoint {
  path: string;
  params: Record<string, string>;
  type?: MediaType;
}

/** Map a non-discover category + validated time frame + medium to the corresponding TMDB v3 endpoint. */
export function resolveBrowseEndpoint(
  category: BrowseNonDiscoverCategory,
  rawTimeFrame: string | null | undefined,
  mediaType: MediaType = "tv",
  today = todayStr(),
): ResolvedBrowseEndpoint {
  const tf = normalizeTimeFrame(category, rawTimeFrame);
  const dateField = mediaType === "movie" ? "primary_release_date" : "first_air_date";

  if (category === "trending") {
    return {
      path: tf === "day" ? `/trending/${mediaType}/day` : `/trending/${mediaType}/week`,
      params: {},
      type: mediaType,
    };
  }

  if (category === "popular") {
    if (tf === "now") return { path: `/${mediaType}/popular`, params: {}, type: mediaType };
    if (tf === "all") {
      return {
        path: `/discover/${mediaType}`,
        params: {
          sort_by: "popularity.desc",
          include_adult: "false",
          "vote_count.gte": "500",
        },
        type: mediaType,
      };
    }
    const days = tf === "week" ? -7 : tf === "month" ? -30 : -365;
    return {
      path: `/discover/${mediaType}`,
      params: {
        sort_by: "popularity.desc",
        include_adult: "false",
        [`${dateField}.gte`]: addDays(today, days),
        [`${dateField}.lte`]: today,
      },
      type: mediaType,
    };
  }

  if (category === "top-rated") {
    if (tf === "all") return { path: `/${mediaType}/top_rated`, params: {}, type: mediaType };
    const days = tf === "month" ? -30 : -365;
    const minVotes = tf === "month" ? "50" : "150";
    return {
      path: `/discover/${mediaType}`,
      params: {
        sort_by: "vote_average.desc",
        include_adult: "false",
        "vote_count.gte": minVotes,
        [`${dateField}.gte`]: addDays(today, days),
        [`${dateField}.lte`]: today,
      },
      type: mediaType,
    };
  }

  // in-cinema (Movies) / on-tv (TV)
  if (mediaType === "tv") {
    return {
      path: tf === "upcoming" ? "/tv/on_the_air" : "/tv/airing_today",
      params: {},
      type: "tv",
    };
  }

  return {
    path: tf === "upcoming" ? "/movie/upcoming" : "/movie/now_playing",
    params: {},
    type: "movie",
  };
}
