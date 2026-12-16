"use client";

import { useEffect, useLayoutEffect, useRef, type ComponentProps, type ReactElement } from "react";

type NavIcon = (props: { className?: string }) => ReactElement;

export interface NavEntry<T extends string> {
  id: T;
  label: string;
  /** Visible label in the docked bar when it differs from the accessible label. */
  shortLabel?: string;
  Icon: NavIcon;
}

// useLayoutEffect in the browser (no first-paint flash), no-op warning on the server.
const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/**
 * Navigation for the app shell and the paged drawers.
 * - `variant="page"` (main tabs): a true Spotify-style docked bottom bar —
 *   full width, gradient into `#121212`, icon + tiny label pairs, active in
 *   white, inactive in `#B3B3B3`. Safe-area padding lives on the bar itself.
 * - `variant="tab"` (drawer pages): the original sliding-pill capsule, used
 *   by the expanded info drawer's section menu so drawer behaviour is unchanged.
 */
export default function NavCapsule<T extends string>({
  items,
  value,
  onNavigate,
  label,
  variant = "page",
  idPrefix,
  className = "",
  ...navProps
}: {
  items: readonly NavEntry<T>[];
  value: T;
  onNavigate: (id: T) => void;
  label: string;
  variant?: "page" | "tab";
  /** When set, buttons get `${idPrefix}-${id}` ids for tabpanel labelling. */
  idPrefix?: string;
} & Omit<ComponentProps<"nav">, "children">) {
  const list = useRef<HTMLUListElement | null>(null);
  const buttons = useRef<Array<HTMLButtonElement | null>>([]);
  const pill = useRef<HTMLSpanElement | null>(null);
  const placed = useRef(false);
  const index = Math.max(0, items.findIndex((entry) => entry.id === value));

  useIsoLayoutEffect(() => {
    if (variant !== "tab") return;
    const ul = list.current;
    const highlight = pill.current;
    const button = buttons.current[index];
    if (!ul || !highlight || !button) return;

    const place = () => {
      if (!placed.current) highlight.style.transition = "none";
      const extra = 10;
      highlight.style.transform = `translateX(${button.offsetLeft - extra}px)`;
      highlight.style.width = `${button.offsetWidth + extra * 2}px`;
      if (!placed.current) {
        void highlight.offsetWidth; // commit the start position before enabling motion
        highlight.style.transition = "";
        placed.current = true;
      }
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(ul);
    return () => observer.disconnect();
  }, [index, items.length, variant]);

  if (variant === "page") {
    return (
      <nav aria-label={label} className={className} {...navProps}>
        <ul className="pointer-events-auto relative flex w-full touch-none items-stretch justify-around bg-gradient-to-t from-black via-black/95 to-transparent px-1 pt-6 pb-[calc(var(--app-bottom-inset,env(safe-area-inset-bottom))+12px)]">
          {items.map(({ id, label: name, shortLabel, Icon }, i) => {
            const active = value === id;
            return (
              <li key={id} className="flex min-w-0 flex-1">
                <button
                  ref={(node) => { buttons.current[i] = node; }}
                  type="button"
                  onClick={() => onNavigate(id)}
                  aria-current={active ? "page" : undefined}
                  aria-label={name}
                  className={`relative z-10 flex min-h-[52px] w-full flex-col items-center justify-center gap-1 rounded-md px-1 transition-[color,transform] duration-200 active:scale-[0.97] ${
                    active ? "text-white" : "text-dim hover:text-white"
                  }`}
                >
                  <Icon className="h-6 w-6 shrink-0" />
                  <span className={`text-[10px] leading-none ${active ? "font-bold" : "font-medium"}`}>
                    {shortLabel ?? name}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </nav>
    );
  }

  return (
    <nav aria-label={label} className={className} {...navProps}>
      <ul
        ref={list}
        role="tablist"
        className="pointer-events-auto relative flex w-max max-w-full touch-none items-center gap-0.5 rounded-full border border-line bg-raised/90 px-[18px] py-2 shadow-[0_8px_24px_-8px_rgba(0,0,0,0.75),inset_0_1px_0_rgba(255,255,255,0.06)] backdrop-blur-md"
      >
        <span
          ref={pill}
          aria-hidden
          className="pointer-events-none absolute inset-y-2 left-0 w-0 rounded-full bg-accent transition-[transform,width] duration-200 ease-out"
        />
        {items.map(({ id, label: name, Icon }, i) => {
          const active = value === id;
          return (
            <li key={id} className="min-w-0 flex-auto sm:flex-none">
              <button
                ref={(node) => { buttons.current[i] = node; }}
                type="button"
                id={idPrefix ? `${idPrefix}-${id}` : undefined}
                onClick={() => onNavigate(id)}
                role="tab"
                aria-selected={active}
                aria-label={name}
                className={`relative z-10 flex h-12 w-[56px] max-w-full items-center justify-center rounded-full px-2 transition-[color,transform] duration-200 active:scale-[0.97] sm:w-[60px] ${
                  active ? "text-black" : "text-dim hover:text-white"
                }`}
              >
                <Icon className="h-[22px] w-[22px] shrink-0" />
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
