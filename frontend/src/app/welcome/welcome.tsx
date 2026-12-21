"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { ErrorNote, Icon, Screen, Spinner, useAction } from "@/components/ui";
import { takeNext, useAuth } from "@/lib/auth";
import { db } from "@/lib/supabase";

/** First sign-in: pick a unique public username. Email addresses are never shown. */
export default function Welcome() {
  const { ready, userId, profile, refreshProfile } = useAuth();
  const router = useRouter();
  const params = useSearchParams();
  const [username, setUsername] = useState("");
  const { busy, error, run } = useAction();

  const next = () => {
    const stored = takeNext();
    const fromUrl = params.get("next");
    return stored !== "/" ? stored : fromUrl && fromUrl.startsWith("/") && !fromUrl.startsWith("//") ? fromUrl : "/";
  };

  useEffect(() => {
    if (ready && !userId) router.replace("/");
  }, [ready, userId, router]);

  if (!ready || !userId) return <Spinner />;

  return (
    <Screen className="justify-center">
      <h1 className="display text-5xl">
        Pick your <span className="glow text-accent">name</span>
      </h1>
      <p className="text-muted">Your username is what friends see in tables and invites. Your email is never shown.</p>
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          run(async () => {
            await db().setUsername(username);
            await refreshProfile();
            router.replace(next());
          });
        }}
      >
        <label className="flex flex-col gap-2">
          <span className="label">Username</span>
          <input
            className="field"
            value={username}
            onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ""))}
            placeholder={profile?.username ?? "ali_4b"}
            minLength={3}
            maxLength={20}
            required
            autoCapitalize="none"
            autoComplete="username"
            autoFocus
          />
          <span className="text-xs text-muted">3 to 20 characters: a to z, 0 to 9 and _</span>
        </label>
        {error && <ErrorNote message={error} />}
        <button className="btn-primary" disabled={busy || username.length < 3}>
          Continue
          <Icon name="arrow" />
        </button>
      </form>
    </Screen>
  );
}
