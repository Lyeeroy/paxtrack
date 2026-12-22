"use client";

import { useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import {
  createFolder,
  getActiveFolderId,
  moveFolder,
  normalizeFolderName,
  removeFolder,
  renameFolder,
  restoreFolder,
  setActiveFolderId,
  useFolders,
} from "@/lib/folders";
import { clearItemsFolder, restoreItemsFolder } from "@/lib/store";
import { haptic, showToast } from "@/lib/toast";
import type { Folder, Item } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerSwipeHandle,
  DrawerTitle,
} from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import {
  Empty,
  IconCheck,
  IconClose,
  IconExpandDown,
  IconExpandUp,
  IconFolder,
  IconPencil,
  SectionHeading,
  SwipeRow,
} from "./ui";
import { SNAP_DRAWER_CONTENT_CLASS, useDrawerSnap } from "./useDrawerSnap";
import { useTapAgain } from "./useTapAgain";

const MAX_FOLDER_LEN = 40;

function FolderRow({
  folder,
  count,
  editing,
  reordering,
  isFirst,
  isLast,
  confirmingDelete,
  onStartEdit,
  onStopEdit,
  onRequestDelete,
  onCancelDelete,
}: {
  folder: Folder;
  count: number;
  editing: boolean;
  reordering: boolean;
  isFirst: boolean;
  isLast: boolean;
  confirmingDelete: boolean;
  onStartEdit: () => void;
  onStopEdit: () => void;
  onRequestDelete: () => void;
  onCancelDelete: () => void;
}) {
  const [draft, setDraft] = useState(folder.name);
  const editInputRef = useRef<HTMLInputElement | null>(null);

  const startEdit = () => {
    haptic(8);
    flushSync(() => {
      setDraft(folder.name);
      onStartEdit();
    });
    editInputRef.current?.focus();
    editInputRef.current?.select();
  };

  const commitRename = () => {
    const normalized = normalizeFolderName(draft);
    if (!normalized) {
      setDraft(folder.name);
      onStopEdit();
      return;
    }
    const res = renameFolder(folder.id, normalized);
    if (!res.ok) {
      if (res.reason === "duplicate") showToast("Folder already exists");
      setDraft(folder.name);
      onStopEdit();
      return;
    }
    haptic(8);
    onStopEdit();
  };

  if (editing) {
    return (
      <li className="flex items-center gap-2 border-b border-line/60 py-2 last:border-0">
        <label className="flex h-11 min-w-0 flex-1 items-center gap-2 overflow-hidden rounded-xl bg-raised px-3 focus-within:ring-1 focus-within:ring-accent/60">
          <IconFolder className="size-4 shrink-0 text-accent" />
          <Input
            ref={editInputRef}
            type="text"
            value={draft}
            maxLength={MAX_FOLDER_LEN}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                commitRename();
              } else if (e.key === "Escape") {
                e.stopPropagation();
                setDraft(folder.name);
                onStopEdit();
              }
            }}
            onBlur={commitRename}
            aria-label={`Rename ${folder.name}`}
            className="h-full min-w-0 flex-1 rounded-none border-0 bg-transparent px-0 py-0 text-[16px] text-fg outline-none placeholder:text-faint focus-visible:border-transparent focus-visible:ring-0 md:text-[16px] dark:bg-transparent"
          />
        </label>
        <Button
          variant="ghost"
          size="icon"
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={commitRename}
          aria-label="Save folder name"
          className="size-11 shrink-0 rounded-full text-accent hover:bg-transparent hover:text-accent active:bg-raised"
        >
          <IconCheck className="size-5" />
        </Button>
      </li>
    );
  }

  const countLabel = count === 0 ? "Empty" : `${count} ${count === 1 ? "title" : "titles"}`;

  if (reordering) {
    return (
      <li className="flex min-h-[52px] items-center gap-2 border-b border-line/60 py-1.5 last:border-0">
        <IconFolder className="size-4 shrink-0 text-dim" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[15px] font-medium text-fg">{folder.name}</p>
          <p className="text-xs text-dim">{countLabel}</p>
        </div>
        <Button
          variant="ghost"
          size="icon"
          type="button"
          disabled={isFirst}
          onClick={() => {
            haptic(8);
            moveFolder(folder.id, -1);
          }}
          aria-label={`Move ${folder.name} up`}
          className="size-11 shrink-0 rounded-full text-dim hover:bg-transparent hover:text-fg active:bg-raised disabled:opacity-30"
        >
          <IconExpandUp className="size-5" />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          type="button"
          disabled={isLast}
          onClick={() => {
            haptic(8);
            moveFolder(folder.id, 1);
          }}
          aria-label={`Move ${folder.name} down`}
          className="size-11 shrink-0 rounded-full text-dim hover:bg-transparent hover:text-fg active:bg-raised disabled:opacity-30"
        >
          <IconExpandDown className="size-5" />
        </Button>
      </li>
    );
  }

  return (
    <li className="border-b border-line/60 last:border-0">
      <SwipeRow
        contentClassName="bg-surface"
        leftTone="danger"
        onSwipeLeft={onRequestDelete}
        leftLabel={confirmingDelete ? "Confirm remove" : "Remove"}
      >
        <div className="flex min-h-[52px] items-center gap-1 py-1">
          {confirmingDelete ? (
            <>
              <Button
                variant="ghost"
                type="button"
                onClick={onCancelDelete}
                aria-label={`Cancel removing ${folder.name}`}
                className="flex h-auto min-h-[44px] min-w-0 flex-1 items-center justify-start gap-3 rounded-none px-0 py-1.5 text-left font-normal hover:bg-transparent active:opacity-80"
              >
                <IconFolder className="size-4 shrink-0 text-danger" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-medium leading-snug text-fg">
                    {folder.name}
                  </span>
                  <span role="status" className="block text-xs text-danger">
                    {count > 0
                      ? `${count} ${count === 1 ? "title" : "titles"} move to Library`
                      : "Tap again to remove"}
                  </span>
                </span>
              </Button>
              <Button
                variant="ghost"
                type="button"
                onClick={onRequestDelete}
                aria-label={`Tap again to remove ${folder.name}`}
                className="h-11 shrink-0 rounded-full bg-danger/15 px-3.5 text-[13px] font-medium text-danger hover:bg-danger/15 hover:text-danger active:bg-danger/25"
              >
                Tap again
              </Button>
            </>
          ) : (
            <>
              <Button
                variant="ghost"
                type="button"
                onClick={startEdit}
                aria-label={`Rename ${folder.name}, ${countLabel}`}
                className="flex h-auto min-h-[44px] min-w-0 flex-1 items-center justify-start gap-3 rounded-none px-0 py-1.5 text-left font-normal hover:bg-transparent active:opacity-80"
              >
                <IconFolder className="size-4 shrink-0 text-dim" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-medium leading-snug text-fg">
                    {folder.name}
                  </span>
                  <span className="block text-xs text-dim">{countLabel}</span>
                </span>
              </Button>
              <Button
                variant="ghost"
                size="icon"
                type="button"
                onClick={startEdit}
                aria-label={`Edit ${folder.name}`}
                className="size-11 shrink-0 rounded-full text-dim hover:bg-transparent hover:text-fg active:bg-raised"
              >
                <IconPencil className="size-4" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                type="button"
                onClick={onRequestDelete}
                aria-label={`Remove ${folder.name}`}
                className="size-11 shrink-0 rounded-full text-faint hover:bg-transparent hover:text-danger active:bg-raised active:text-danger"
              >
                <IconClose className="size-4" />
              </Button>
            </>
          )}
        </div>
      </SwipeRow>
    </li>
  );
}

/**
 * Folder management drawer opened from Library's folder icon or PullDownToOpen.
 * Handles creating, renaming, reordering, and deleting folders across all statuses.
 */
export default function FolderDrawer({
  open,
  onClose,
  items,
}: {
  open: boolean;
  onClose: () => void;
  items: readonly Item[];
}) {
  const folders = useFolders();
  const [newName, setNewName] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [reordering, setReordering] = useState(false);
  const [prevOpen, setPrevOpen] = useState(open);
  const { armed: confirmDeleteId, arm: armDelete, disarm: disarmDelete } = useTapAgain<string>();

  const resetLocalState = () => {
    setNewName("");
    setEditingId(null);
    setReordering(false);
  };

  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open) resetLocalState();
  }

  const { expanded, setExpanded, drawerPopupRef, onFocusCapture, drawerProps } = useDrawerSnap({
    open,
    onClose: () => {
      disarmDelete();
      onClose();
    },
    onReopen: () => {
      resetLocalState();
      disarmDelete();
    },
  });

  const folderCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const f of folders) counts[f.id] = 0;
    for (const item of items) {
      if (item.folderId && item.folderId in counts) counts[item.folderId]++;
    }
    return counts;
  }, [folders, items]);

  const isReordering = reordering && folders.length > 1;
  const canCreate = normalizeFolderName(newName).length > 0;

  const handleCreate = () => {
    disarmDelete();
    const res = createFolder(newName);
    if (!res.ok) {
      if (res.reason === "duplicate") showToast("Folder already exists");
      return;
    }
    haptic(8);
    setNewName("");
  };

  const handleDelete = (folder: Folder) => {
    const wasActive = getActiveFolderId() === folder.id;
    const removed = removeFolder(folder.id);
    if (!removed) return;
    const affected = clearItemsFolder(folder.id);
    if (editingId === folder.id) setEditingId(null);
    haptic(8);
    showToast(`Removed "${folder.name}"`, () => {
      restoreFolder(removed.folder, removed.index);
      restoreItemsFolder(affected, removed.folder.id);
      if (wasActive) setActiveFolderId(removed.folder.id);
    });
  };

  const handleRequestDelete = (folder: Folder) => {
    setEditingId(null);
    if (confirmDeleteId !== folder.id) {
      haptic(8);
      armDelete(folder.id);
      return;
    }
    disarmDelete();
    handleDelete(folder);
  };

  return (
    <Drawer {...drawerProps}>
      <DrawerContent
        ref={drawerPopupRef}
        onFocusCapture={onFocusCapture}
        className={SNAP_DRAWER_CONTENT_CLASS}
      >
        <div className="pointer-events-auto absolute inset-x-0 top-0 z-10 rounded-t-[inherit] bg-surface">
          <DrawerSwipeHandle />
          <DrawerHeader className="relative px-4 pt-2.5 pb-3 text-left group-data-[swipe-axis=y]/drawer-popup:text-left">
            <div className="w-full min-w-0 flex-1 pr-24">
              <div className="flex min-w-0 items-center gap-2">
                <DrawerTitle className="truncate text-[16px] font-semibold leading-tight text-fg">
                  Folders
                </DrawerTitle>
                {folders.length > 0 ? (
                  <Badge
                    variant="secondary"
                    className="h-5 shrink-0 rounded-full px-1.5 text-[11px] tabular-nums text-accent"
                  >
                    {folders.length}
                  </Badge>
                ) : null}
              </div>
              <DrawerDescription className="mt-0.5 truncate text-xs text-dim">
                {folders.length
                  ? isReordering
                    ? "Move folders to change pill order"
                    : "Tap a folder to rename · swipe left to remove"
                  : "Organize the media into folders"}
              </DrawerDescription>
            </div>
            <Button
              variant="ghost"
              size="icon"
              type="button"
              onClick={() => setExpanded(!expanded)}
              aria-label={expanded ? "Collapse folders" : "Expand folders"}
              className="absolute right-14 top-2 size-11 rounded-full text-dim hover:bg-transparent hover:text-fg active:bg-raised"
            >
              {expanded ? <IconExpandDown className="size-5" /> : <IconExpandUp className="size-5" />}
            </Button>
            <DrawerClose
              aria-label="Close"
              className="absolute right-2 top-2 flex size-11 items-center justify-center rounded-full text-dim active:bg-raised hover:text-fg"
            >
              <IconClose className="size-5" />
            </DrawerClose>
          </DrawerHeader>
        </div>

        <div className={`no-scrollbar flex min-h-0 flex-1 flex-col gap-3 overscroll-contain px-4 pt-[76px] pb-[calc(var(--app-bottom-inset,env(safe-area-inset-bottom))+24px)] scroll-pt-[76px] ${expanded ? "overflow-y-auto" : "overflow-y-hidden"}`}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleCreate();
            }}
            className="flex items-center gap-2"
          >
            <label className="flex h-11 min-w-0 flex-1 items-center gap-2 overflow-hidden rounded-xl bg-raised px-3 focus-within:ring-1 focus-within:ring-accent/60">
              <IconFolder className="size-4 shrink-0 text-dim" />
              <Input
                type="text"
                value={newName}
                maxLength={MAX_FOLDER_LEN}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="New folder name"
                aria-label="New folder name"
                enterKeyHint="done"
                className="h-full min-w-0 flex-1 rounded-none border-0 bg-transparent px-0 py-0 text-[16px] text-fg outline-none placeholder:text-faint focus-visible:border-transparent focus-visible:ring-0 md:text-[16px] dark:bg-transparent"
              />
              {newName ? (
                <Button
                  variant="ghost"
                  size="icon"
                  type="button"
                  onClick={() => setNewName("")}
                  aria-label="Clear folder name"
                  className="-mr-2 size-9 shrink-0 rounded-full text-dim hover:bg-transparent hover:text-fg active:bg-surface"
                >
                  <IconClose className="size-4" />
                </Button>
              ) : null}
            </label>
            <Button
              type="submit"
              disabled={!canCreate}
              className={cn(
                "h-11 shrink-0 rounded-xl px-4 text-[13px] font-semibold active:opacity-80 disabled:opacity-100",
                canCreate
                  ? "bg-accent text-black hover:bg-accent hover:text-black"
                  : "bg-raised font-normal text-faint hover:bg-raised hover:text-faint",
              )}
            >
              Add
            </Button>
          </form>

          {folders.length ? (
            <section className="pt-1">
              <div className="flex items-center justify-between gap-2 pb-1">
                <SectionHeading>Your folders</SectionHeading>
                {folders.length > 1 ? (
                  <Button
                    variant="ghost"
                    type="button"
                    onClick={() => {
                      haptic(8);
                      disarmDelete();
                      setEditingId(null);
                      setReordering((v) => !v);
                    }}
                    aria-pressed={isReordering}
                    className={cn(
                      "h-8 rounded-full px-3 text-xs font-medium",
                      isReordering
                        ? "bg-fg text-black hover:bg-fg hover:text-black"
                        : "border border-line bg-raised text-dim hover:bg-raised hover:text-fg",
                    )}
                  >
                    {isReordering ? "Done" : "Reorder"}
                  </Button>
                ) : null}
              </div>
              <ul>
                {folders.map((folder, index) => (
                  <FolderRow
                    key={folder.id}
                    folder={folder}
                    count={folderCounts[folder.id] ?? 0}
                    editing={editingId === folder.id}
                    reordering={isReordering}
                    isFirst={index === 0}
                    isLast={index === folders.length - 1}
                    confirmingDelete={open && confirmDeleteId === folder.id}
                    onStartEdit={() => {
                      disarmDelete();
                      setReordering(false);
                      setEditingId(folder.id);
                    }}
                    onStopEdit={() => setEditingId(null)}
                    onRequestDelete={() => handleRequestDelete(folder)}
                    onCancelDelete={disarmDelete}
                  />
                ))}
              </ul>
            </section>
          ) : (
            <Empty
              className="px-0 py-6"
              icon={<IconFolder className="size-5 text-faint" />}
              title="No folders yet"
              hint="Create a folder to add an extra layer across Watching, Planned, Done and Dropped."
            />
          )}
        </div>
      </DrawerContent>
    </Drawer>
  );
}
