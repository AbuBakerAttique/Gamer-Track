"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useSyncExternalStore } from "react";
import { ErrorNote, Screen, Spinner } from "@/components/ui";
import { takeNext, useAuth } from "@/lib/auth";

/**
 * Google sends people back here. The Supabase client exchanges the code in the URL for a
 * session by itself; then they go where they were heading, or pick a username first.
 */
export default function Callback() {
  const { ready, userId, profile, profileError } = useAuth();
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
