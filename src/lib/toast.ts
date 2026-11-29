import { toast } from "@/components/ui/toast";

export interface Toast {
  id: number;
  msg: string;
  undo?: () => void;
}

let activeId: string | null = null;

export function showToast(msg: string, undo?: () => void) {
  if (activeId !== null) toast.close(activeId);
  activeId = toast.add({
    title: msg,
    timeout: 4000,
    priority: "low",
    actionProps: undo
      ? {
          children: "Undo",
          className: "h-9 shrink-0 rounded-full px-3 text-[13px] font-medium text-accent",
          onClick: () => {
            undo();
            dismissToast();
          },
        }
      : undefined,
  });
}

export function dismissToast() {
  if (activeId !== null) {
    toast.close(activeId);
    activeId = null;
  }
}

export function haptic(ms = 10) {
  try {
    navigator.vibrate?.(ms);
  } catch {
    /* ignore */
  }
}
