"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { SignedIn } from "@/components/signed-in";
import { ErrorNote, Icon, Screen, TopBar, useAction } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { db } from "@/lib/supabase";

export default function NewGroup() {
  return <SignedIn>{() => <Form />}</SignedIn>;
}

/** Create a group and type the players in as guests. No accounts needed for them. */
function Form() {
  const { profile } = useAuth();
  const router = useRouter();
  const [name, setName] = useState("");
  const [guests, setGuests] = useState<string[]>([""]);
  const { busy, error, run } = useAction();

  const setGuest = (i: number, value: string) => {
    const next = guests.map((g, j) => (j === i ? value : g));
    // Always keep one empty row at the end to type into.
    if (next[next.length - 1].trim()) next.push("");
    setGuests(next);
  };

  return (
    <Screen>
      <TopBar back="/?all=1" title="New group" />
      <form
        className="flex flex-col gap-5"
        onSubmit={(e) => {
          e.preventDefault();
          run(async () => {
            const id = await db().createGroup(name, guests.map((g) => g.trim()).filter(Boolean));
            router.replace(`/groups/${id}?tab=tonight`);
          });
        }}
      >
        <label className="flex flex-col gap-2">
          <span className="label">Group name</span>
          <input className="field" value={name} onChange={(e) => setName(e.target.value)} placeholder="Hostel 4B" maxLength={40} required autoFocus />
        </label>

        <fieldset className="flex flex-col gap-2">
          <legend className="label mb-2">Players: just type a name, no account needed</legend>
          <div className="flex min-h-11 items-center justify-between rounded-2xl bg-surface px-4">
            <span className="font-semibold">{profile?.username} (you)</span>
            <span className="tag tag-gold">Admin</span>
          </div>
          {guests.map((g, i) => (
            <input
              key={i}
              className="field"
              value={g}
              onChange={(e) => setGuest(i, e.target.value)}
              placeholder={i === guests.length - 1 ? "+ Add a name" : ""}
              maxLength={40}
              aria-label={`Player ${i + 2}`}
            />
          ))}
          <p className="text-xs text-muted">Friends can claim their name later with the invite link.</p>
        </fieldset>

        {error && <ErrorNote message={error} />}
        <button className="btn-primary" disabled={busy || !name.trim()}>
          Create group
          <Icon name="arrow" />
        </button>
      </form>
    </Screen>
  );
}
