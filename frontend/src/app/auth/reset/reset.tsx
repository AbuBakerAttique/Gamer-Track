"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore } from "react";
import { ErrorNote, Icon, Screen, Spinner, useAction } from "@/components/ui";
import { useAuth } from "@/lib/auth";

/**
 * The password reset link opens here. The Supabase client signs the person in from the link by
 * itself; then they choose a new password.
 */
export default function Reset() {
  const { ready, userId, setNewPassword } = useAuth();
  const router = useRouter();
  const { busy, error, run } = useAction();
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const linkError = useSyncExternalStore(
    () => () => {},
    () => new URLSearchParams(location.search).get("error_description") ?? new URLSearchParams(location.hash.slice(1)).get("error_description") ?? "",
    () => "",
  );

  if (!ready) return <Spinner label="Opening your link" />;

  if (!userId || linkError) {
    return (
      <Screen className="justify-center">
        <h1 className="display text-4xl">
          Link <span className="glow text-accent">expired</span>
        </h1>
        <p className="text-muted">
          This reset link has expired, was already used, or was opened on a different phone or browser from the one where you asked for it. Ask for a new one and
          open it on the same phone.
        </p>
        <p className="rounded-2xl bg-accent/10 p-3 text-sm" role="note">
          <b>Asked for it in GameNight on your Home Screen?</b> On iPhone that app can&apos;t finish a reset, because the link opens here in the browser. Use Forgot password
          here instead, open the new link, then open GameNight from your Home Screen and sign in with the new password.
        </p>
        <Link className="btn-primary" href="/#start">
          Back to sign in
        </Link>
      </Screen>
    );
  }

  return (
    <Screen className="justify-center">
      <h1 className="display text-4xl">
        New <span className="glow text-accent">password</span>
      </h1>
      <p className="text-muted">Choose a new password for your account.</p>
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          run(async () => {
            await setNewPassword(password);
            router.replace("/");
          });
        }}
      >
        <input
          className="field"
          type="password"
          required
          minLength={6}
          placeholder="New password (at least 6 characters)"
          aria-label="New password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="new-password"
          autoFocus
        />
        <input
          className="field"
          type="password"
          required
          placeholder="Type it again"
          aria-label="New password again"
          value={again}
          onChange={(e) => setAgain(e.target.value)}
          autoComplete="new-password"
        />
        {again.length > 0 && again !== password && <p className="text-sm text-danger">The two passwords are not the same.</p>}
        {error && <ErrorNote message={error} />}
        <button className="btn-primary" disabled={busy || password.length < 6 || again !== password}>
          Save new password
          <Icon name="arrow" />
        </button>
      </form>
    </Screen>
  );
}
