import type { Status } from "@/lib/types";

/** The four library statuses, in display order, with their UI labels. */
export const STATUS_OPTIONS: { id: Status; label: string }[] = [
  { id: "watching", label: "Watching" },
  { id: "planned", label: "Planned" },
  { id: "completed", label: "Done" },
  { id: "dropped", label: "Dropped" },
];
