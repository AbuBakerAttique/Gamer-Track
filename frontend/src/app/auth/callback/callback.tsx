"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useSyncExternalStore } from "react";
import { ErrorNote, Screen, Spinner } from "@/components/ui";
import { takeNext, useAuth } from "@/lib/auth";
import { useInstalledApp } from "@/lib/installed";

/**
 * Google sends people back here. The Supabase client exchanges the code in the URL for a
 * session by itself; then they go where they were heading, or pick a username first.
 */
export default function Callback() {
  const { ready, userId, profile, profileError } = useAuth();
  const installed = useInstalledApp();
  const router = useRouter();
  const error = useSyncExternalStore(
    () => () => {},
    () => new URLSearchParams(location.search).get("error_description") ?? "",
    () => "",
  );

  useEffect(() => {
    if (!ready || !userId || profileError) return;
    const next = takeNext();
    router.replace(profile ? next : `/welcome?next=${encodeURIComponent(next)}`);
  }, [ready, userId, profile, profileError, router]);

  // Opened somewhere without the sign-in in progress: another phone, the mail app's browser, or
  // Safari when it started in GameNight on the Home Screen (that app keeps its own storage). A
  // confirmation link has confirmed the email all the same, so they only need to sign in.
  if (ready && !userId && !error) {
    return (
      <Screen className="justify-center">
        <h1 className="display text-4xl">
          Now <span className="glow text-accent">sign in</span>
        </h1>
        <p className="text-muted">If you were confirming your email, it is confirmed and your account is ready.</p>
        {!installed && (
          <p className="rounded-2xl bg-accent/10 p-3 text-sm" role="note">
            <b>Using GameNight from your Home Screen?</b> Open GameNight from your Home Screen and sign in there with your email and password. The app keeps its own sign-in,
            separate from this browser.
          </p>
        )}
        <Link className="btn-primary" href="/#start">
          {installed ? "Sign in" : "Sign in here instead"}
        </Link>
      </Screen>
    );
  }
  if (error) {
    return (
      <Screen className="justify-center">
        <ErrorNote message={`Sign-in did not finish: ${error}`} />
        <Link className="btn" href="/">
          Back to the start
        </Link>
      </Screen>
    );
  }
  return <Spinner label="Signing you in" />;
}
