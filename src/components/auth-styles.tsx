import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

// The auth forms share every input style except height (Settings h-10, reset
// page h-11) and the placeholder tone on the Settings form.
const inputTail =
  "w-full rounded-xl border-0 bg-raised px-3 py-0 text-[16px] text-fg outline-none focus:ring-1 focus:ring-accent/60 focus-visible:border-transparent focus-visible:ring-1 focus-visible:ring-accent/60 md:text-[16px] dark:bg-raised";

export const INPUT_CLASS_H10 = `mt-1.5 h-10 placeholder:text-faint ${inputTail}`;
export const INPUT_CLASS_H11 = `mt-1.5 h-11 ${inputTail}`;

/** The one "Back to Tracker" link used by the auth error and reset pages. */
export function AuthHomeLink({ className, hoverClass = "hover:bg-accent-hover" }: { className?: string; hoverClass?: string }) {
  return (
    <Link
      href="/"
      className={cn(
        buttonVariants(),
        "inline-flex h-11 items-center justify-center rounded-full bg-accent px-6 text-sm font-bold text-black",
        hoverClass,
        "active:opacity-80",
        className,
      )}
    >
      Back to Tracker
    </Link>
  );
}

/** Returns the error message to show, or null when the password pair is valid. */
export function validatePassword(
  pw: string,
  confirm: string,
  messages: { short?: string; mismatch?: string } = {},
): string | null {
  if (pw.length < 8) return messages.short ?? "Use at least 8 characters.";
  if (pw !== confirm) return messages.mismatch ?? "Passwords don't match.";
  return null;
}
