"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { SignInButtons } from "@/components/sign-in";
import { ErrorNote, Icon, Screen, Spinner, useAction } from "@/components/ui";
import { rememberNext, useAuth } from "@/lib/auth";
import { plural } from "@/lib/format";
import type { Claimable, InvitePreview } from "@/lib/game/types";
import { db } from "@/lib/supabase";

type ClaimState = Awaited<ReturnType<ReturnType<typeof db>["claimable"]>>;

/**
 * An invite link: preview, sign in, back to the same link, "Are you one of these players?",
 * then the group.
 */
export default function JoinFlow() {
  const { code } = useParams<{ code: string }>();
  const { ready, userId, profile, profileError } = useAuth();
  const router = useRouter();
  const [preview, setPreview] = useState<InvitePreview | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    db()
      .invitePreview(code)
      .then(setPreview, (e: Error) => setError(e.message));
  }, [code]);

  useEffect(() => {
    if (ready && userId && !profile && !profileError) {
      rememberNext(`/join/${code}`);
      router.replace(`/welcome?next=${encodeURIComponent(`/join/${code}`)}`);
    }
  }, [ready, userId, profile, profileError, code, router]);

  if (error) {
    return (
      <Screen className="justify-center">
        <h1 className="display text-4xl">This link no longer works</h1>
        <p className="text-muted">The group&apos;s admin may have reset it. Ask them for the new link or QR code.</p>
        <Link href="/" className="btn">
          Go to GameNight
        </Link>
      </Screen>
    );
  }
  if (!preview || !ready) return <Spinner />;

  return (
    <Screen className="justify-center">
      <div className="card flex flex-col items-center gap-3 p-6 text-center">
        <span className="label">You are invited to</span>
        <h1 className="display text-5xl">{preview.name}</h1>
        <p className="text-muted">{plural(preview.members, "player")} · 1v1 and 2v2</p>
        {preview.live && <span className="tag tag-live">Live now</span>}
      </div>
      {!userId ? (
        <>
          <SignInButtons next={`/join/${code}`} />
          <p className="text-center text-sm text-muted">After signing in you come straight back to this group.</p>
        </>
      ) : profile ? (
        <Claim code={code} />
      ) : (
        <Spinner />
      )}
    </Screen>
  );
}

function Claim({ code }: { code: string }) {
  const router = useRouter();
  const [state, setState] = useState<ClaimState | null>(null);
  const [pick, setPick] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const { busy, error, setError, run } = useAction();

  useEffect(() => {
    db()
      .claimable(code)
      .then((s) => {
        // Already a member: the link just opens the group.
        if (s.groupId) router.replace(`/groups/${s.groupId}`);
        else setState(s);
      }, (e: Error) => setError(e.message));
  }, [code, router, setError]);

  if (!state) return error ? <ErrorNote message={error} /> : <Spinner />;
  if (state.removed) return <ErrorNote message="You were removed from this group. Ask an admin to add you back." />;
  if (state.pending || pending)
    return (
      <div className="card text-center">
        <p className="font-semibold">Your request is with the group&apos;s admin.</p>
        <p className="text-sm text-muted">You can open the group once they let you in.</p>
      </div>
    );

  const guests: Claimable[] = state.guests;
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        run(async () => {
          const result = await db().join(code, pick === "new" ? null : pick);
          if (result.status === "pending") setPending(true);
          else router.replace(`/groups/${result.groupId}`);
        });
      }}
    >
      <h2 className="text-xl font-bold">Are you one of these players?</h2>
      <p className="-mt-2 text-sm text-muted">Pick your name to keep your matches and rating.</p>
      <fieldset className="flex flex-col gap-1">
        {guests.map((g) => (
          <label key={g.id} className="flex min-h-12 items-center gap-3 rounded-2xl bg-surface px-4">
            <input type="radio" name="claim" className="size-5 accent-accent" checked={pick === g.id} onChange={() => setPick(g.id)} />
            <span className="flex-1 font-semibold">{g.name}</span>
            <span className="text-sm text-muted">{plural(g.matches, "match", "matches")}</span>
          </label>
        ))}
        <label className="flex min-h-12 items-center gap-3 rounded-2xl bg-surface px-4">
          <input type="radio" name="claim" className="size-5 accent-accent" checked={pick === "new"} onChange={() => setPick("new")} />
          <span className="flex-1 font-semibold">None of these, I am new</span>
        </label>
      </fieldset>
      {state.joinApproval && <p className="text-sm text-muted">An admin approves each join in this group.</p>}
      {error && <ErrorNote message={error} />}
      <button className="btn-primary" disabled={busy || !pick}>
        {pick && pick !== "new" ? `Join as ${guests.find((g) => g.id === pick)?.name}` : "Join"}
        <Icon name="arrow" />
      </button>
    </form>
  );
}
