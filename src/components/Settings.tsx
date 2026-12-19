"use client";

import { Children, Fragment, isValidElement, useRef, useState } from "react";
import { useAuth } from "@/lib/auth";
import { parseBackup } from "@/lib/backup";
import { importFolders } from "@/lib/folders";
import {
  LIBRARY_EPISODE_DISPLAY_OPTIONS,
  LIBRARY_SORT_OPTIONS,
  setLibraryEpisodeDisplay,
  setLibrarySort,
  useLibraryPrefs,
  type LibrarySort,
} from "@/lib/library-prefs";
import { setNotificationsEnabled } from "@/lib/notify";
import { createBackup, importBackup, planBackupMerge, type MergePlan } from "@/lib/store";
import { useSyncState, type SyncState } from "@/lib/sync";
import { haptic, showToast } from "@/lib/toast";
import type { EpData, Folder, Item } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { Switch } from "@/components/ui/switch";
import CloudSync from "./CloudSync";
import { FilterToggle } from "./FilterControls";
import { useNotificationSettings } from "./useNotificationSettings";
import { IconCopy, IconDownload, IconUpload, ScreenHeader, SectionHeading } from "./ui";

/** Short current-value summary beside the row label, matching the design. */
const SORT_VALUE: Record<LibrarySort, string> = {
  smart: "Backlog first",
  recent: "Recent first",
  added: "Newest added",
  title: "A–Z",
};

/** One compact tile per gesture; the glyph chip carries the swipe direction. */
const GESTURES: readonly { glyph: string; tone: string; label: string }[] = [
  { glyph: "→", tone: "text-accent", label: "Watch next ep" },
  { glyph: "←", tone: "text-warn", label: "Undo episode" },
  { glyph: "→", tone: "text-fg", label: "Catch up to ep" },
  { glyph: "⇄", tone: "text-fg", label: "Switch tabs" },
  { glyph: "←", tone: "text-fg", label: "Back from detail" },
];

interface PendingBackup {
  items: Item[];
  eps: EpData[];
  folders: Folder[];
  plan: MergePlan;
}

function syncPillLabel(sync: SyncState): string {
  switch (sync.status) {
    case "syncing":
      return "Syncing…";
    case "offline":
      return "Offline";
    case "error":
      return "Sync failed";
    case "unconfigured":
      return "No cloud";
    default:
      return sync.at
        ? `Synced ${new Date(sync.at).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}`
        : "Not synced";
  }
}

function SyncPill() {
  const auth = useAuth();
  const sync = useSyncState();
  if (!auth.ready || !auth.user) return null;
  const tone =
    sync.status === "error"
      ? "bg-danger"
      : sync.status === "offline"
        ? "bg-warn"
        : sync.status === "syncing"
          ? "bg-accent"
          : sync.at
            ? "bg-accent"
            : "bg-faint";
  return (
    <span className="mt-1 inline-flex min-w-0 shrink items-center gap-1.5 rounded-full border border-line bg-surface px-2.5 py-1 text-[11px] font-medium text-dim">
      <span aria-hidden="true" className={cn("size-1.5 shrink-0 rounded-full", tone)} />
      <span aria-live="polite" className="truncate">
        {syncPillLabel(sync)}
      </span>
    </span>
  );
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

/** Shared tile look for the Data grid and its Import row. */
const dataTile =
  "flex items-center justify-between gap-2 rounded-2xl bg-surface px-3.5 py-3 text-left active:bg-raised";

export default function Settings() {
  const { notif, setNotif, supported } = useNotificationSettings();
  const { sort, episodeDisplay } = useLibraryPrefs();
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
    <div className="pb-8">
      <ScreenHeader title="Settings" right={<SyncPill />} />

      <CloudSync />

      <Section title="Preferences">
        <div className="px-4 py-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[15px]">Sort order</p>
            <span className="text-xs text-dim">{SORT_VALUE[sort]}</span>
          </div>
          <div className="mt-2">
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
        <div className="flex items-center justify-between gap-3 px-4 py-3">
          <div className="min-w-0">
            <p className="text-[15px]">Card label</p>
            <p className="mt-0.5 text-xs text-dim">Episode badge on cards</p>
          </div>
          <FilterToggle
            label="Library card episode label"
            value={episodeDisplay}
            options={LIBRARY_EPISODE_DISPLAY_OPTIONS}
            onChange={(next) => {
              haptic(8);
              setLibraryEpisodeDisplay(next);
            }}
            inline
          />
        </div>
        <div className="flex items-center justify-between gap-3 px-4 py-3">
          <div className="min-w-0">
            <p className="text-[15px]">Release alerts</p>
            <p className="mt-0.5 text-xs text-dim">
              {supported
                ? "Notify on release day"
                : "Not supported in this browser. On iPhone, add to Home Screen first."}
            </p>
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

      <section className="px-4 pt-5">
        <SectionHeading as="h2" className="pb-2">Data</SectionHeading>
        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={downloadBackup} className={dataTile}>
            <span className="min-w-0">
              <span className="block text-[14px] font-medium text-fg">Export</span>
              <span className="block text-[11px] text-dim">JSON backup</span>
            </span>
            <IconDownload className="size-4 shrink-0 text-dim" />
          </button>
          <button type="button" onClick={() => void copyBackup()} className={dataTile}>
            <span className="min-w-0">
              <span className="block text-[14px] font-medium text-fg">Copy</span>
              <span className="block text-[11px] text-dim">To clipboard</span>
            </span>
            <IconCopy className="size-4 shrink-0 text-dim" />
          </button>
        </div>
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          className={cn(dataTile, "mt-2 w-full")}
        >
          <span className="min-w-0">
            <span className="block text-[14px] font-medium text-fg">Import</span>
            <span className="block text-[11px] text-dim">Restore JSON</span>
          </span>
          <IconUpload className="size-4 shrink-0 text-dim" />
        </button>
        <input ref={fileRef} type="file" accept="application/json,.json" onChange={(e) => void importData(e)} className="hidden" aria-label="Choose a backup JSON file" />
        {pending ? (
          <div role="group" aria-label="Confirm backup restore" className="mt-2 rounded-2xl bg-surface p-4">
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
                className="h-10 flex-1 rounded-full bg-fg text-sm font-medium text-black hover:bg-fg active:opacity-80"
              >
                Restore
              </Button>
            </div>
          </div>
        ) : null}
      </section>

      <section className="px-4 pt-5">
        <SectionHeading as="h2" className="pb-2">Gestures</SectionHeading>
        <div className="grid grid-cols-2 gap-1.5">
          {GESTURES.map((g) => (
            <div key={g.label} className="flex items-center gap-2 rounded-xl bg-surface px-3 py-2.5">
              <span
                aria-hidden="true"
                className={cn(
                  "flex size-6 shrink-0 items-center justify-center rounded-md bg-raised text-xs font-semibold",
                  g.tone,
                )}
              >
                {g.glyph}
              </span>
              <span className="text-xs text-dim">{g.label}</span>
            </div>
          ))}
        </div>
      </section>

      <p className="px-6 pt-6 text-center text-[11px] leading-relaxed text-dim">
        Offline-first · Metadata from TMDB (not endorsed).
      </p>
    </div>
  );
}
