"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { OfflineBar } from "@/components/offline-bar";
import { AppSetup } from "@/components/app-setup";
import { GlobalRank } from "@/components/global-rank";
import { Landing } from "./landing";
import { FRIENDS_CHANGED } from "@/components/friend-alerts";
import { ScanQr } from "@/components/scan-qr";
import { Empty, ErrorNote, Icon, Screen, Spinner } from "@/components/ui";
import { takeNext, useAuth } from "@/lib/auth";
import { ordinal } from "@/lib/format";
import type { GroupSummary } from "@/lib/game/types";
import { groupSummary } from "@/lib/game/views";
import { loadOffline, offline, saveOffline } from "@/lib/offline-store";
import { db } from "@/lib/supabase";

/** Up to two letters for a group's tile, like the rail's: "Hostel 4B" is "H4". */
const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => [...w][0])
    .join("")
    .toUpperCase() || "?";

/** `publicGroups` is rendered on the server and shown under the main content. */
export default function Home({ publicGroups }: { publicGroups?: React.ReactNode }) {
  const { ready, userId, profile, profileError, refreshProfile } = useAuth();
  const router = useRouter();

  // Back from sign-in: go where the person was heading, such as an invite link.
  useEffect(() => {
    if (!ready || !userId || profileError) return;
    if (!profile) {
      router.replace("/welcome");
      return;
    }
    const next = takeNext();
    if (next !== "/") router.replace(next);
  }, [ready, userId, profile, profileError, router]);

  if (!ready) return <Spinner />;
  if (!userId) return <Landing />;
  if (profileError) {
    return (
      <Screen className="justify-center">
        <ErrorNote message="Your account could not be loaded. Check your connection and try again." onRetry={refreshProfile} />
      </Screen>
    );
  }
  if (!profile) return <Spinner />;
  return <MyGroups userId={userId} publicGroups={publicGroups} />;
}

function MyGroups({ userId, publicGroups }: { userId: string; publicGroups?: React.ReactNode }) {
  const { profile, signOut } = useAuth();
  const router = useRouter();
  const params = useSearchParams();
  const [groups, setGroups] = useState<GroupSummary[] | null>(null);
  const [error, setError] = useState("");
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const waiting = useFriendRequestCount();

  useEffect(() => {
    let live = true;
    (async () => {
      // Known to be offline: the list saved last time, marked as such.
      const saved = offline() ? loadOffline<GroupSummary[]>(userId, "groups") : null;
      if (saved) {
        setGroups(saved.value);
        setSavedAt(saved.savedAt);
        return;
      }
      try {
        const ids = await db().myGroupIds(userId);
        const all = await Promise.all(ids.map((id) => db().group(id, userId)));
        const now = new Date().toISOString();
        const list = all.flatMap((d) => (d ? [groupSummary(d, userId, now)] : [])).sort((x, y) => Number(y.live) - Number(x.live) || x.name.localeCompare(y.name));
        if (!live) return;
        setGroups(list);
        setError("");
        setSavedAt(null);
        saveOffline(userId, "groups", list);
        // With only one group, open it directly (once per visit, so My groups stays reachable).
        if (list.length === 1 && !params.has("all") && !sessionStorage.getItem("gamenight-opened")) {
          sessionStorage.setItem("gamenight-opened", "1");
          router.replace(`/groups/${list[0].id}`);
        }
      } catch (e) {
        if (!live) return;
        // No connection: the list saved last time, marked as such.
        const saved = offline() ? loadOffline<GroupSummary[]>(userId, "groups") : null;
        if (saved) {
          setGroups(saved.value);
          setSavedAt(saved.savedAt);
        } else setError((e as Error).message);
      }
    })();
    // Back online: load the live list again.
    const again = () => setAttempt((a) => a + 1);
    window.addEventListener("online", again);
    return () => {
      live = false;
      window.removeEventListener("online", again);
    };
  }, [userId, attempt, params, router]);

  return (
    <Screen wide>
      <header className="flex items-center gap-1 pt-2 sm:gap-2">
        <h1 className="display min-w-0 flex-1 text-[clamp(1.625rem,8vw,2.25rem)]">My groups</h1>
        <Link href="/friends" className="btn-quiet relative shrink-0 lg:hidden" aria-label={waiting ? `Friends: ${waiting} new requests` : "Friends"}>
          <Icon name="bell" />
          {waiting > 0 && (
            <span className="absolute top-1 right-1 inline-grid min-w-5 place-items-center rounded-full bg-accent px-1 text-[11px] font-bold text-on-accent">{waiting}</span>
          )}
        </Link>
        {profile && (
          <Link href="/account" className="flex min-h-11 shrink-0 items-center gap-2 rounded-full bg-surface p-1 shadow-sm min-[400px]:pr-4 lg:hidden" title="My account" aria-label={`My account: @${profile.username}`}>
            <span className="grid size-9 place-items-center rounded-full bg-accent font-bold text-on-accent uppercase">{profile.username[0]}</span>
            <span className="hidden max-w-32 truncate text-sm font-bold min-[400px]:inline">@{profile.username}</span>
          </Link>
        )}
        <button className="btn-quiet shrink-0 lg:hidden" onClick={() => signOut()} aria-label="Sign out">
          <Icon name="signout" />
        </button>
      </header>
      <OfflineBar savedAt={savedAt} />

      {/* Wide screens: your groups and buttons on the left, the global table and public groups on the right. */}
      <div className="grid gap-6 lg:grid-cols-2 lg:items-start lg:gap-10">
        <div className="flex flex-col gap-5">
          <GlobalRank />
          {error && <ErrorNote message={error} onRetry={() => setAttempt((n) => n + 1)} />}
          {!groups && !error && <Spinner />}
          {groups?.length === 0 && (
            <Empty title="No groups yet">Create one for your game night, or open an invite link from a friend.</Empty>
          )}

          <ul className="grid gap-3 md:grid-cols-2 lg:grid-cols-1">
            {groups?.map((g) => (
              <li key={g.id}>
                <Link href={`/groups/${g.id}`} className="card flex items-center gap-4 p-3 transition active:scale-[0.99]">
                  {/* The group's initials on a glossy tile, the same for any game it plays. */}
                  <span
                    aria-hidden
                    className="planet grid h-[54px] w-[72px] shrink-0 place-items-center rounded-[20px] font-display text-xl font-extrabold text-accent"
                  >
                    {initials(g.name)}
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col gap-1">
                    <span className="flex items-center gap-2">
                      <span className="truncate font-bold">{g.name}</span>
                      {g.live && (
                        <span className="tag tag-live self-start">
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

          <AppSetup />

          <div className="flex flex-col gap-3">
            <Link href="/new" className="btn-primary">
              <Icon name="plus" />
              Create a group
            </Link>
            <ScanQr />
            <FriendsButton waiting={waiting} />
            <Link href="/global" className="btn">
              <Icon name="users" size={18} />
              Global: challenge any player
            </Link>
            <Link href="/rules" className="btn-quiet self-center text-sm">
              How points work
            </Link>
          </div>
        </div>
        <div className="flex flex-col gap-6 empty:hidden">{publicGroups}</div>
      </div>
    </Screen>
  );
}

/** Friend requests waiting for your answer. */
function useFriendRequestCount() {
  const [waiting, setWaiting] = useState(0);
  useEffect(() => {
    const load = () =>
      db()
        .myFriends()
        .then((list) => setWaiting(list.filter((f) => f.status === "received").length), () => {});
    load();
    // The notification at the top answers requests and spots new ones: follow it.
    window.addEventListener(FRIENDS_CHANGED, load);
    return () => window.removeEventListener(FRIENDS_CHANGED, load);
  }, []);
  return waiting;
}

/** Opens the friends page, with the number of requests waiting for an answer. */
function FriendsButton({ waiting }: { waiting: number }) {
  return (
    <Link href="/friends" className="btn">
      <Icon name="users" size={18} />
      Friends
      {waiting > 0 && (
        <span className="inline-grid min-w-6 place-items-center rounded-full bg-accent px-1.5 text-xs font-bold text-on-accent" aria-label={`${waiting} friend requests`}>
          {waiting}
        </span>
      )}
    </Link>
  );
}
