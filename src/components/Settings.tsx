"use client";

import { Children, Fragment, isValidElement, useRef, useState } from "react";
import { parseBackup } from "@/lib/backup";
import { importFolders } from "@/lib/folders";
import {
  LIBRARY_EPISODE_DISPLAY_OPTIONS,
  LIBRARY_SORT_OPTIONS,
  setLibraryEpisodeDisplay,
  setLibrarySort,
  setUpNextBar,
  useLibraryPrefs,
  type LibraryEpisodeDisplay,
  type LibrarySort,
} from "@/lib/library-prefs";
import { setNotificationsEnabled } from "@/lib/notify";
import { createBackup, importBackup, planBackupMerge, type MergePlan } from "@/lib/store";
import { haptic, showToast } from "@/lib/toast";
import type { EpData, Folder, Item } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { Switch } from "@/components/ui/switch";
import CloudSync from "./CloudSync";
import { FilterToggle } from "./FilterControls";
import { useNotificationSettings } from "./useNotificationSettings";
import { IconCopy, IconDownload, IconUpload, ScreenHeader, SectionHeading } from "./ui";

const SORT_HINT: Record<LibrarySort, string> = {
  smart: "Unwatched backlog first, then recent activity.",
  recent: "Most recently watched or added first.",
  added: "Most recently added to your library first.",
  title: "Alphabetical order by title.",
};

const EPISODE_DISPLAY_HINT: Record<LibraryEpisodeDisplay, string> = {
  next: "Show the next unwatched episode on library cards.",
  last: "Show the last watched episode on library cards.",
};

interface PendingBackup {
  items: Item[];
  eps: EpData[];
  folders: Folder[];
  plan: MergePlan;
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  // Keep visually hidden children (like the Data section's file input) mounted
  // in the DOM, while drawing separators only between visible rows.
  const all = Children.toArray(children).filter(isValidElement);
  const isHidden = (child: React.ReactElement) => {
    const className = (child.props as { className?: unknown }).className;
    return typeof className === "string" && className.split(/\s+/).includes("hidden");
  };
  const rows = all.filter((child) => !isHidden(child));
  const hidden = all.filter(isHidden);
  return (
    <section className="px-4 pt-5">
      <SectionHeading as="h2" className="pb-2">{title}</SectionHeading>
      <div className="overflow-hidden rounded-2xl bg-surface">
        {rows.map((row, i) => (
          <Fragment key={row.key}>
            {i > 0 ? <Separator className="bg-line/70" /> : null}
            {row}
          </Fragment>
        ))}
        {hidden}
      </div>
    </section>
  );
}

export default function Settings() {
  const { notif, setNotif, supported } = useNotificationSettings();
  const { sort, episodeDisplay, upNextBar } = useLibraryPrefs();
  const [pending, setPending] = useState<PendingBackup | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const backupJson = () => JSON.stringify(createBackup(), null, 2);

  const downloadBackup = () => {
    const blob = new Blob([backupJson()], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "tracker-backup.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };

  const copyBackup = async () => {
    const json = backupJson();
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(json);
      } else {
        // Clipboard API is unavailable on insecure origins; fall back to a
        // temporary textarea so Copy still works there.
        const ta = document.createElement("textarea");
        ta.value = json;
        ta.setAttribute("readonly", "");
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand("copy");
        ta.remove();
        if (!ok) throw new Error("copy failed");
      }
      showToast("Backup JSON copied");
    } catch {
      showToast("Couldn't copy — use Download instead");
    }
  };

  const importData = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const { items, eps, folders } = parseBackup(await file.text());
      if (!items.length && !folders.length) {
        showToast("Backup has no titles");
        return;
      }
      setPending({ items, eps, folders, plan: planBackupMerge(items) });
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Couldn't read that backup");
    }
  };

  const confirmImport = async () => {
    if (!pending) return;
    try {
      const addedFolders = importFolders(pending.folders);
      const { added, replaced, eps } = await importBackup(pending.items, pending.eps);
      const restored = [
        added ? `${added} added` : null,
        replaced ? `${replaced} replaced` : null,
        eps ? `${eps} episode list${eps === 1 ? "" : "s"}` : null,
        addedFolders ? `${addedFolders} folder${addedFolders === 1 ? "" : "s"}` : null,
      ].filter(Boolean);
      showToast(restored.length ? `Restored: ${restored.join(", ")}` : "Nothing to restore");
      setPending(null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Couldn't restore that backup");
    }
  };

  return (
    <div className="bg-gradient-to-b from-emerald-950/60 via-transparent to-transparent bg-[length:100%_280px] bg-no-repeat pb-8">
      <ScreenHeader title="Settings" />

      <CloudSync />

      <Section title="Library">
        <div className="px-4 py-3.5">
          <p className="text-[15px]">Sort order</p>
          <p className="mt-0.5 text-xs text-dim">{SORT_HINT[sort]}</p>
          <div className="mt-2.5">
            <FilterToggle
              label="Library sort order"
              value={sort}
              options={LIBRARY_SORT_OPTIONS}
              onChange={(next) => {
                haptic(8);
                setLibrarySort(next);
              }}
            />
          </div>
        </div>
        <div className="px-4 py-3.5">
          <p className="text-[15px]">Card label</p>
          <p className="mt-0.5 text-xs text-dim">{EPISODE_DISPLAY_HINT[episodeDisplay]}</p>
          <div className="mt-2.5">
            <FilterToggle
              label="Library card episode label"
              value={episodeDisplay}
              options={LIBRARY_EPISODE_DISPLAY_OPTIONS}
              onChange={(next) => {
                haptic(8);
                setLibraryEpisodeDisplay(next);
              }}
            />
          </div>
        </div>
        <div className="flex items-center justify-between px-4 py-3.5">
          <div>
            <p className="text-[15px]">Up Next bar</p>
            <p className="mt-0.5 text-xs text-dim">Floating bar above the bottom nav with your next episode.</p>
          </div>
          <Switch
            checked={upNextBar}
            aria-checked={upNextBar}
            aria-label="Up Next bar"
            onClick={() => {
              haptic(8);
              setUpNextBar(!upNextBar);
            }}
          />
        </div>
      </Section>

      <Section title="Alerts">
        <div className="flex items-center justify-between px-4 py-3.5">
          <div>
            <p className="text-[15px]">Release notifications</p>
            <p className="mt-0.5 text-xs text-dim">{supported ? "Episodes and movies you track, on release day." : "Not supported in this browser. On iPhone, add to Home Screen first."}</p>
          </div>
          <Switch
            checked={notif}
            aria-checked={notif}
            aria-label="Release notifications"
            disabled={!supported}
            onClick={async () => setNotif(await setNotificationsEnabled(!notif))}
          />
        </div>
      </Section>

      <Section title="Data">
        <div className="flex items-center justify-between gap-3 px-4 py-3.5">
          <span className="text-[15px]">Export backup (JSON)</span>
          <div className="flex shrink-0 items-center gap-1">
            {/* -my-2 cancels the buttons' vertical padding so this row matches the Import row's height. */}
            <Button
              type="button"
              onClick={downloadBackup}
              aria-label="Download backup JSON"
              title="Download JSON"
              className="-my-2 h-auto gap-0 border-0 bg-transparent p-2 text-dim hover:bg-transparent active:bg-raised"
            >
              <IconDownload className="size-5" data-icon="inline-start" />
            </Button>
            <Button
              type="button"
              onClick={() => void copyBackup()}
              aria-label="Copy backup JSON"
              title="Copy JSON"
              className="-my-2 h-auto gap-0 border-0 bg-transparent p-2 text-dim hover:bg-transparent active:bg-raised"
            >
              <IconCopy className="size-5" data-icon="inline-start" />
            </Button>
          </div>
        </div>
        <Button
          type="button"
          onClick={() => fileRef.current?.click()}
          className="flex h-auto w-full items-center justify-between gap-0 rounded-none border-0 bg-transparent px-4 py-3.5 text-left font-normal text-inherit has-data-[icon=inline-end]:pr-4 hover:bg-transparent active:bg-raised"
        >
          <span className="text-[15px]">Import backup (JSON)</span>
          <IconUpload className="size-5 shrink-0 text-dim" data-icon="inline-end" />
        </Button>
        <input ref={fileRef} type="file" accept="application/json,.json" onChange={(e) => void importData(e)} className="hidden" aria-label="Choose a backup JSON file" />
        {pending ? (
          <div role="group" aria-label="Confirm backup restore" className="px-4 py-3.5">
            <p className="text-[15px]">Restore this backup?</p>
            <p className="mt-1 text-xs leading-relaxed text-dim">
              {pending.plan.add} new · {pending.plan.replace} replaced · {pending.plan.keep} kept. The version with more watched episodes wins; ties go to the backup. Restored titles will sync to your other devices.
            </p>
            <div className="mt-3 flex gap-2">
              <Button
                type="button"
                onClick={() => setPending(null)}
                className="h-10 flex-1 rounded-full border border-line bg-transparent font-normal text-dim hover:bg-transparent active:bg-raised"
              >
                Cancel
              </Button>
              <Button
                type="button"
                onClick={() => void confirmImport()}
                className="h-11 flex-1 rounded-full bg-accent text-sm font-bold text-black hover:bg-accent-hover active:opacity-80"
              >
                Restore
              </Button>
            </div>
          </div>
        ) : null}
      </Section>

      <Section title="Gestures">
        <ul className="flex flex-col gap-1.5 px-4 py-3.5 text-[13px] text-dim">
          <li>Swipe a title → mark next episode watched</li>
          <li>Swipe a title ← undo last episode</li>
          <li>Swipe an episode → mark everything up to it</li>
          <li>Swipe the screen ←/→ to switch tabs</li>
          <li>Swipe from the left edge to go back</li>
        </ul>
      </Section>

      <p className="px-6 pt-8 text-center text-[11px] leading-relaxed text-faint">
        Works offline · data stays on your device first.
        <br />
        Metadata from TMDB. This product is not endorsed by TMDB.
      </p>
    </div>
  );
}
