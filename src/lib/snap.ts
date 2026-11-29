/** Normalized index of the snap page currently at the viewport's left edge. */
export function snapIndex(vp: HTMLElement, count: number, width = vp.clientWidth): number {
  if (width <= 0) return 0;
  return Math.max(0, Math.min(count - 1, Math.round(vp.scrollLeft / width)));
}

/**
 * Scroll to an exact offset across snap-aligned pages. Snap-stop can trap a
 * programmatic jump, so it is relaxed for this scroll and restored on scrollend
 * (or after 800 ms if the browser never fires it). The returned cleanup is
 * idempotent, so a second nav tap can safely cancel an in-flight jump.
 */
export function snapJump(
  vp: HTMLElement,
  selector: string,
  targetLeft: number,
  onDone?: () => void,
): () => void {
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const pages = Array.from(vp.querySelectorAll<HTMLElement>(selector));
  pages.forEach((p) => (p.style.scrollSnapStop = "normal"));
  let done = false;
  let timer = 0;
  const restore = () => {
    if (done) return;
    done = true;
    pages.forEach((p) => (p.style.scrollSnapStop = ""));
    vp.removeEventListener("scrollend", restore);
    window.clearTimeout(timer);
    onDone?.();
  };
  if (Math.abs(vp.scrollLeft - targetLeft) < 1) {
    restore();
  } else {
    timer = window.setTimeout(restore, 800);
    vp.addEventListener("scrollend", restore);
    vp.scrollTo({ left: targetLeft, behavior: reduced ? "auto" : "smooth" });
    if (reduced) restore();
  }
  return restore;
}
