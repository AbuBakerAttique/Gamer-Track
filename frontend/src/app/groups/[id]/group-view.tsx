"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { api, type Group } from "@/lib/api";
import { Matches, Players, Table, Tonight } from "./tabs";

const TABS = ["Tonight", "Table", "Matches", "Players"] as const;

export default function GroupView() {
  const { id } = useParams<{ id: string }>();
  const [group, setGroup] = useState<Group | null>(null);
  const [tab, setTab] = useState<(typeof TABS)[number]>("Tonight");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<Group>(`/groups/${id}`).then(setGroup, (e: Error) => setError(e.message));
  }, [id]);

  /** Sends a change and shows the updated group. Resolves to false if it failed. */
  async function send(path: string, method: string, body?: unknown) {
    setBusy(true);
    setError("");
    try {
      setGroup(await api<Group>(`/groups/${id}${path}`, method, body));
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-5 px-5 py-8">
      <Link href="/" className="text-sm opacity-60">← My groups</Link>
      {error && <p role="alert" className="text-danger">{error}</p>}
      {!group && !error && <p>Loading…</p>}
      {group && (
        <>
          <h1 className="text-3xl font-black italic">{group.name}</h1>
          <nav className="card grid grid-cols-4 gap-1 !p-1">
            {TABS.map((t) => (
              <button key={t} onClick={() => setTab(t)} className={t === tab ? "button !px-1" : "rounded-xl py-2.5 opacity-60"}>
                {t}
              </button>
            ))}
          </nav>
          {tab === "Tonight" && <Tonight group={group} send={send} busy={busy} />}
          {tab === "Table" && <Table group={group} />}
          {tab === "Matches" && <Matches group={group} send={send} busy={busy} />}
          {tab === "Players" && <Players group={group} send={send} busy={busy} />}
        </>
      )}
    </main>
  );
}
