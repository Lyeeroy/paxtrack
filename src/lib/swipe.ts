export const SWIPE_THRESHOLD = 72;
export const SWIPE_MAX_OFFSET = 130;
export const SWIPE_LOCK_X = 8;
export const SWIPE_LOCK_Y = 16;
export const SWIPE_SUPPRESS_CLICK = 12;

/** 0 = undecided, 1 = horizontal row swipe, 2 = vertical scroll. */
export type SwipeLock = 0 | 1 | 2;

export function nextSwipeLock(dx: number, dy: number, current: SwipeLock): SwipeLock {
  if (current !== 0) return current;
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  if (ax > SWIPE_LOCK_X && ax > ay) return 1;
  if (ay > SWIPE_LOCK_Y && ay > ax) return 2;
  return 0;
}

export function clampSwipeOffset(dx: number, canRight: boolean, canLeft: boolean): number {
  if ((dx > 0 && !canRight) || (dx < 0 && !canLeft)) return 0;
  return dx;
}

export function swipeVisualTransform(dx: number): number {
  return Math.sign(dx) * Math.min(Math.abs(dx), SWIPE_MAX_OFFSET);
}

export function swipeHintOpacity(dx: number): number {
  return Math.min(1, Math.abs(dx) / SWIPE_THRESHOLD);
}

export function swipeOutcome(dx: number, lock: SwipeLock): "right" | "left" | null {
  if (lock !== 1) return null;
  if (dx >= SWIPE_THRESHOLD) return "right";
  if (dx <= -SWIPE_THRESHOLD) return "left";
  return null;
}
