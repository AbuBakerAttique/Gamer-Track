"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { ScanQr } from "@/components/scan-qr";
import { SignInButtons } from "@/components/sign-in";
import { Empty, ErrorNote, Icon, Screen, Spinner } from "@/components/ui";
import { takeNext, useAuth } from "@/lib/auth";
import { APP_NAME } from "@/lib/brand";
import { ordinal } from "@/lib/format";
import type { GroupSummary } from "@/lib/game/types";
import { groupSummary } from "@/lib/game/views";
import { db } from "@/lib/supabase";

/** `publicGroups` is rendered on the server and shown under the main content. */
export default function Home({ publicGroups }: { publicGroups?: React.ReactNode }) {
  const { ready, userId, profile } = useAuth();
  const router = useRouter();

  // Back from sign-in: go where the person was heading, such as an invite link.
  useEffect(() => {
    if (!ready || !userId) return;
    if (!profile) {
      router.replace("/welcome");
      return;
    }
    const next = takeNext();
    if (next !== "/") router.replace(next);
  }, [ready, userId, profile, router]);

  if (!ready) return <Spinner />;
  if (!userId) return <Landing publicGroups={publicGroups} />;
  if (!profile) return <Spinner />;
  return <MyGroups userId={userId} publicGroups={publicGroups} />;
}

function Landing({ publicGroups }: { publicGroups?: React.ReactNode }) {
  return (
    <main className="relative flex flex-1 flex-col overflow-hidden">
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
        <div className="hero-bg" />
      </div>
      <div className="relative mx-auto flex w-full max-w-md flex-1 flex-col justify-end gap-8 px-5 pt-16 pb-10">
        <div className="flex items-center gap-2 text-sm font-bold">
          <Image src="/icon.svg" alt="" width={28} height={28} />
          {APP_NAME}
        </div>
        <h1 className="display text-[56px]">
          Whose <span className="italic">turn</span> is it?{" "}
          <span className="glow text-accent">Sorted.</span>
        </h1>
        <ul className="flex flex-col gap-3 text-muted">
          <li className="flex gap-3">
            <span className="tag tag-live self-start">1</span>The app says who plays next, and why.
          </li>
          <li className="flex gap-3">
            <span className="tag tag-live self-start">2</span>Scores in seconds. Ratings and a table that update by themselves.
          </li>
          <li className="flex gap-3">
            <span className="tag tag-live self-start">3</span>Only the organiser signs up. Friends are names until they want more.
          </li>
        </ul>
        <SignInButtons />
        <p className="text-center text-xs text-muted">Football (EA FC) first. 1v1 and 2v2.</p>
        {publicGroups}
      </div>
    </main>
  );
}

function MyGroups({ userId, publicGroups }: { userId: string; publicGroups?: React.ReactNode }) {
  const { profile, signOut } = useAuth();
  const router = useRouter();
  const params = useSearchParams();
  const [groups, setGroups] = useState<GroupSummary[] | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const ids = await db().myGroupIds(userId);
        const all = await Promise.all(ids.map((id) => db().group(id, userId)));
        const now = new Date().toISOString();
        const list = all.flatMap((d) => (d ? [groupSummary(d, userId, now)] : [])).sort((x, y) => Number(y.live) - Number(x.live) || x.name.localeCompare(y.name));
        if (!live) return;
        setGroups(list);
        setError("");
        // With only one group, open it directly (once per visit, so My groups stays reachable).
        if (list.length === 1 && !params.has("all") && !sessionStorage.getItem("gamenight-opened")) {
          sessionStorage.setItem("gamenight-opened", "1");
          router.replace(`/groups/${list[0].id}`);
        }
      } catch (e) {
        if (live) setError((e as Error).message);
      }
    })();
    return () => {
      live = false;
    };
  }, [userId, attempt, params, router]);

  return (
    <Screen>
      <header className="flex items-center gap-3 pt-2">
        <h1 className="display flex-1 text-4xl">My groups</h1>
        <button className="btn-quiet" onClick={() => signOut()} aria-label="Sign out">
          <Icon name="signout" />
        </button>
      </header>
      <p className="-mt-3 text-sm text-muted">Signed in as @{profile?.username}</p>

      {error && <ErrorNote message={error} onRetry={() => setAttempt((n) => n + 1)} />}
      {!groups && !error && <Spinner />}
      {groups?.length === 0 && (
        <Empty title="No groups yet">Create one for your game night, or open an invite link from a friend.</Empty>
      )}

      <ul className="flex flex-col gap-3">
        {groups?.map((g) => (
          <li key={g.id}>
            <Link href={`/groups/${g.id}`} className="card flex items-center gap-4 p-3 transition active:scale-[0.99]">
              <Image src="/games/football.svg" alt="" width={72} height={54} className="rounded-[20px]" />
              <span className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="flex items-center gap-2">
                  <span className="truncate font-bold">{g.name}</span>
                  {g.live && (
                    <span className="tag tag-live self-start">
                      <Icon name="live" size={12} />
                      Live now
                    </span>
                  )}
                </span>
                <span className="text-sm text-muted">
                  {g.rank
                    ? `You are ${ordinal(g.rank)} of ${g.rankedCount} · rating ${g.rating}`
                    : `${g.players} players · play 3 matches to get ranked`}
                </span>
              </span>
              <Icon name="arrow" className="text-muted" />
            </Link>
          </li>
        ))}
      </ul>

      <div className="flex flex-col gap-3">
        <Link href="/new" className="btn-primary">
          <Icon name="plus" />
          Create a group
        </Link>
        <ScanQr />
        <Link href="/global" className="btn">
          <Icon name="users" size={18} />
          Global: challenge any player
        </Link>
      </div>
      {publicGroups}
    </Screen>
  );
}
