const GUARDED_ELEMENTS = new WeakSet<HTMLElement>();

export function isIgnorablePointerCaptureError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const name = "name" in error ? (error as { name?: unknown }).name : undefined;
  return name === "InvalidStateError" || name === "NotFoundError";
}

/**
 * Guard Base UI's `setPointerCapture` / `releasePointerCapture` calls on a
 * specific element instance. In WebKit (notably iPadOS Safari / Stage Manager),
 * dragging a pointer out of the window or disconnecting a drawer/toast mid-drag
 * can make `setPointerCapture` or `releasePointerCapture` throw
 * `InvalidStateError` (which `@base-ui/react`'s `useSwipeDismiss` rethrows) or
 * `NotFoundError` (which `ToastRoot` does not catch).
 */
export function guardPointerCapture<T extends HTMLElement>(element: T | null): void {
  if (!element || GUARDED_ELEMENTS.has(element)) return;
  GUARDED_ELEMENTS.add(element);

  const proto = typeof HTMLElement !== "undefined" ? HTMLElement.prototype : undefined;
  const nativeSet = element.setPointerCapture ?? proto?.setPointerCapture;
  const nativeRelease = element.releasePointerCapture ?? proto?.releasePointerCapture;
  const nativeHas = element.hasPointerCapture ?? proto?.hasPointerCapture;

  if (typeof nativeSet === "function") {
    element.setPointerCapture = function safeSetPointerCapture(pointerId: number) {
      if (!this.isConnected) return;
      try {
        nativeSet.call(this, pointerId);
      } catch (error) {
        if (isIgnorablePointerCaptureError(error)) return;
        throw error;
      }
    };
  }

  if (typeof nativeRelease === "function") {
    element.releasePointerCapture = function safeReleasePointerCapture(pointerId: number) {
      if (!this.isConnected) return;
      try {
        if (typeof nativeHas === "function" && !nativeHas.call(this, pointerId)) {
          return;
        }
        nativeRelease.call(this, pointerId);
      } catch (error) {
        if (isIgnorablePointerCaptureError(error)) return;
        throw error;
      }
    };
  }
}

export const EDGE_BACK_ZONE_PX = 24;
export const EDGE_BACK_MIN_DX = 70;
export const EDGE_BACK_MAX_DY = 60;

export function shouldStartEdgeBack({
  clientX,
  isPrimary,
  pointerType,
  button,
  blocked,
}: {
  clientX: number;
  isPrimary: boolean;
  pointerType: string;
  button: number;
  blocked: boolean;
}): boolean {
  if (blocked || !isPrimary) return false;
  if (pointerType === "mouse" && button !== 0) return false;
  return clientX >= 0 && clientX < EDGE_BACK_ZONE_PX;
}

export function isEdgeBackCompleted(
  start: { x: number; y: number },
  end: { x: number; y: number },
): boolean {
  return end.x - start.x > EDGE_BACK_MIN_DX && Math.abs(end.y - start.y) < EDGE_BACK_MAX_DY;
}
