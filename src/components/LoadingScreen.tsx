"use client";

import { useEffect, useState } from "react";

export default function LoadingScreen({ ready }: { ready: boolean }) {
  const [gone, setGone] = useState(false);

  // Fallback dismissal if onAnimationEnd does not fire (e.g. background tab).
  useEffect(() => {
    if (!ready || gone) return;
    const id = window.setTimeout(() => setGone(true), 240);
    return () => window.clearTimeout(id);
  }, [ready, gone]);

  // Safari (iOS/macOS edge & Liquid Glass sampling) can latch onto the green
  // splash at the viewport edges during load and keep the chrome/edges green
  // once the overlay unmounts because .app-shell is fixed and window never
  // scrolls. Nudge theme-color and root backgrounds across two painted frames
  // after removal so Safari re-samples the #000000 app underneath.
  useEffect(() => {
    if (!gone) return;
    let raf1 = 0;
    let raf2 = 0;

    const resetSafariEdges = () => {
      window.cancelAnimationFrame(raf1);
      window.cancelAnimationFrame(raf2);

      const metas = Array.from(
        document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]'),
      );
      const html = document.documentElement;
      const body = document.body;
      const shell = document.querySelector<HTMLElement>(".app-shell");

      for (const meta of metas) meta.content = "#000001";
      html.style.backgroundColor = "#000001";
      body.style.backgroundColor = "#000001";
      if (shell) shell.style.backgroundColor = "#000001";

      raf1 = window.requestAnimationFrame(() => {
        raf2 = window.requestAnimationFrame(() => {
          for (const meta of metas) meta.content = "#000000";
          html.style.backgroundColor = "";
          body.style.backgroundColor = "";
          if (shell) shell.style.backgroundColor = "";
        });
      });
    };

    resetSafariEdges();
    const retry = window.setTimeout(resetSafariEdges, 250);
    return () => {
      window.clearTimeout(retry);
      window.cancelAnimationFrame(raf1);
      window.cancelAnimationFrame(raf2);
    };
  }, [gone]);

  if (gone) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className={`splash absolute inset-0 z-[60] flex items-center justify-center bg-brand ${ready ? "pointer-events-none splash-leave" : ""}`}
      onAnimationEnd={(e) => {
        if (e.target === e.currentTarget && ready) setGone(true);
      }}
    >
      {/* Paths mirror src/app/icon.svg; pathLength=100 normalises the draw. */}
      <svg viewBox="0 0 64 64" width={80} height={80} aria-hidden="true">
        <g
          className="text-white"
          fill="none"
          stroke="currentColor"
          strokeWidth={3.5}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path className="splash-edge splash-edge-a" pathLength={100} d="M32 16 L46.8 24 L46.8 40 L32 48 L17.2 40 L17.2 24 Z" />
          <path className="splash-edge splash-edge-b" pathLength={100} d="M32 32 L17.2 24 M32 32 L46.8 24 M32 32 L32 48" />
        </g>
      </svg>
      <span className="sr-only">Loading…</span>
    </div>
  );
}
