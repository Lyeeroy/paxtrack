import { haptic, showToast } from "./toast";

/** Copy text to the clipboard with a fallback for contexts without navigator.clipboard. */
export async function copyText(text: string, success: string, failure: string): Promise<void> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
    } else {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      ta.remove();
      if (!ok) throw new Error("copy failed");
    }
    showToast(success);
    haptic(8);
  } catch {
    showToast(failure);
  }
}
