import test from "node:test";
import assert from "node:assert/strict";
import {
  SWIPE_MAX_OFFSET,
  SWIPE_THRESHOLD,
  clampSwipeOffset,
  nextSwipeLock,
  swipeHintOpacity,
  swipeOutcome,
  swipeVisualTransform,
} from "./swipe";

test("nextSwipeLock locks horizontal once horizontal travel clears slop and dominates", () => {
  assert.equal(nextSwipeLock(8, 2, 0), 0);
  assert.equal(nextSwipeLock(9, 2, 0), 1);
  assert.equal(nextSwipeLock(-12, 8, 0), 1);
});

test("nextSwipeLock tolerates small initial vertical thumb wobble before horizontal swipe", () => {
  const afterWobble = nextSwipeLock(6, 9, 0);
  assert.equal(afterWobble, 0);
  assert.equal(nextSwipeLock(24, 9, afterWobble), 1);
});

test("nextSwipeLock locks vertical once vertical travel clearly exceeds slop", () => {
  const locked = nextSwipeLock(4, 17, 0);
  assert.equal(locked, 2);
  assert.equal(nextSwipeLock(120, 17, locked), 2);
});

test("clampSwipeOffset respects enabled swipe directions", () => {
  assert.equal(clampSwipeOffset(40, true, false), 40);
  assert.equal(clampSwipeOffset(-40, true, false), 0);
  assert.equal(clampSwipeOffset(-40, false, true), -40);
  assert.equal(clampSwipeOffset(40, false, true), 0);
});

test("swipeVisualTransform and swipeHintOpacity cap at max offset and threshold", () => {
  assert.equal(swipeVisualTransform(200), SWIPE_MAX_OFFSET);
  assert.equal(swipeVisualTransform(-200), -SWIPE_MAX_OFFSET);
  assert.equal(swipeHintOpacity(SWIPE_THRESHOLD / 2), 0.5);
  assert.equal(swipeHintOpacity(SWIPE_THRESHOLD * 2), 1);
});

test("swipeOutcome triggers only when locked horizontal past threshold", () => {
  assert.equal(swipeOutcome(SWIPE_THRESHOLD, 1), "right");
  assert.equal(swipeOutcome(-SWIPE_THRESHOLD, 1), "left");
  assert.equal(swipeOutcome(SWIPE_THRESHOLD - 1, 1), null);
  assert.equal(swipeOutcome(SWIPE_THRESHOLD + 20, 2), null);
  assert.equal(swipeOutcome(SWIPE_THRESHOLD + 20, 0), null);
});
