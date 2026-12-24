"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { rememberNext, useAuth } from "@/lib/auth";
import { ErrorNote, Screen, Spinner } from "./ui";

/**
 * Shows its children only to a signed-in user with a username. Others are sent to sign in
 * (or to choose a username), and come back to this page afterwards.
 */
export function SignedIn({ children }: { children: (userId: string) => React.ReactNode }) {
  const { ready, userId, profile, profileError, refreshProfile } = useAuth();
  const router = useRouter();
  const path = usePathname();

  useEffect(() => {
    if (!ready) return;
    if (!userId) {
      // Keep the query too, so /friends?add=… still adds the friend after signing in.
      rememberNext(path + location.search);
      router.replace("/");
    } else if (!profile && !profileError) {
      router.replace(`/welcome?next=${encodeURIComponent(path + location.search)}`);
    }
  }, [ready, userId, profile, profileError, path, router]);

  if (ready && userId && profileError) {
    return (
      <Screen className="justify-center">
        <ErrorNote message="Your account could not be loaded. Check your connection and try again." onRetry={refreshProfile} />
      </Screen>
    );
  }
  if (!ready || !userId || !profile) return <Spinner />;
  return <>{children(userId)}</>;
}
