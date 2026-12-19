import test from "node:test";
import assert from "node:assert/strict";
import {
  EDGE_BACK_THRESHOLD,
  EDGE_BACK_WIDTH,
  SWIPE_MAX_OFFSET,
  SWIPE_THRESHOLD,
  clampSwipeOffset,
  clampSwipeReveal,
  isEdgeBackStart,
  nextSwipeLock,
  shouldCommitEdgeBack,
  swipeHintOpacity,
  swipeOutcome,
  swipeRevealOutcome,
  swipeVisualTransform,
} from "./swipe";

test("isEdgeBackStart matches touches inside the left-edge barrier strip", () => {
  assert.equal(isEdgeBackStart(0), true);
  assert.equal(isEdgeBackStart(EDGE_BACK_WIDTH - 1), true);
  assert.equal(isEdgeBackStart(EDGE_BACK_WIDTH), false);
  assert.equal(isEdgeBackStart(-1), false);
});

test("shouldCommitEdgeBack handles distance threshold, flick velocity, and vertical drift", () => {
  assert.equal(shouldCommitEdgeBack(EDGE_BACK_THRESHOLD, 10, 300, 1), true);
  assert.equal(shouldCommitEdgeBack(EDGE_BACK_THRESHOLD - 1, 10, 300, 1), false);
  assert.equal(shouldCommitEdgeBack(45, 5, 90, 1), true);
  assert.equal(shouldCommitEdgeBack(45, 5, 400, 1), false);
  assert.equal(shouldCommitEdgeBack(EDGE_BACK_THRESHOLD + 20, 10, 100, 2), false);
  assert.equal(shouldCommitEdgeBack(EDGE_BACK_THRESHOLD + 20, 70, 100, 0), false);
  assert.equal(shouldCommitEdgeBack(EDGE_BACK_THRESHOLD + 20, 10, 100, 0), true);
  assert.equal(shouldCommitEdgeBack(-80, 0, 100, 1), false);
});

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

test("clampSwipeReveal keeps a tray drag inside its two widths", () => {
  assert.equal(clampSwipeReveal(300, 256, 70), 256);
  assert.equal(clampSwipeReveal(-300, 256, 70), -70);
  assert.equal(clampSwipeReveal(40, 256, 70), 40);
});

test("swipeRevealOutcome opens closed rows deliberately and closes open rows past half", () => {
  // Closed: the status tray needs ~90 px, the narrow remove tray only 35 px.
  assert.equal(swipeRevealOutcome(90, null, 256, 70), "left");
  assert.equal(swipeRevealOutcome(89, null, 256, 70), null);
  assert.equal(swipeRevealOutcome(-36, null, 256, 70), "right");
  assert.equal(swipeRevealOutcome(-35, null, 256, 70), null);
  // Open: drag back past half to dismiss, otherwise stay open.
  assert.equal(swipeRevealOutcome(200, "left", 256, 70), "left");
  assert.equal(swipeRevealOutcome(100, "left", 256, 70), null);
  assert.equal(swipeRevealOutcome(-40, "right", 256, 70), "right");
  assert.equal(swipeRevealOutcome(-35, "right", 256, 70), null);
  assert.equal(swipeRevealOutcome(-20, "right", 256, 70), null);
});
