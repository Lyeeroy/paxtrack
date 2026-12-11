import { flatEps, formatEpKey, statsFor } from "./episodes";
import { getSnapshot, setStatus, toggleEpisode } from "./store";
import { showToast } from "./toast";
import type { EpData, Item, Status } from "./types";

function restoreStatusAfterUndo(id: string, prevStatus: Status) {
  const after = getSnapshot().items.find((i) => i.id === id);
  if (!after || after.status === prevStatus) return;
  if (prevStatus === "planned" && Object.keys(after.watched).length > 0) return;
  setStatus(id, prevStatus);
}

export function quickWatchKey(item: Item, key: string) {
  if (item.watched[key]) return;
  const prevStatus = item.status;
  const label = key === "m" ? "Watched" : `${formatEpKey(key)} watched`;
  toggleEpisode(item.id, key);
  showToast(`${item.title} · ${label}`, () => {
    toggleEpisode(item.id, key);
    restoreStatusAfterUndo(item.id, prevStatus);
  });
}

export function quickWatch(item: Item, data: EpData | undefined) {
  const st = statsFor(item, data);
  const key = item.type === "movie" ? (item.watched.m || !st.aired ? null : "m") : st.next?.key;
  if (!key) {
    showToast(item.type === "movie" ? "Nothing to mark" : st.upcoming ? "You're all caught up" : "No new episodes");
    return;
  }
  quickWatchKey(item, key);
}

export function quickUnwatch(item: Item, data: EpData | undefined) {
  let key: string | null = null;
  if (item.type === "movie") key = item.watched.m ? "m" : null;
  else {
    const eps = flatEps(data);
    for (let i = eps.length - 1; i >= 0; i--) {
      if (item.watched[eps[i].key]) {
        key = eps[i].key;
        break;
      }
    }
  }
  if (!key) {
    showToast("Nothing to undo");
    return;
  }
  const k = key;
  const prevStatus = item.status;
  toggleEpisode(item.id, k);
  showToast(`${item.title} · ${k === "m" ? "Unwatched" : "Removed " + formatEpKey(k)}`, () => {
    toggleEpisode(item.id, k);
    restoreStatusAfterUndo(item.id, prevStatus);
  });
}
