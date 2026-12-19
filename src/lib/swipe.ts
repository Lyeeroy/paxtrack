export const SWIPE_THRESHOLD = 72;
export const SWIPE_MAX_OFFSET = 130;
export const SWIPE_LOCK_X = 8;
export const SWIPE_LOCK_Y = 16;
export const SWIPE_SUPPRESS_CLICK = 12;

/** Which persistent action tray a reveal row has open (if any). */
export type SwipeRevealSide = "left" | "right" | null;

export const EDGE_BACK_WIDTH = 32;
export const EDGE_BACK_THRESHOLD = 70;
export const EDGE_BACK_FLICK_DISTANCE = 36;
export const EDGE_BACK_FLICK_VELOCITY = 0.35;
export const EDGE_BACK_MAX_DRIFT_Y = 60;

/** 0 = undecided, 1 = horizontal row swipe, 2 = vertical scroll. */
export type SwipeLock = 0 | 1 | 2;

export function isEdgeBackStart(clientX: number): boolean {
  return clientX >= 0 && clientX < EDGE_BACK_WIDTH;
}

export function shouldCommitEdgeBack(
  dx: number,
  dy: number,
  durationMs: number,
  lock: SwipeLock,
): boolean {
  if (dx <= 0 || lock === 2) return false;
  if (lock === 0 && (Math.abs(dy) >= EDGE_BACK_MAX_DRIFT_Y || dx <= Math.abs(dy))) {
    return false;
  }
  if (dx >= EDGE_BACK_THRESHOLD) return true;
  if (lock === 1 && dx >= EDGE_BACK_FLICK_DISTANCE) {
    return dx / Math.max(1, durationMs) >= EDGE_BACK_FLICK_VELOCITY;
  }
  return false;
}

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

/** Keep a persistent tray drag between the two reveal widths. */
export function clampSwipeReveal(offset: number, leftWidth: number, rightWidth: number): number {
  return Math.max(-rightWidth, Math.min(leftWidth, offset));
}

/**
 * Settle a persistent tray drag. Closed rows need a deliberate drag past the
 * tray's commit point; open rows stay open until dragged back past half.
 */
export function swipeRevealOutcome(
  offset: number,
  open: SwipeRevealSide,
  leftWidth: number,
  rightWidth: number,
): SwipeRevealSide {
  if (open === "left") return offset > leftWidth / 2 ? "left" : null;
  if (open === "right") return offset < -rightWidth / 2 ? "right" : null;
  if (offset > Math.min(leftWidth * 0.35, 90)) return "left";
  if (offset < -Math.min(rightWidth * 0.5, 35)) return "right";
  return null;
}
