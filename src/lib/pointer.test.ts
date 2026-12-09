import test from "node:test";
import assert from "node:assert/strict";
import {
  EDGE_BACK_MAX_DY,
  EDGE_BACK_MIN_DX,
  EDGE_BACK_ZONE_PX,
  guardPointerCapture,
  isEdgeBackCompleted,
  isIgnorablePointerCaptureError,
  shouldStartEdgeBack,
} from "./pointer";

test("isIgnorablePointerCaptureError matches InvalidStateError and NotFoundError only", () => {
  assert.equal(isIgnorablePointerCaptureError(new DOMException("x", "InvalidStateError")), true);
  assert.equal(isIgnorablePointerCaptureError(new DOMException("x", "NotFoundError")), true);
  assert.equal(isIgnorablePointerCaptureError(new DOMException("x", "SecurityError")), false);
  assert.equal(isIgnorablePointerCaptureError(new TypeError("boom")), false);
  assert.equal(isIgnorablePointerCaptureError(null), false);
});

test("guardPointerCapture suppresses InvalidStateError/NotFoundError and disconnected calls", () => {
  let setCalls = 0;
  let releaseCalls = 0;
  let captured = false;

  const el = {
    isConnected: true,
    hasPointerCapture: () => captured,
    setPointerCapture: () => {
      setCalls += 1;
      throw new DOMException("Pointer left window", "InvalidStateError");
    },
    releasePointerCapture: () => {
      releaseCalls += 1;
      throw new DOMException("Missing pointer", "NotFoundError");
    },
  } as unknown as HTMLElement;

  guardPointerCapture(el);
  // Idempotent on repeated ref callbacks.
  guardPointerCapture(el);

  assert.doesNotThrow(() => el.setPointerCapture(7));
  assert.equal(setCalls, 1);

  // Skips release when hasPointerCapture reports false.
  assert.doesNotThrow(() => el.releasePointerCapture(7));
  assert.equal(releaseCalls, 0);

  // Catches release error when capture was held.
  captured = true;
  assert.doesNotThrow(() => el.releasePointerCapture(7));
  assert.equal(releaseCalls, 1);

  // Skips calls altogether once detached from the document.
  (el as { isConnected: boolean }).isConnected = false;
  assert.doesNotThrow(() => el.setPointerCapture(7));
  assert.doesNotThrow(() => el.releasePointerCapture(7));
  assert.equal(setCalls, 1);
  assert.equal(releaseCalls, 1);
});

test("guardPointerCapture still rethrows unexpected errors", () => {
  const el = {
    isConnected: true,
    hasPointerCapture: () => true,
    setPointerCapture: () => {
      throw new TypeError("unexpected");
    },
    releasePointerCapture: () => {},
  } as unknown as HTMLElement;

  guardPointerCapture(el);
  assert.throws(() => el.setPointerCapture(1), TypeError);
});

test("shouldStartEdgeBack gates on left edge, primary pointer, mouse button, and overlay lock", () => {
  assert.equal(
    shouldStartEdgeBack({ clientX: EDGE_BACK_ZONE_PX - 1, isPrimary: true, pointerType: "touch", button: 0, blocked: false }),
    true,
  );
  assert.equal(
    shouldStartEdgeBack({ clientX: EDGE_BACK_ZONE_PX, isPrimary: true, pointerType: "touch", button: 0, blocked: false }),
    false,
  );
  assert.equal(
    shouldStartEdgeBack({ clientX: 8, isPrimary: false, pointerType: "touch", button: 0, blocked: false }),
    false,
  );
  assert.equal(
    shouldStartEdgeBack({ clientX: 8, isPrimary: true, pointerType: "mouse", button: 2, blocked: false }),
    false,
  );
  assert.equal(
    shouldStartEdgeBack({ clientX: 8, isPrimary: true, pointerType: "pen", button: 0, blocked: true }),
    false,
  );
});

test("isEdgeBackCompleted validates horizontal distance and vertical tolerance", () => {
  assert.equal(
    isEdgeBackCompleted({ x: 10, y: 200 }, { x: 10 + EDGE_BACK_MIN_DX + 1, y: 200 + EDGE_BACK_MAX_DY - 1 }),
    true,
  );
  assert.equal(
    isEdgeBackCompleted({ x: 10, y: 200 }, { x: 10 + EDGE_BACK_MIN_DX, y: 200 }),
    false,
  );
  assert.equal(
    isEdgeBackCompleted({ x: 10, y: 200 }, { x: 10 + EDGE_BACK_MIN_DX + 1, y: 200 + EDGE_BACK_MAX_DY }),
    false,
  );
});
