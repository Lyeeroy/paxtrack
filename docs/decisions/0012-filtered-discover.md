# 0012 — Filtered Discover keeps its own cache lane

- Date: 2026-11-26
- Status: accepted — the per-filter cache and unlimited lane stand; the "carousel replaced by a list" wording is moot now that every category is a list ([0017](./0017-browse-category-pills.md))

> Status note (2026-11-30): Discover's server-side filters, per-filter cache key and `UNLIMITED_PAGES` lane are unchanged. The "five-column carousel" / "restores the five columns" language below is historical: [0017](./0017-browse-category-pills.md) replaced the carousel with pills and one full-width list, so filtered and unfiltered Browse use the same list renderer. `sharedDepth()` is no longer used by Browse.

## Context

Discover is one of the five Search-landing categories and was a fixed `/discover/tv?sort_by=popularity.desc` feed. Users wanted to narrow it by genre, original language, minimum rating, a release-year range and TV vs movie. Those fields are not in `SearchResult`, so they cannot be filtered client-side; they have to reach TMDB's `/discover/movie` or `/discover/tv` endpoint.

[ADR 0010](./0010-balanced-browse-pagination.md) deliberately kept all five columns at one shared depth so one action grew them together. A filtered Discover has a different, usually shorter `totalPages`, so forcing it through `sharedDepth()` would have frozen the other four columns the moment a filter reduced Discover to one page; refetching every column on each filter tap would also throw away loaded pages. **Superseded by [0017](./0017-browse-category-pills.md) and [0018](./0018-infinite-scroll-and-active-category-pagination.md):** equal-depth reveal and lockstep fetch are both gone, so this is no longer the reason for the separate lane — the per-filter cache and unlimited pagination still are.

## Decision

- `src/lib/discover.ts` is the single source for filter shape, validation, cache key and TMDB params. The browser sends only whitelisted values to `/api/tmdb/browse`; the route re-validates them with the same normalizer before calling TMDB, so a crafted query cannot inject arbitrary parameters.
- Discover's cache key includes the normalized filter set (`discover:type:genre:language:rating:from:to`). Changing a filter creates a fresh page-1 slot instead of overwriting the default feed, so returning to a previous filter combination is instant and the other categories never refetch.
- A single filter icon in the Search screen header serves both modes: it opens Discover filters while the search input is empty, and Search filters once a query is typed. An icon inside the Discover column header was rejected — it was easy to miss and made the column header busy.
- While any Discover filter is active, the pills are hidden and one `region` labelled "Discover · filtered" renders a full-width `MediaRow` list, paginated by the same end-of-list sentinel plus the `sm` "Load more" fallback. Clearing the filters restores the pills and the previously selected category with cached pages untouched. This is the same list renderer every category uses now ([0017](./0017-browse-category-pills.md)); Discover reveals its own committed pages with `UNLIMITED_PAGES` and stops when its `totalPages` is exhausted.
- Media type is an explicit toggle, not a preset: no type is selected by default (unfiltered Discover keeps the plain TV feed), and the other controls stay disabled until TV or Movies is picked because genre ids differ between them. Tapping the selected type clears every filter and restores the pills plus the previous category. Search's four-way Type `ToggleGroup` likewise clears back to "All" when the active segment is tapped again.
- Genre is a multi-select `Combobox` with chips. Every picked genre must match, so ids are joined with commas into TMDB's `with_genres` (comma = AND, pipe = OR). Selection order is sorted before it reaches the cache key and the request.
- Filter changes apply immediately with no Apply button. Segmented `ToggleGroup`s (type, minimum rating), multi-select/filterable `Combobox`es (genre, language, library) and a chevron pull-from-top gesture all commit on selection; single-value comboboxes clear their displayed text when tapped so typing starts fresh. The release-year range is a two-thumb shadcn `Slider` from 1990 to next year; either endpoint at its bound means an open-ended range, so the stored values stay empty until a thumb actually moves. The footer is always rendered with "Reset filters" disabled when no filter is active, alongside a "Done" close action. Keeping the control rows and footer at a fixed height stops Base UI from resizing the content-sized drawer when a filter changes.
- Filtered Discover has **no page cap**: the browse route passes TMDB's `totalPages` through and pagination uses `UNLIMITED_PAGES` from `paged.ts`. Search results are uncapped the same way — the search route no longer clamps `page` or `totalPages` to 500. The default Browse categories keep their 5-page cap and 500-page clamp.

## Consequences

- Filtered Discover is no longer one category among five, and under [0017](./0017-browse-category-pills.md) the equal-length question is obsolete entirely: every category is a full-width list showing only its own committed pages. Lockstep fetch from ADR 0010 still warms all five.
- Each distinct filter combination occupies memory in the module-level page cache for the session. Combinations are bounded by what the user actually tries, and pages are only fetched while the user keeps pulling.
- TMDB discover responses are cached for an hour by the existing `tmdb()` helper, so rapid filter tweaks do not hammer upstream.
- The unified header icon turns green whenever the relevant filter set is active, so the current mode is visible without opening the sheet. Typing or clearing the query closes the sheet and switches which filter set the icon controls.
