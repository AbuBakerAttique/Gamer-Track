"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { FriendQr } from "@/components/friend-qr";
import { SignedIn } from "@/components/signed-in";
import { Confirm, Empty, ErrorNote, Icon, Screen, Spinner, TopBar, useAction } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import type { Friend } from "@/lib/data";
import { db } from "@/lib/supabase";

export default function Friends() {
  return <SignedIn>{() => <FriendsScreen />}</SignedIn>;
}

/** Send a friend request by username; the other player accepts or declines it. */
function FriendsScreen() {
  const [list, setList] = useState<Friend[] | null>(null);
  const [loadError, setLoadError] = useState("");

  const reload = useCallback(async () => {
    try {
      setList(await db().myFriends());
      setLoadError("");
    } catch (e) {
      setLoadError((e as Error).message);
    }
  }, []);
  useEffect(() => {
    // Loads once on open; the effect only starts the request.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    reload();
  }, [reload]);

  const received = list?.filter((f) => f.status === "received") ?? [];
  const sent = list?.filter((f) => f.status === "sent") ?? [];
  const friends = list?.filter((f) => f.status === "friend") ?? [];

  return (
    <Screen wide>
      <TopBar back="/?all=1" title="Friends" />
      <h1 className="display text-4xl">Friends</h1>
      {list && <FromCode known={list} onDone={reload} />}
      <AddFriend onDone={reload} known={list ?? []} />
      {loadError && <ErrorNote message={loadError} onRetry={reload} />}
      {!list && !loadError && <Spinner />}
      {list && (
        <div className="grid gap-6 lg:grid-cols-2 lg:items-start">
          <div className="flex flex-col gap-6">
            {received.length > 0 && (
              <section className="flex flex-col gap-2">
                <h2 className="label">Friend requests · {received.length}</h2>
                <ul className="flex flex-col gap-2">
                  {received.map((f) => (
                    <Request key={f.id} friend={f} onDone={reload} />
                  ))}
                </ul>
              </section>
            )}
            {sent.length > 0 && (
              <section className="flex flex-col gap-2">
                <h2 className="label">Waiting for an answer</h2>
                <ul className="flex flex-col gap-2">
                  {sent.map((f) => (
                    <Person key={f.id} friend={f} action="Cancel" confirm={`Cancel your request to @${f.username}?`} onDone={reload} note="Request sent" />
                  ))}
                </ul>
              </section>
            )}
          </div>
          <section className="flex flex-col gap-2">
            <h2 className="label">Your friends · {friends.length}</h2>
            {friends.length === 0 ? (
              <Empty title="No friends yet">Search a username above and send a request. They become your friend when they accept.</Empty>
            ) : (
              <ul className="flex flex-col gap-2">
                {friends.map((f) => (
                  <Person key={f.id} friend={f} action="Remove" confirm={`Remove @${f.username} from your friends?`} onDone={reload} />
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </Screen>
  );
}

function AddFriend({ onDone, known }: { onDone: () => Promise<void>; known: Friend[] }) {
  const { profile } = useAuth();
  const [text, setText] = useState("");
  const [matches, setMatches] = useState<string[]>([]);
  const [message, setMessage] = useState("");
  const { busy, error, run } = useAction();
  const query = text.trim().toLowerCase();

  // Suggestions as you type, from 2 letters.
  useEffect(() => {
    if (query.length < 2) return;
    let live = true;
    const timer = setTimeout(() => {
      db()
        .searchUsernames(query)
        .then((found) => live && setMatches(found), () => live && setMatches([]));
    }, 250);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [query]);

  const send = (username: string) =>
    run(async () => {
      const result = await db().sendFriendRequest(username);
      setMessage(result === "accepted" ? `You and @${username} are now friends.` : `Friend request sent to @${username}.`);
      setText("");
      setMatches([]);
      await onDone();
    });
  const status = (username: string) => known.find((f) => f.username === username)?.status;

  return (
    <section className="card flex flex-col gap-3 p-5">
      <h2 className="text-lg font-bold">Add a friend</h2>
      <p className="text-sm text-muted">Scan their QR code, or type their username. They get a friend request and become your friend when they accept.</p>
      {profile && <FriendQr username={profile.username} />}
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (query) send(query);
        }}
      >
        <input
          className="field"
          value={text}
          onChange={(e) => {
            setText(e.target.value.toLowerCase().replace(/[^a-z0-9_@]/g, "").replace(/^@/, ""));
            setMessage("");
          }}
          placeholder="Username, e.g. ali_4b"
          aria-label="Username"
          autoCapitalize="none"
          autoComplete="off"
        />
        <button className="btn-primary shrink-0" disabled={busy || query.length < 3}>
          <Icon name="plus" size={18} />
          Send
        </button>
      </form>
      {query.length >= 2 && matches.length > 0 && (
        <ul className="flex flex-col gap-1" aria-label="Matching players">
          {matches.map((u) => {
            const s = status(u);
            return (
              <li key={u} className="flex min-h-11 items-center gap-3 rounded-2xl bg-raised px-4">
                <span className="flex-1 truncate font-semibold">@{u}</span>
                {s === "friend" ? (
                  <span className="text-sm text-muted">Friends</span>
                ) : s === "sent" ? (
                  <span className="text-sm text-muted">Request sent</span>
                ) : (
                  <button className="btn min-h-9 px-4 text-sm" disabled={busy} onClick={() => send(u)}>
                    {s === "received" ? "Accept" : "Add friend"}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {message && <p className="text-sm font-semibold text-gain">{message}</p>}
      {error && <ErrorNote message={error} />}
    </section>
  );
}

/** Opened from a friend's QR code or link: /friends?add=<username>. */
function FromCode({ known, onDone }: { known: Friend[]; onDone: () => Promise<void> }) {
  const params = useSearchParams();
  const router = useRouter();
  const { profile } = useAuth();
  const { busy, error, run } = useAction();
  const [done, setDone] = useState("");
  const username = (params.get("add") ?? "").toLowerCase();
  if (!/^[a-z0-9_]{3,20}$/.test(username)) return null;
  const close = () => router.replace("/friends", { scroll: false });
  const status = known.find((f) => f.username === username)?.status;
  const own = username === profile?.username;

  return (
    <section className="card flex flex-col gap-3 border-accent/40 p-5">
      <div className="flex items-center gap-3">
        <Avatar name={username} />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-lg font-bold">@{username}</span>
          <span className="text-sm text-muted">
            {own
              ? "This is your own code. Show it to a friend so they can add you."
              : done || (status === "friend" ? "You are already friends." : status === "sent" ? "Your request is waiting for an answer." : status === "received" ? "They already sent you a request." : "Add them as a friend?")}
          </span>
        </span>
      </div>
      {!own && !done && status !== "friend" && status !== "sent" && (
        <button
          className="btn-primary"
          disabled={busy}
          onClick={() =>
            run(async () => {
              const result = await db().sendFriendRequest(username);
              setDone(result === "accepted" ? `You and @${username} are now friends.` : `Friend request sent to @${username}.`);
              await onDone();
            })
          }
        >
          <Icon name={status === "received" ? "check" : "plus"} size={18} />
          {status === "received" ? "Accept request" : "Send friend request"}
        </button>
      )}
      {error && <ErrorNote message={error} />}
      <button className="btn-quiet self-center text-sm" onClick={close}>
        {done || own || status ? "Done" : "Not now"}
      </button>
    </section>
  );
}

function Request({ friend, onDone }: { friend: Friend; onDone: () => Promise<void> }) {
  const { busy, error, run } = useAction();
  const answer = (accept: boolean) =>
    run(async () => {
      await db().respondFriendRequest(friend.id, accept);
      await onDone();
    });
  return (
    <li className="card flex flex-col gap-2 p-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <span className="flex min-w-0 flex-1 items-center gap-3">
          <Avatar name={friend.username} />
          <span className="min-w-0">
            <span className="block truncate font-bold">@{friend.username}</span>
            <span className="text-xs text-muted">wants to be your friend</span>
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
      </div>
      {error && <ErrorNote message={error} />}
    </li>
  );
}

function Person({ friend, action, confirm, note, onDone }: { friend: Friend; action: string; confirm: string; note?: string; onDone: () => Promise<void> }) {
  const [asking, setAsking] = useState(false);
  return (
    <li className="card flex items-center gap-3 p-3">
      <Avatar name={friend.username} />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-bold">@{friend.username}</span>
        <span className="text-xs text-muted">
          {note ?? `Friends since ${new Date(friend.since).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}`}
        </span>
      </span>
      <button className="btn-quiet text-sm" onClick={() => setAsking(true)}>
        {action}
      </button>
      <Confirm
        open={asking}
        title={confirm}
        body={action === "Remove" ? "You can send a new request later." : "They will not see it any more."}
        action={action}
        onClose={() => setAsking(false)}
        onConfirm={async () => {
          await db().removeFriend(friend.username);
          await onDone();
        }}
      />
    </li>
  );
}

const Avatar = ({ name }: { name: string }) => (
  <span className="grid size-10 shrink-0 place-items-center rounded-full bg-accent/10 font-black uppercase text-accent">{name[0]}</span>
);
