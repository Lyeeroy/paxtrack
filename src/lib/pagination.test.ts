import test from "node:test";
import assert from "node:assert/strict";
import { flattenPages, nextSharedPage, pageLimit, type PagedResults } from "./paged";
import {
  createPaginationGuard,
  MAX_CONSECUTIVE_FAILURES,
  PAGINATION_DELAY_MS,
  PAGINATION_THROTTLE_MS,
} from "./pagination-guard";
import { createRateLimiter, getClientKey } from "./rate-limit";
import type { SearchResult } from "./types";

function makePage(page: number, count = 20): SearchResult[] {
  return Array.from({ length: count }, (_, idx) => ({
    tmdbId: page * 1000 + idx,
    type: "movie",
    title: `Title ${page}-${idx}`,
    year: "2026",
    poster: null,
    anime: false,
  }));
}

test("paged helpers have no 5-page / 100-item limit", () => {
  const pages: Record<number, SearchResult[]> = {};
  for (let p = 1; p <= 8; p++) pages[p] = makePage(p, 20);
  const paged: PagedResults = { pages, totalPages: 50 };

  assert.equal(pageLimit(paged), 50);
  assert.equal(flattenPages(paged).length, 160);
  assert.equal(nextSharedPage([paged]), 9);
});

test("pagination guard enforces brief delay, throttle, backoff, and auto-pause", () => {
  let clock = 10_000;
  const guard = createPaginationGuard({ now: () => clock });

  const first = guard.canAutoTrigger();
  assert.equal(first.allowed, true);
  assert.equal(first.waitMs, PAGINATION_DELAY_MS);
  assert.equal(first.paused, false);

  guard.recordStart();
  guard.recordSuccess();

  // Immediately after a fetch starts, throttle extends the wait.
  clock += 100;
  const second = guard.canAutoTrigger();
  assert.equal(second.allowed, true);
  assert.equal(second.waitMs, PAGINATION_THROTTLE_MS - 100);

  // Rapid manual trigger while inside throttle is blocked with remaining wait.
  const manualBlocked = guard.canManualTrigger();
  assert.equal(manualBlocked.allowed, false);
  assert.equal(manualBlocked.waitMs, PAGINATION_THROTTLE_MS - 100);

  // Consecutive failures apply exponential backoff and pause auto-loading at limit.
  clock += 1000;
  for (let i = 0; i < MAX_CONSECUTIVE_FAILURES - 1; i++) {
    guard.recordStart();
    guard.recordFailure();
    const next = guard.canAutoTrigger();
    assert.equal(next.allowed, true);
    assert.ok(next.waitMs >= 2000 * 2 ** i);
  }

  guard.recordStart();
  guard.recordFailure(15_000);
  const paused = guard.canAutoTrigger();
  assert.equal(paused.allowed, false);
  assert.equal(paused.paused, true);

  // Manual retry stays locked until cooldown elapses, then unlocks.
  assert.equal(guard.canManualTrigger().allowed, false);
  clock += 15_000;
  assert.equal(guard.canManualTrigger().allowed, true);
  assert.equal(guard.failures(), 0);
});

test("server rate limiter enforces sliding windows and extracts client key", () => {
  const limiter = createRateLimiter([
    { windowMs: 10_000, max: 3 },
    { windowMs: 60_000, max: 5 },
  ]);

  let now = 1000;
  assert.equal(limiter.check("1.2.3.4", now).ok, true);
  assert.equal(limiter.check("1.2.3.4", now + 100).ok, true);
  assert.equal(limiter.check("1.2.3.4", now + 200).ok, true);

  const blocked = limiter.check("1.2.3.4", now + 300);
  assert.equal(blocked.ok, false);
  assert.ok(blocked.retryAfterSec >= 1);

  // Other client IPs remain unaffected.
  assert.equal(limiter.check("5.6.7.8", now + 300).ok, true);

  // Burst window clears after 10s, then sustained 60s window caps at 5.
  now += 10_500;
  assert.equal(limiter.check("1.2.3.4", now).ok, true);
  assert.equal(limiter.check("1.2.3.4", now + 10).ok, true);
  assert.equal(limiter.check("1.2.3.4", now + 20).ok, false);

  const req = new Request("http://localhost:3000/api/tmdb/browse", {
    headers: { "x-forwarded-for": "203.0.113.9, 10.0.0.1" },
  });
  assert.equal(getClientKey(req), "203.0.113.9");
});
