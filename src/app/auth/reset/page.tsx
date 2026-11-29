"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ScreenHeader } from "@/components/ui";
import { cn } from "@/lib/utils";
import { isEmailAuth } from "@/lib/auth-config";
import { describeAuthError, initAuth, updatePassword, useAuth } from "@/lib/auth";
import { showToast } from "@/lib/toast";

const inputClass =
  "mt-1.5 h-11 w-full rounded-lg border-0 bg-black px-3 py-0 text-[16px] outline-none focus:ring-1 focus:ring-accent/60 focus-visible:border-transparent focus-visible:ring-1 focus-visible:ring-accent/60 md:text-[16px] dark:bg-black";

export default function ResetPassword() {
  const auth = useAuth();
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void initAuth();
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password.length < 8) {
      setError("Use at least 8 characters.");
      return;
    }
    if (password !== confirm) {
      setError("Passwords don't match.");
      return;
    }
    setBusy(true);
    try {
      await updatePassword(password);
      showToast("Password updated");
      router.push("/");
    } catch (err) {
      setError(describeAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="mx-auto min-h-dvh max-w-xl pb-10">
      <ScreenHeader title="New password" sub={auth.user?.email ?? "Choose a new password for your account"} />

      {!auth.ready ? (
        <p className="px-6 py-12 text-center text-sm text-dim">Checking your link…</p>
      ) : !auth.configured ? (
        <div className="px-6 py-12 text-center">
          <p className="text-sm text-dim">Cloud sync isn&apos;t configured for this deployment.</p>
          <Link
            href="/"
            className={cn(
              buttonVariants(),
              "mt-6 inline-flex h-11 items-center rounded-full bg-fg px-6 text-sm font-medium text-black hover:bg-fg/90",
            )}
          >
            Back to Tracker
          </Link>
        </div>
      ) : !isEmailAuth ? (
        <div className="px-6 py-12 text-center">
          <p className="text-sm text-dim">Password reset is only available when email sign-in is enabled.</p>
          <p className="mt-2 text-xs text-faint">This deployment uses username sign-in, so there is no email to send a reset link to.</p>
          <Link
            href="/"
            className={cn(
              buttonVariants(),
              "mt-6 inline-flex h-11 items-center rounded-full bg-fg px-6 text-sm font-medium text-black hover:bg-fg/90",
            )}
          >
            Back to Tracker
          </Link>
        </div>
      ) : !auth.user ? (
        <div className="px-6 py-12 text-center">
          <p className="text-sm text-dim">This reset link is invalid or has expired.</p>
          <p className="mt-2 text-xs text-faint">Open Settings in the app and request a new password reset email.</p>
          <Link
            href="/"
            className={cn(
              buttonVariants(),
              "mt-6 inline-flex h-11 items-center rounded-full bg-fg px-6 text-sm font-medium text-black hover:bg-fg/90",
            )}
          >
            Back to Tracker
          </Link>
        </div>
      ) : (
        <Card className="mx-4 mt-4 gap-0 rounded-2xl bg-surface py-0 ring-0">
          <CardContent className="p-4">
            <form onSubmit={submit} className="flex flex-col gap-4">
              <Field className="gap-0">
                <FieldLabel htmlFor="new-password" className="block w-full text-xs font-normal leading-normal text-dim">
                  New password
                </FieldLabel>
                <Input
                  id="new-password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="new-password"
                  minLength={8}
                  required
                  className={inputClass}
                />
              </Field>
              <Field className="gap-0">
                <FieldLabel htmlFor="confirm-password" className="block w-full text-xs font-normal leading-normal text-dim">
                  Confirm new password
                </FieldLabel>
                <Input
                  id="confirm-password"
                  type="password"
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                  autoComplete="new-password"
                  minLength={8}
                  required
                  className={inputClass}
                />
              </Field>
              {error ? (
                <Alert className="rounded-none border-0 bg-transparent p-0 text-xs leading-relaxed text-warn">
                  <AlertDescription className="text-xs leading-relaxed text-warn">{error}</AlertDescription>
                </Alert>
              ) : null}
              <Button
                type="submit"
                disabled={busy}
                className="h-11 w-full rounded-full bg-fg text-sm font-medium text-black hover:bg-fg/90 active:opacity-80 disabled:opacity-50"
              >
                {busy ? "Saving…" : "Save new password"}
              </Button>
            </form>
          </CardContent>
        </Card>
      )}
    </main>
  );
}
