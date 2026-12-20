"use client";

import { useEffect, useLayoutEffect, useRef, type ComponentProps, type ReactElement } from "react";

type NavIcon = (props: { className?: string }) => ReactElement;

export interface NavEntry<T extends string> {
  id: T;
  label: string;
  Icon: NavIcon;
}

// useLayoutEffect in the browser (no first-paint flash), no-op warning on the server.
const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/**
 * The app's one nav component. The main tab bar (`variant="page"`) is a split
 * pill: four icon+label tabs plus a separate circular Search control. The
 * expanded info drawer's section menu (`variant="tab"`) keeps the measured
 * sliding capsule.
 */
export default function NavCapsule<T extends string>({
  items,
  value,
  onNavigate,
  label,
  variant = "page",
  idPrefix,
  separateId,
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
  /**
   * Page variant only: the entry rendered as the separate circular control
   * beside the pill instead of as one of its tabs. Falls back to the pill when
   * no entry matches.
   */
  separateId?: T;
} & Omit<ComponentProps<"nav">, "children">) {
  const list = useRef<HTMLUListElement | null>(null);
  const buttons = useRef<Array<HTMLButtonElement | null>>([]);
  const pill = useRef<HTMLSpanElement | null>(null);
  const placed = useRef(false);
  const separateButton = useRef<HTMLButtonElement | null>(null);
  const separateFlash = useRef<HTMLSpanElement | null>(null);
  const separateAnims = useRef<Animation[]>([]);
  const index = Math.max(0, items.findIndex((entry) => entry.id === value));

  // Click-only pulse on the separate circle (Search): it pops larger and
  // flashes lighter for 200 ms, then settles. Web Animations instead of a CSS
  // class so a tap retriggers mid-flight without React's next className write
  // (the active state changes on the same click) cancelling the animation.
  const popSeparate = () => {
    const button = separateButton.current;
    const flash = separateFlash.current;
    if (!button || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    separateAnims.current.forEach((anim) => anim.cancel());
    const timing: KeyframeAnimationOptions = { duration: 220, easing: "ease-out" };
    const peak = 0.35;
    const peakScale = 1.2;
    separateAnims.current = [
      button.animate(
        [
          { transform: "scale(1)" },
          { transform: `scale(${peakScale})`, offset: peak },
          { transform: `scale(${peakScale})`, offset: 0.55 },
          { transform: "scale(1)" },
        ],
        timing,
      ),
      ...(flash
        ? [
            flash.animate(
              [
                { opacity: 0 },
                { opacity: 0.28, offset: peak },
                { opacity: 0 },
              ],
              timing,
            ),
          ]
        : []),
    ];
  };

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

  return (
    <nav aria-label={label} className={className} {...navProps}>
      {variant === "tab" ? (
        <ul
          ref={list}
          role="tablist"
          className="pointer-events-auto relative flex w-auto max-w-full touch-none items-center gap-0.5 rounded-full border border-line bg-raised/90 px-[18px] py-2 shadow-[0_8px_24px_-8px_rgba(0,0,0,0.75),inset_0_1px_0_rgba(255,255,255,0.06)] backdrop-blur-md"
        >
          <span
            ref={pill}
            aria-hidden
            className="pointer-events-none absolute inset-y-2 left-0 w-0 rounded-full bg-accent/15 transition-[transform,width] duration-200 ease-out"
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
                  className={`relative z-10 flex h-12 w-[56px] max-w-full items-center justify-center rounded-full px-2 transition-[color,transform] duration-200 active:scale-95 sm:w-[60px] ${
                    active ? "text-accent" : "text-faint hover:text-dim"
                  }`}
                >
                  <Icon className="h-[22px] w-[22px] shrink-0" />
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="flex w-full max-w-xl items-center gap-2.5">
          <ul className="pointer-events-auto relative flex min-w-0 flex-1 touch-none items-center rounded-full border border-white/15 bg-surface/80 p-1.5 backdrop-blur-xl">
            {items
              .filter((entry) => entry.id !== separateId)
              .map(({ id, label: name, Icon }) => {
                const active = value === id;
                return (
                  <li key={id} className="min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={() => onNavigate(id)}
                      aria-current={active ? "page" : undefined}
                      className={`flex h-full min-h-[51px] w-full min-w-0 flex-col items-center justify-center gap-1 rounded-full px-1 py-2 transition-[color,background-color,transform] duration-200 active:scale-95 ${
                        active
                          ? "bg-accent font-semibold text-black"
                          : "font-medium text-dim hover:text-fg"
                      }`}
                    >
                      <Icon className="h-5 w-5 shrink-0" />
                      <span className="max-w-full truncate text-[10px] leading-none min-[390px]:text-[11px]">
                        {name}
                      </span>
                    </button>
                  </li>
                );
              })}
          </ul>
          {items
            .filter((entry) => entry.id === separateId)
            .map(({ id, label: name, Icon }) => {
              const active = value === id;
              return (
                <button
                  key={id}
                  ref={separateButton}
                  type="button"
                  onClick={() => {
                    popSeparate();
                    onNavigate(id);
                  }}
                  aria-label={name}
                  aria-current={active ? "page" : undefined}
                  className={`pointer-events-auto relative flex h-[62px] w-[62px] shrink-0 items-center justify-center rounded-full border backdrop-blur-xl transition-[color,border-color,background-color,transform] duration-200 active:scale-95 ${
                    active
                      ? "border-transparent bg-accent text-black"
                      : "border-white/15 bg-surface/80 text-fg hover:border-accent/50 hover:text-accent"
                  }`}
                >
                  <Icon className="h-5 w-5" />
                  <span
                    ref={separateFlash}
                    aria-hidden
                    className="pointer-events-none absolute inset-0 rounded-full bg-white opacity-0"
                  />
                </button>
              );
            })}
        </div>
      )}
    </nav>
  );
}
