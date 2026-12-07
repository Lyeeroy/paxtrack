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

  // iOS 26 / macOS Safari samples the green splash at the viewport edges during
  // initial load and caches that tint on the top/bottom browser bars even after
  // the splash unmounts, because .app-shell is fixed and window never scrolls.
  // Once removed, force a brief theme-color update, fixed black edge layer,
  // and 1px document scroll probe so Safari re-samples #000000.
  useEffect(() => {
    if (!gone) return;

    let active = true;
    const timers: number[] = [];
    let topEdge: HTMLDivElement | null = null;
    let bottomEdge: HTMLDivElement | null = null;

    const cleanupProbe = () => {
      topEdge?.remove();
      bottomEdge?.remove();
      topEdge = null;
      bottomEdge = null;

      document.documentElement.style.backgroundColor = "";
      document.body.style.backgroundColor = "";
      const shell = document.querySelector<HTMLElement>(".app-shell");
      if (shell) shell.style.backgroundColor = "";

      if (document.documentElement.dataset.scrollProbe === "1") {
        window.scrollTo({ top: 0, left: 0, behavior: "instant" });
        document.body.style.minHeight = "";
        delete document.documentElement.dataset.scrollProbe;
      }

      document
        .querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')
        .forEach((meta) => {
          meta.content = "#000000";
        });
    };

    const resetSafariEdges = () => {
      if (!active) return;
      cleanupProbe();

      const metas = Array.from(
        document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]'),
      );
      const html = document.documentElement;
      const body = document.body;
      const shell = document.querySelector<HTMLElement>(".app-shell");

      for (const meta of metas) meta.content = "#010101";
      html.style.backgroundColor = "#010101";
      body.style.backgroundColor = "#010101";
      if (shell) shell.style.backgroundColor = "#010101";

      const makeEdge = (edge: "top" | "bottom") => {
        const el = document.createElement("div");
        el.setAttribute("aria-hidden", "true");
        el.style.cssText = `position:fixed;left:0;right:0;${edge}:0;height:4px;background:#000000;pointer-events:none;z-index:61;`;
        body.appendChild(el);
        return el;
      };
      topEdge = makeEdge("top");
      bottomEdge = makeEdge("bottom");

      if (html.dataset.standalone !== "true") {
        html.dataset.scrollProbe = "1";
        body.style.minHeight = `${window.innerHeight + 2}px`;
        void body.offsetHeight;
        window.scrollTo({ top: 1, left: 0, behavior: "instant" });
      }

      timers.push(
        window.setTimeout(() => {
          if (active) cleanupProbe();
        }, 90),
      );
    };

    resetSafariEdges();
    timers.push(window.setTimeout(resetSafariEdges, 320));

    return () => {
      active = false;
      timers.forEach((id) => window.clearTimeout(id));
      cleanupProbe();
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
