"use client";

import { useMemo } from "react";
import { quickUnwatch, quickWatchKey } from "@/lib/actions";
import { formatEpKey, relDay, todayStr } from "@/lib/episodes";
import { setNotificationsEnabled } from "@/lib/notify";
import { haptic } from "@/lib/toast";
import type { EpData, Item } from "@/lib/types";
import { buildUpcoming, type FreshRow, type SoonRow } from "@/lib/upcoming";
import { Button } from "@/components/ui/button";
import { useNotificationSettings } from "./useNotificationSettings";
import { Empty, IconPlus, Poster, ScreenHeader, SectionHeading, SwipeRow, TypeTag } from "./ui";

export default function Upcoming({ items, eps, onOpen }: { items: Item[]; eps: Record<string, EpData>; onOpen: (id: string) => void }) {
  const { notif, setNotif, supported } = useNotificationSettings();
  const today = todayStr();

  const { fresh, groups } = useMemo(() => buildUpcoming(items, eps, today), [items, eps, today]);

  const freshRow = (r: FreshRow) => {
    const day = relDay(r.date, today);
    const markAction = r.epKey === "m" ? `Mark ${r.item.title} watched` : `Mark ${formatEpKey(r.epKey)} of ${r.item.title} watched`;
    return (
      <li key={r.item.id} className="cv border-b border-line/60">
        <SwipeRow
          onSwipeRight={() => quickWatchKey(r.item, r.epKey)}
          onSwipeLeft={() => quickUnwatch(r.item, eps[r.item.id])}
          rightLabel="+1 watched"
          leftLabel="Undo last"
        >
          <div className="flex items-center gap-3 px-4 py-2.5">
            <button
              type="button"
              onClick={() => onOpen(r.item.id)}
              className="flex min-w-0 flex-1 items-center gap-3 text-left active:opacity-80"
              aria-label={`${r.item.title}. ${r.label}, ${day}. Open details`}
            >
              <Poster path={r.item.poster} title={r.item.title} w={36} h={52} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[15px] font-medium">{r.item.title}</p>
                <div className="mt-0.5 flex items-center gap-2 text-xs text-dim">
                  <TypeTag anime={r.item.anime} type={r.item.type} />
                  <span className="truncate">{r.label}</span>
                  <span className="ml-auto shrink-0 text-faint">{day}</span>
                </div>
              </div>
            </button>
            <button
              type="button"
              onClick={() => {
                haptic();
                quickWatchKey(r.item, r.epKey);
              }}
              aria-label={markAction}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-line text-accent active:bg-raised"
            >
              <IconPlus />
            </button>
          </div>
        </SwipeRow>
      </li>
    );
  };

  const soonRow = (r: SoonRow) => (
    <li key={r.item.id} className="cv border-b border-line/60">
      <Button
        onClick={() => onOpen(r.item.id)}
        className="flex h-auto w-full items-center gap-3 rounded-none border-0 bg-transparent px-4 py-2.5 text-left font-normal text-inherit hover:bg-transparent active:bg-surface"
      >
        <Poster path={r.item.poster} title={r.item.title} w={36} h={52} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[15px] font-medium">{r.item.title}</p>
          <div className="mt-0.5 flex items-center gap-2 text-xs text-dim">
            <TypeTag anime={r.item.anime} type={r.item.type} />
            <span className="truncate">{r.label}</span>
          </div>
        </div>
        <span className="shrink-0 text-xs text-faint">{relDay(r.date, today)}</span>
      </Button>
    </li>
  );

  return (
    <div>
      <ScreenHeader title="Upcoming" sub="Releases for what you track" />
      {supported && !notif ? (
        <Button
          onClick={async () => setNotif(await setNotificationsEnabled(true))}
          className="mx-4 mb-3 mt-1 flex h-11 w-[calc(100%-2rem)] items-center justify-between gap-0 rounded-xl border-0 bg-surface px-4 font-normal text-dim hover:bg-surface active:bg-raised"
        >
          Turn on release alerts <span className="text-accent">Enable</span>
        </Button>
      ) : null}

      {fresh.length ? (
        <section>
          <SectionHeading as="h2" tone="accent" className="px-4 pb-1 pt-3">New to watch</SectionHeading>
          <ul>{fresh.map(freshRow)}</ul>
        </section>
      ) : null}

      {groups.map((g) => (
        <section key={g.date}>
          <SectionHeading as="h2" className="px-4 pb-1 pt-4">{relDay(g.date, today)}</SectionHeading>
          <ul>{g.rows.map(soonRow)}</ul>
        </section>
      ))}

      {fresh.length ? (
        <p className="px-6 py-6 text-center text-[11px] text-faint">Swipe → to mark watched · ← to undo</p>
      ) : null}

      {!fresh.length && !groups.length ? (
        <Empty title="Nothing scheduled" hint="Episodes and movie releases for titles in Watching or Planned will show up here." />
      ) : null}
    </div>
  );
}
