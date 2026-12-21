"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api, type Group, type GroupSummary } from "@/lib/api";
import { APP_NAME } from "@/lib/brand";

export default function Home() {
  const router = useRouter();
  const [groups, setGroups] = useState<GroupSummary[]>([]);
  const [name, setName] = useState("");
  const [players, setPlayers] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<GroupSummary[]>("/groups").then(setGroups, (e: Error) => setError(e.message));
  }, []);

  async function create(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      const names = players.split(/[,\n]/).map((p) => p.trim()).filter(Boolean);
      const group = await api<Group>("/groups", "POST", { name, players: names });
      router.push(`/groups/${group.id}`);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-8 px-5 py-10">
      <header className="flex flex-col items-center gap-2 text-center">
        <span aria-hidden className="text-5xl">⚽</span>
        <h1 className="text-5xl font-black italic tracking-tight text-accent">{APP_NAME}</h1>
        <p className="opacity-70">Run your EA FC game night from one phone.</p>
      </header>

      {error && <p role="alert" className="text-danger">{error}</p>}

      {groups.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="heading">My groups</h2>
          {groups.map((g) => (
            <Link key={g.id} href={`/groups/${g.id}`} className="card flex justify-between transition hover:border-accent">
              <span>{g.name}</span>
              <span className="opacity-60">{g.players} players</span>
            </Link>
          ))}
        </section>
      )}

      <form onSubmit={create} className="card flex flex-col gap-3">
        <h2 className="heading">New group</h2>
        <input className="field" placeholder="Group name" value={name} onChange={(e) => setName(e.target.value)} required />
        <textarea className="field" rows={3} placeholder="Player names, separated by commas" value={players} onChange={(e) => setPlayers(e.target.value)} />
        <button className="button" disabled={busy}>Create group</button>
      </form>
    </main>
  );
}
