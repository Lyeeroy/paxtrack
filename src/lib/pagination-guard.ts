/** Brief delay after reaching the bottom before issuing a pagination request. */
export const PAGINATION_DELAY_MS = 400;
/** Minimum interval between pagination requests. */
export const PAGINATION_THROTTLE_MS = 900;
/** Initial and maximum exponential backoff after failed pagination requests. */
export const PAGINATION_BACKOFF_BASE_MS = 2000;
export const PAGINATION_BACKOFF_MAX_MS = 30_000;
/** Stop automatic retries after this many consecutive failures until manual retry. */
export const MAX_CONSECUTIVE_FAILURES = 3;

export interface PaginationGuardOptions {
  delayMs?: number;
  throttleMs?: number;
  backoffBaseMs?: number;
  backoffMaxMs?: number;
  maxConsecutiveFailures?: number;
  now?: () => number;
}

export interface AutoTriggerPlan {
  allowed: boolean;
  waitMs: number;
  paused: boolean;
}

export interface ManualTriggerPlan {
  allowed: boolean;
  waitMs: number;
}

export interface PaginationGuard {
  canAutoTrigger(): AutoTriggerPlan;
  canManualTrigger(): ManualTriggerPlan;
  recordStart(): void;
  recordSuccess(): void;
  recordFailure(retryAfterMs?: number): void;
  reset(): void;
  failures(): number;
}

/**
 * Coordinates pagination timing and abuse safeguards:
 * - brief delay after hitting bottom before fetching
 * - minimum interval throttle between fetches
 * - exponential backoff and auto-pause after consecutive failures
 */
export function createPaginationGuard(opts: PaginationGuardOptions = {}): PaginationGuard {
  const delayMs = opts.delayMs ?? PAGINATION_DELAY_MS;
  const throttleMs = opts.throttleMs ?? PAGINATION_THROTTLE_MS;
  const backoffBaseMs = opts.backoffBaseMs ?? PAGINATION_BACKOFF_BASE_MS;
  const backoffMaxMs = opts.backoffMaxMs ?? PAGINATION_BACKOFF_MAX_MS;
  const maxFailures = opts.maxConsecutiveFailures ?? MAX_CONSECUTIVE_FAILURES;
  const now = opts.now ?? (() => Date.now());

  let lastRequestAt = 0;
  let cooldownUntil = 0;
  let consecutiveFailures = 0;

  return {
    canAutoTrigger(): AutoTriggerPlan {
      if (consecutiveFailures >= maxFailures) {
        return { allowed: false, waitMs: 0, paused: true };
      }
      const t = now();
      const throttleRemaining = lastRequestAt > 0 ? Math.max(0, lastRequestAt + throttleMs - t) : 0;
      const cooldownRemaining = Math.max(0, cooldownUntil - t);
      const waitMs = Math.max(delayMs, throttleRemaining, cooldownRemaining);
      return { allowed: true, waitMs, paused: false };
    },

    canManualTrigger(): ManualTriggerPlan {
      const t = now();
      const throttleRemaining = lastRequestAt > 0 ? Math.max(0, lastRequestAt + throttleMs - t) : 0;
      const cooldownRemaining = Math.max(0, cooldownUntil - t);
      const waitMs = Math.max(throttleRemaining, cooldownRemaining);
      if (waitMs > 0) {
        return { allowed: false, waitMs };
      }
      // A manual retry clears the auto-pause lock once cooldown has elapsed.
      consecutiveFailures = 0;
      return { allowed: true, waitMs: 0 };
    },

    recordStart() {
      lastRequestAt = now();
    },

    recordSuccess() {
      consecutiveFailures = 0;
      cooldownUntil = 0;
    },

    recordFailure(retryAfterMs = 0) {
      consecutiveFailures += 1;
      const exp = Math.min(backoffMaxMs, backoffBaseMs * 2 ** Math.max(0, consecutiveFailures - 1));
      const backoff = Math.max(exp, Number.isFinite(retryAfterMs) ? Math.max(0, retryAfterMs) : 0);
      cooldownUntil = now() + backoff;
    },

    reset() {
      cooldownUntil = 0;
      consecutiveFailures = 0;
    },

    failures() {
      return consecutiveFailures;
    },
  };
}
