import test from "node:test";
import assert from "node:assert/strict";
import { backdropUrl, filterGallery, galleryCounts, galleryFrom, galleryFullUrl, galleryOriginalUrl, galleryThumbUrl } from "./gallery";

test("galleryFrom extracts, deduplicates, normalizes, and caps backdrops and posters", () => {
  const backdrops = Array.from({ length: 30 }, (_, i) => ({
    file_path: `/b${i}.jpg`,
    width: 1920,
    height: 1080,
    aspect_ratio: 1.778,
  }));
  const posters = [
    { file_path: "/b0.jpg", width: 500, height: 750 }, // duplicate path ignored
    { file_path: "invalid-no-slash.jpg", width: 500, height: 750 },
    { file_path: "/p1.jpg", width: 1000, height: 1500, aspect_ratio: 0.667 },
    { file_path: "/p2.jpg" }, // defaults used for missing dimensions
  ];

  const result = galleryFrom({ backdrops, posters }, "/fallback-b.jpg", "/fallback-p.jpg");
  const counts = galleryCounts(result);

  assert.equal(counts.backdrop, 24);
  assert.equal(counts.poster, 2);
  assert.equal(counts.all, 26);
  assert.deepEqual(result[0], { path: "/b0.jpg", kind: "backdrop", aspectRatio: 1.778, width: 1920, height: 1080 });
  assert.deepEqual(result[24], { path: "/p1.jpg", kind: "poster", aspectRatio: 0.667, width: 1000, height: 1500 });
  assert.deepEqual(result[25], { path: "/p2.jpg", kind: "poster", aspectRatio: 500 / 750, width: 500, height: 750 });
});

test("galleryFrom falls back to primary backdrop and poster when lists are empty", () => {
  const result = galleryFrom(null, "/hero.jpg", "/cover.jpg");
  assert.deepEqual(result, [
    { path: "/hero.jpg", kind: "backdrop", aspectRatio: 16 / 9, width: 1280, height: 720 },
    { path: "/cover.jpg", kind: "poster", aspectRatio: 2 / 3, width: 500, height: 750 },
  ]);
});

test("galleryFrom skips fallback when primary path is already present or invalid", () => {
  const result = galleryFrom({ backdrops: [{ file_path: "/same.jpg", width: 1280, height: 720 }], posters: [] }, "/same.jpg", "/");
  assert.equal(result.length, 1);
  assert.equal(result[0].path, "/same.jpg");
});

test("filterGallery returns expected subsets", () => {
  const images = galleryFrom(
    {
      backdrops: [{ file_path: "/b1.jpg", width: 1920, height: 1080 }],
      posters: [{ file_path: "/p1.jpg", width: 500, height: 750 }],
    },
  );
  assert.equal(filterGallery(images, "all").length, 2);
  assert.deepEqual(filterGallery(images, "backdrop").map((i) => i.path), ["/b1.jpg"]);
  assert.deepEqual(filterGallery(images, "poster").map((i) => i.path), ["/p1.jpg"]);
});

test("gallery URL builders validate paths and pick appropriate TMDB sizes", () => {
  assert.equal(galleryThumbUrl("/abc.jpg", "backdrop"), "https://image.tmdb.org/t/p/w780/abc.jpg");
  assert.equal(galleryThumbUrl("/abc.jpg", "poster"), "https://image.tmdb.org/t/p/w342/abc.jpg");
  assert.equal(galleryFullUrl("/abc.jpg", "backdrop"), "https://image.tmdb.org/t/p/w1280/abc.jpg");
  assert.equal(galleryFullUrl("/abc.jpg", "poster"), "https://image.tmdb.org/t/p/w780/abc.jpg");
  assert.equal(galleryOriginalUrl("/abc.jpg"), "https://image.tmdb.org/t/p/original/abc.jpg");
  assert.equal(galleryThumbUrl("bad.jpg", "backdrop"), null);
  assert.equal(galleryOriginalUrl("/"), null);
});

test("backdropUrl defaults to w300 and validates the path", () => {
  assert.equal(backdropUrl("/abc.jpg"), "https://image.tmdb.org/t/p/w300/abc.jpg");
  assert.equal(backdropUrl("/abc.jpg", 780), "https://image.tmdb.org/t/p/w780/abc.jpg");
  assert.equal(backdropUrl("/abc.jpg", 1280), "https://image.tmdb.org/t/p/w1280/abc.jpg");
  assert.equal(backdropUrl(null), null);
  assert.equal(backdropUrl(undefined), null);
  assert.equal(backdropUrl(""), null);
});
