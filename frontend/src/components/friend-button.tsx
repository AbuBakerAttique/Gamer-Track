"use client";

import { useEffect, useState } from "react";
import type { Friend } from "@/lib/data";
import { db } from "@/lib/supabase";
import { FRIENDS_CHANGED } from "./friend-alerts";
import { ErrorNote, Icon, useAction } from "./ui";

/** Add a player as a friend from their profile: shows where you stand, and the next step. */
export function FriendButton({ username }: { username: string }) {
  const [friend, setFriend] = useState<Friend | null | undefined>(undefined);
  const { busy, error, run } = useAction();

  useEffect(() => {
    let live = true;
    const load = () =>
      db()
        .myFriends()
        .then((list) => live && setFriend(list.find((f) => f.username === username) ?? null), () => live && setFriend(null));
    load();
    window.addEventListener(FRIENDS_CHANGED, load);
    return () => {
      live = false;
      window.removeEventListener(FRIENDS_CHANGED, load);
    };
  }, [username]);

  const act = (fn: () => Promise<unknown>) =>
    run(async () => {
      await fn();
      setFriend((await db().myFriends()).find((f) => f.username === username) ?? null);
      window.dispatchEvent(new Event(FRIENDS_CHANGED));
    });

  if (friend === undefined) return null;
  return (
    <div className="flex flex-col gap-2">
      {friend?.status === "friend" ? (
        <p className="tag self-start">
          <Icon name="users" size={14} /> Friends
        </p>
      ) : friend?.status === "sent" ? (
        <button className="btn" disabled>
          Friend request sent
        </button>
      ) : friend?.status === "received" ? (
        <button className="btn-primary" disabled={busy} onClick={() => act(() => db().respondFriendRequest(friend.id, true))}>
          Accept friend request
        </button>
      ) : (
        <button className="btn" disabled={busy} onClick={() => act(() => db().sendFriendRequest(username))}>
          <Icon name="plus" size={18} /> Add friend
        </button>
      )}
      {error && <ErrorNote message={error} />}
    </div>
  );
}
