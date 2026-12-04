import test from "node:test";
import assert from "node:assert/strict";
import {
  addCustomLink,
  expandTemplate,
  getCustomLinks,
  normalizeCustomLinks,
  removeCustomLink,
  resetCustomLinks,
  restoreCustomLink,
  updateCustomLink,
  type LinkContext,
} from "./links";

const TV_CTX: LinkContext = {
  type: "tv",
  tmdbId: 1396,
  title: "Breaking Bad",
  season: 2,
  episode: 5,
  imdbId: "tt0903747",
};

const MOVIE_CTX: LinkContext = {
  type: "movie",
  tmdbId: 550,
  title: "Fight Club",
  season: 1,
  episode: 1,
  imdbId: "tt0137523",
};

test("expandTemplate supports {media} and {media(tvVal:movieVal)} prefixes", () => {
  assert.equal(
    expandTemplate("https://example.com/{media}/{tmdbid}", TV_CTX),
    "https://example.com/tv/1396",
  );
  assert.equal(
    expandTemplate("https://example.com/{media(series:film)}/{tmdbid}", TV_CTX),
    "https://example.com/series/1396",
  );
  assert.equal(
    expandTemplate("https://example.com/{media(series:film)}/{tmdbid}", MOVIE_CTX),
    "https://example.com/film/550",
  );
  // Case-insensitive and nested tokens inside media branch values
  assert.equal(
    expandTemplate("https://example.com/{MEDIA(tv/{tmdbid}/{season}/{episode}:movie/{tmdbid})}", TV_CTX),
    "https://example.com/tv/1396/2/5",
  );
  assert.equal(
    expandTemplate("https://example.com/{MEDIA(tv/{tmdbid}/{season}/{episode}:movie/{tmdbid})}", MOVIE_CTX),
    "https://example.com/movie/550",
  );
  // Empty branch value
  assert.equal(
    expandTemplate("https://example.com/{media(tv/:)}{tmdbid}", MOVIE_CTX),
    "https://example.com/550",
  );
  // Rejects non-http(s) and invalid expanded URLs
  assert.equal(expandTemplate("javascript:alert(1)", TV_CTX), null);
  assert.equal(expandTemplate("{media(https://tv.example.com:)}/watch", MOVIE_CTX), null);
  assert.equal(expandTemplate("{media(tv.example.com:movie.example.com)}", TV_CTX), null);
});

test("custom links can be added, named, edited, removed, and restored", () => {
  resetCustomLinks();
  try {
    const added = addCustomLink("https://example.com/{media(series:film)}/{tmdbid}", "  My   Site ");
    assert.equal(added.ok, true);
    if (!added.ok) return;
    assert.equal(added.link.name, "My Site");
    assert.equal(getCustomLinks().length, 1);

    // Duplicate template rejected
    const dup = addCustomLink("https://example.com/{media(series:film)}/{tmdbid}", "Other");
    assert.deepEqual(dup, { ok: false, reason: "duplicate" });

    // Edit name and template
    const updated = updateCustomLink(added.link.id, "https://example.org/{tmdbid}", "Renamed");
    assert.equal(updated.ok, true);
    assert.deepEqual(getCustomLinks(), [
      { id: added.link.id, template: "https://example.org/{tmdbid}", name: "Renamed" },
    ]);

    // Clearing name omits the optional property
    const clearedName = updateCustomLink(added.link.id, "https://example.org/{tmdbid}", "   ");
    assert.equal(clearedName.ok, true);
    assert.deepEqual(getCustomLinks(), [{ id: added.link.id, template: "https://example.org/{tmdbid}" }]);

    // Remove and restore
    const removed = removeCustomLink(added.link.id);
    assert.ok(removed);
    assert.equal(getCustomLinks().length, 0);
    restoreCustomLink(removed.link, removed.index);
    assert.deepEqual(getCustomLinks(), [{ id: added.link.id, template: "https://example.org/{tmdbid}" }]);

    // Legacy string[] migration produces deterministic IDs
    const migratedA = normalizeCustomLinks(["{tmdburl}", "https://a.example/{name}"]);
    const migratedB = normalizeCustomLinks(["{tmdburl}", "https://a.example/{name}"]);
    assert.deepEqual(migratedA, migratedB);
    assert.equal(migratedA.length, 2);
  } finally {
    resetCustomLinks();
  }
});
