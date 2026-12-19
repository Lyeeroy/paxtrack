"use client";

import { useState } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { isEmailAuth, normalizeUsername, USERNAME_HINT } from "@/lib/auth-config";
import {
  changePassword,
  describeAuthError,
  displayName,
  resetPassword,
  signInWithPassword,
  signOut,
  signUpWithPassword,
  useAuth,
} from "@/lib/auth";
import { syncNow, useSyncState } from "@/lib/sync";
import { showToast } from "@/lib/toast";
import { INPUT_CLASS_H10, validatePassword } from "./auth-styles";
import { IconLock, IconLogout } from "./ui";

type Mode = "signin" | "signup" | "reset";

export default function CloudSync() {
  const auth = useAuth();
  const sync = useSyncState();
  const [mode, setMode] = useState<Mode>("signin");
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [changingPassword, setChangingPassword] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  const syncSummary =
    sync.status === "syncing"
      ? "Syncing…"
      : sync.status === "offline"
        ? "Offline · will sync later"
        : sync.status === "error"
          ? "Sync failed · try again"
          : "Cloud sync active · Supabase";

  const switchMode = (next: Mode) => {
    setMode(next);
    setError(null);
    setMessage(null);
    setPassword("");
    setConfirm("");
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);

    const raw = identifier.trim();
    if (!raw) {
      setError(isEmailAuth ? "Enter your email address." : "Enter a username.");
      return;
    }
    if (mode !== "reset") {
      const problem = validatePassword(password, mode === "signup" ? confirm : password, {
        short: "Use at least 8 characters for your password.",
        mismatch: "Passwords don't match.",
      });
      if (problem) {
        setError(problem);
        return;
      }
    }

    const account = isEmailAuth ? raw : normalizeUsername(raw);
    if (mode !== "reset" && !isEmailAuth && !account) {
      setError(USERNAME_HINT);
      return;
    }

    setBusy(true);
    try {
      if (mode === "signin") {
        await signInWithPassword(account!, password);
        showToast("Signed in");
        setPassword("");
      } else if (mode === "signup") {
        const { needsConfirmation } = await signUpWithPassword(account!, password);
        setPassword("");
        setConfirm("");
        if (needsConfirmation) {
          if (isEmailAuth) {
            setMode("signin");
            setMessage("Check your email to confirm your account, then sign in.");
          } else {
            setError("Email confirmation is on in Supabase. Turn off Confirm email for username mode, then sign in.");
          }
        } else {
          showToast("Account created");
        }
      } else {
        await resetPassword(raw);
        setMessage("Check your email for a password reset link.");
      }
    } catch (err) {
      setError(describeAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const doSignOut = async () => {
    try {
      await signOut();
      showToast("Signed out");
    } catch (err) {
      showToast(describeAuthError(err));
    }
  };

  const submitPasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError(null);
    const problem = validatePassword(newPassword, confirmPassword, {
      short: "Use at least 8 characters for your new password.",
      mismatch: "New passwords don't match.",
    });
    if (problem) {
      setPasswordError(problem);
      return;
    }
    setPasswordBusy(true);
    try {
      await changePassword(currentPassword, newPassword);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setChangingPassword(false);
      showToast("Password changed");
    } catch (err) {
      const msg = describeAuthError(err);
      setPasswordError(/wrong (username|email) or password/i.test(msg) ? "Current password is incorrect." : msg);
    } finally {
      setPasswordBusy(false);
    }
  };

  return (
    <section className="px-4 pt-3">
      <div className="overflow-hidden rounded-2xl border border-line bg-surface">
        {!auth.configured ? (
          <div className="px-4 py-3.5">
            <p className="text-[15px]">Cloud sync isn&apos;t configured</p>
            <p className="mt-0.5 text-xs leading-relaxed text-dim">
              Add <code className="text-faint">NEXT_PUBLIC_SUPABASE_URL</code> and{" "}
              <code className="text-faint">NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY</code> to this deployment, then
              restart it. See the README for setup.
            </p>
          </div>
        ) : !auth.ready ? (
          <div className="px-4 py-3.5 text-sm text-dim">Checking account…</div>
        ) : auth.user ? (
          <div className="p-3.5">
            <div className="flex items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                <div
                  aria-hidden="true"
                  className="flex size-10 shrink-0 items-center justify-center rounded-full bg-raised text-sm font-semibold text-fg ring-1 ring-line"
                >
                  {displayName(auth.user).slice(0, 1).toUpperCase()}
                </div>
                <div className="min-w-0">
                  <p className="truncate text-[15px] font-medium text-fg">{displayName(auth.user)}</p>
                  <p className="truncate text-xs text-dim">{syncSummary}</p>
                </div>
              </div>
              <Button
                type="button"
                onClick={() => void syncNow()}
                disabled={sync.status === "syncing"}
                className="h-9 shrink-0 rounded-full bg-accent/15 px-3.5 text-[13px] font-medium text-accent hover:bg-accent/15 hover:text-accent dark:hover:bg-accent/15 active:scale-95 disabled:opacity-50"
              >
                Sync now
              </Button>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2 border-t border-line/70 pt-3">
              <Button
                type="button"
                onClick={() => {
                  setChangingPassword((v) => !v);
                  setPasswordError(null);
                }}
                className="flex h-9 items-center justify-center gap-1.5 rounded-xl bg-raised text-[13px] font-medium text-fg hover:bg-raised hover:text-fg dark:hover:bg-raised active:bg-line"
              >
                <IconLock className="size-3.5 text-dim" />
                {changingPassword ? "Cancel" : "Password"}
              </Button>
              <Button
                type="button"
                onClick={() => void doSignOut()}
                className="flex h-9 items-center justify-center gap-1.5 rounded-xl bg-raised text-[13px] font-medium text-dim hover:bg-raised hover:text-dim dark:hover:bg-raised active:bg-line"
              >
                <IconLogout className="size-3.5 text-dim" />
                Sign out
              </Button>
            </div>
            {changingPassword ? (
              <form onSubmit={submitPasswordChange} className="mt-1">
                <FieldGroup className="gap-0">
                  <Field className="gap-0">
                    <FieldLabel htmlFor="current-password" className="mt-3 block w-full text-xs font-normal leading-normal text-dim">
                      Current password
                    </FieldLabel>
                    <Input
                      id="current-password"
                      type="password"
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      autoComplete="current-password"
                      required
                      className={INPUT_CLASS_H10}
                    />
                  </Field>
                  <Field className="gap-0">
                    <FieldLabel htmlFor="new-password" className="mt-3 block w-full text-xs font-normal leading-normal text-dim">
                      New password
                    </FieldLabel>
                    <Input
                      id="new-password"
                      type="password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      autoComplete="new-password"
                      minLength={8}
                      required
                      className={INPUT_CLASS_H10}
                    />
                  </Field>
                  <Field className="gap-0">
                    <FieldLabel htmlFor="confirm-password" className="mt-3 block w-full text-xs font-normal leading-normal text-dim">
                      Confirm new password
                    </FieldLabel>
                    <Input
                      id="confirm-password"
                      type="password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      autoComplete="new-password"
                      minLength={8}
                      required
                      className={INPUT_CLASS_H10}
                    />
                  </Field>
                </FieldGroup>
                {passwordError ? (
                  <Alert className="mt-3 rounded-none border-0 bg-transparent p-0 text-xs leading-relaxed text-warn">
                    <AlertDescription className="text-xs leading-relaxed text-warn">{passwordError}</AlertDescription>
                  </Alert>
                ) : null}
                <Button
                  type="submit"
                  disabled={passwordBusy}
                  className="mt-4 h-10 w-full rounded-full bg-fg text-sm font-medium text-black hover:bg-fg/90 active:opacity-80 disabled:opacity-50"
                >
                  {passwordBusy ? "Saving…" : "Change password"}
                </Button>
              </form>
            ) : null}
          </div>
        ) : (
          <form onSubmit={submit} className="px-4 py-3.5">
            <p className="text-[15px]">
              {mode === "signup" ? "Create an account" : mode === "reset" ? "Reset password" : "Sign in to sync"}
            </p>
            <p className="mt-0.5 text-xs leading-relaxed text-dim">
              {mode === "signup"
                ? isEmailAuth
                  ? "Back up your library and pick it up on any device."
                  : "Pick a username and password — no email needed."
                : mode === "reset"
                  ? "We'll email you a link to choose a new password."
                  : "Your library stays on this device until you sign in. Sign in to back it up and sync across devices."}
            </p>

            <FieldGroup className="gap-0">
              <Field className="gap-0">
                <FieldLabel htmlFor="sync-identifier" className="mt-3 block w-full text-xs font-normal leading-normal text-dim">
                  {isEmailAuth ? "Email" : "Username"}
                </FieldLabel>
                <Input
                  id="sync-identifier"
                  type={isEmailAuth ? "email" : "text"}
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder={isEmailAuth ? "you@example.com" : "yourname"}
                  autoComplete={isEmailAuth ? "email" : "username"}
                  inputMode={isEmailAuth ? "email" : "text"}
                  autoCapitalize="none"
                  spellCheck={false}
                  required
                  className={INPUT_CLASS_H10}
                />
              </Field>
              {!isEmailAuth && mode === "signup" ? (
                <p className="mt-1 text-[11px] leading-relaxed text-faint">{USERNAME_HINT}</p>
              ) : null}

              {mode !== "reset" ? (
                <Field className="gap-0">
                  <FieldLabel htmlFor="sync-password" className="mt-3 block w-full text-xs font-normal leading-normal text-dim">
                    Password
                  </FieldLabel>
                  <Input
                    id="sync-password"
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="At least 8 characters"
                    autoComplete={mode === "signup" ? "new-password" : "current-password"}
                    minLength={8}
                    required
                    className={INPUT_CLASS_H10}
                  />
                </Field>
              ) : null}

              {mode === "signup" ? (
                <Field className="gap-0">
                  <FieldLabel htmlFor="sync-confirm" className="mt-3 block w-full text-xs font-normal leading-normal text-dim">
                    Confirm password
                  </FieldLabel>
                  <Input
                    id="sync-confirm"
                    type="password"
                    value={confirm}
                    onChange={(e) => setConfirm(e.target.value)}
                    placeholder="Repeat your password"
                    autoComplete="new-password"
                    minLength={8}
                    required
                    className={INPUT_CLASS_H10}
                  />
                </Field>
              ) : null}
            </FieldGroup>

            {error ? (
              <Alert className="mt-3 rounded-none border-0 bg-transparent p-0 text-xs leading-relaxed text-warn">
                <AlertDescription className="text-xs leading-relaxed text-warn">{error}</AlertDescription>
              </Alert>
            ) : null}
            {message ? (
              <p aria-live="polite" className="mt-3 text-xs leading-relaxed text-accent">
                {message}
              </p>
            ) : null}

            <Button
              type="submit"
              disabled={busy}
              className="mt-4 h-10 w-full rounded-full bg-fg text-sm font-medium text-black hover:bg-fg/90 active:opacity-80 disabled:opacity-50"
            >
              {busy
                ? "Working…"
                : mode === "signup"
                  ? "Create account"
                  : mode === "reset"
                    ? "Send reset link"
                    : "Sign in"}
            </Button>

            <div className="mt-3 flex items-center justify-between gap-3 text-xs">
              <Button
                type="button"
                variant="ghost"
                onClick={() => switchMode(mode === "signup" ? "signin" : "signup")}
                className="h-auto w-auto p-0 text-xs font-normal text-accent hover:bg-transparent hover:text-accent dark:hover:bg-transparent active:opacity-70"
              >
                {mode === "signup" ? "Already have an account? Sign in" : "New here? Create an account"}
              </Button>
              {isEmailAuth && mode === "signin" ? (
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => switchMode("reset")}
                  className="h-auto w-auto shrink-0 p-0 text-xs font-normal text-dim hover:bg-transparent hover:text-dim dark:hover:bg-transparent active:opacity-70"
                >
                  Forgot password?
                </Button>
              ) : null}
              {mode === "reset" ? (
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => switchMode("signin")}
                  className="h-auto w-auto shrink-0 p-0 text-xs font-normal text-dim hover:bg-transparent hover:text-dim dark:hover:bg-transparent active:opacity-70"
                >
                  Back to sign in
                </Button>
              ) : null}
            </div>
          </form>
        )}
      </div>

      {auth.configured ? (
        <p className="px-2 pt-2 text-[11px] leading-relaxed text-faint">
          {isEmailAuth
            ? "Accounts and recovery emails are handled by Supabase. Your library is protected by row-level security, so only you can read it."
            : "Accounts are handled by Supabase. Username mode never sends email; your library is protected by row-level security."}
        </p>
      ) : null}
    </section>
  );
}
