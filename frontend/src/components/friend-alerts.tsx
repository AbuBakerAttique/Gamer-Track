"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { ErrorNote, Icon, useAction } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import type { Friend } from "@/lib/data";
import { db } from "@/lib/supabase";

/** Sent on window after the friend list changes here, so other counts on screen refresh. */
export const FRIENDS_CHANGED = "gamenight:friends-changed";

/** How often to look for new friend requests while the app is open and on screen. */
const EVERY_MS = 30_000;

/**
 * In-app notification for friend requests, shown at the top of every page once signed in.
 * Checks when the app opens, every 30 seconds while it is on screen, and when you come back to it.
 */
export function FriendAlerts() {
  const { userId, profile } = useAuth();
  const pathname = usePathname();
  const [requests, setRequests] = useState<Friend[]>([]);
  const [done, setDone] = useState("");
  /** The requests last loaded, to tell when they change. */
  const seen = useRef<string | null>(null);

  const load = useCallback(async () => {
    try {
      const next = (await db().myFriends()).filter((f) => f.status === "received");
      const key = next.map((f) => f.id).join();
      if (seen.current !== null && seen.current !== key) window.dispatchEvent(new Event(FRIENDS_CHANGED));
      seen.current = key;
      setRequests(next);
    } catch {
      // Not shown: the Friends page shows the error if the list cannot load.
    }
  }, []);

  useEffect(() => {
    if (!userId || !profile) return;
    // The effect only starts the request.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
    const tick = setInterval(() => document.visibilityState === "visible" && load(), EVERY_MS);
    const back = () => document.visibilityState === "visible" && load();
    document.addEventListener("visibilitychange", back);
    return () => {
      clearInterval(tick);
      document.removeEventListener("visibilitychange", back);
    };
  }, [userId, profile, load, pathname]);

  useEffect(() => {
    if (!done) return;
    const t = setTimeout(() => setDone(""), 5000);
    return () => clearTimeout(t);
  }, [done]);

  // The Friends page lists requests itself.
  if (!userId || !profile || pathname === "/friends") return null;
  if (!requests.length && !done) return null;

  const first = requests[0];
  return (
    <div className="mx-auto w-full max-w-md px-5 pt-3 md:max-w-3xl md:px-8 lg:max-w-5xl" role="status" aria-live="polite">
      {first ? (
        <Alert
          key={first.id}
          friend={first}
          more={requests.length - 1}
          onAnswered={async (accepted) => {
            setDone(accepted ? `You and @${first.username} are now friends.` : "");
            await load();
          }}
        />
      ) : (
        <p className="card flex items-center gap-2 border-gain/30 p-3 text-sm font-semibold text-gain">
          <Icon name="check" size={18} />
          {done}
        </p>
      )}
    </div>
  );
}

function Alert({ friend, more, onAnswered }: { friend: Friend; more: number; onAnswered: (accepted: boolean) => Promise<void> }) {
  const { busy, error, run } = useAction();
  const answer = (accept: boolean) =>
    run(async () => {
      await db().respondFriendRequest(friend.id, accept);
      await onAnswered(accept);
    });
  return (
    <div className="card flex flex-col gap-3 border-accent/30 p-3 sm:flex-row sm:items-center">
      <span className="flex min-w-0 flex-1 items-center gap-3">
        <span className="relative grid size-10 shrink-0 place-items-center rounded-full bg-accent/10 text-accent">
          <Icon name="bell" size={20} />
          <span className="absolute -top-0.5 -right-0.5 size-3 rounded-full border-2 border-surface bg-accent" aria-hidden />
        </span>
        <span className="min-w-0 text-sm">
          <span className="block truncate">
            <b>@{friend.username}</b> wants to be your friend
          </span>
          {more > 0 && (
            <Link href="/friends" className="text-xs font-semibold text-accent underline">
              and {more} more {more === 1 ? "request" : "requests"} · see all
            </Link>
          )}
        </span>
      </span>
      <span className="grid grid-cols-2 gap-2 sm:flex">
        <button className="btn-primary min-h-10 px-4" disabled={busy} onClick={() => answer(true)}>
          <Icon name="check" size={18} />
          Accept
        </button>
        <button className="btn min-h-10 px-4" disabled={busy} onClick={() => answer(false)}>
          Decline
        </button>
      </span>
      {error && <ErrorNote message={error} />}
    </div>
  );
}
