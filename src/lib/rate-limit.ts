/**
 * Lightweight in-memory sliding-window rate limiter for TMDB proxy routes.
 * Keeps bounded state per client key and evicts stale buckets automatically.
 */

export interface RateLimitRule {
  windowMs: number;
  max: number;
}

export interface RateLimitResult {
  ok: boolean;
  remaining: number;
  retryAfterSec: number;
}

export interface RateLimiter {
  check(key: string, now?: number): RateLimitResult;
}

const DEFAULT_RULES: RateLimitRule[] = [
  { windowMs: 10_000, max: 25 },
  { windowMs: 60_000, max: 80 },
];

const MAX_BUCKETS = 2000;

export function createRateLimiter(rules: RateLimitRule[] = DEFAULT_RULES): RateLimiter {
  const maxWindow = rules.reduce((m, r) => Math.max(m, r.windowMs), 1000);
  const buckets = new Map<string, number[]>();

  function pruneStale(now: number) {
    for (const [k, stamps] of buckets) {
      const fresh = stamps.filter((t) => now - t < maxWindow);
      if (fresh.length === 0) buckets.delete(k);
      else buckets.set(k, fresh);
    }
    while (buckets.size > MAX_BUCKETS) {
      const oldestKey = buckets.keys().next().value;
      if (oldestKey === undefined) break;
      buckets.delete(oldestKey);
    }
  }

  return {
    check(key: string, now = Date.now()): RateLimitResult {
      if (buckets.size >= MAX_BUCKETS) pruneStale(now);

      const prev = buckets.get(key) ?? [];
      const active = prev.filter((t) => now - t < maxWindow);

      let blockedUntil = 0;
      let minRemaining = Infinity;

      for (const rule of rules) {
        const inWindow = active.filter((t) => now - t < rule.windowMs);
        const rem = Math.max(0, rule.max - inWindow.length);
        minRemaining = Math.min(minRemaining, rem);
        if (inWindow.length >= rule.max) {
          const oldest = inWindow[0];
          blockedUntil = Math.max(blockedUntil, oldest + rule.windowMs);
        }
      }

      if (blockedUntil > now) {
        buckets.set(key, active);
        return {
          ok: false,
          remaining: 0,
          retryAfterSec: Math.max(1, Math.ceil((blockedUntil - now) / 1000)),
        };
      }

      active.push(now);
      buckets.set(key, active);
      return {
        ok: true,
        remaining: Math.max(0, (Number.isFinite(minRemaining) ? minRemaining : 1) - 1),
        retryAfterSec: 0,
      };
    },
  };
}

export const tmdbRateLimiter = createRateLimiter();

export function getClientKey(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = req.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  return "local";
}

export function rateLimitResponse(retryAfterSec: number): Response {
  return Response.json(
    { error: "Too many requests. Please slow down." },
    {
      status: 429,
      headers: {
        "Retry-After": String(retryAfterSec),
      },
    },
  );
}
