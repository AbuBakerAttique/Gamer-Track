"use client";

import { useState } from "react";
import { ErrorNote, Icon, Sheet, useAction } from "@/components/ui";
import { canDispute, matchStatus } from "@/lib/game/confirm";
import type { Match } from "@/lib/game/types";
import { db } from "@/lib/supabase";
import { useGroupContext } from "./context";

const score = (m: Pick<Match, "goalsA" | "goalsB">) => `${m.goalsA}-${m.goalsB}`;

/** "Unconfirmed" or "Disputed" next to a match; nothing once confirmed. */
export function StatusTag({ match }: { match: Match }) {
  const status = matchStatus(match, new Date().toISOString());
  if (status === "confirmed") return null;
  return <span className={status === "disputed" ? "tag border-danger/60 text-danger" : "tag text-muted"}>{status === "disputed" ? "Disputed" : "Unconfirmed"}</span>;
}

/** Results waiting for the caller to confirm or dispute (PLAN.md: Matches tab). */
export function ToConfirm() {
  const { view, data, name } = useGroupContext();
  const { busy, error, run } = useAction();
  const [disputing, setDisputing] = useState<Match | null>(null);
  const byId = new Map(data.matches.map((m) => [m.id, m]));
  const list = view.toConfirm.map((id) => byId.get(id)).filter((m): m is Match => !!m);
  if (!list.length) return null;
  const side = (ids: string[]) => ids.map(name).join(" & ");
  return (
    <section className="card flex flex-col gap-3 border border-accent/40 p-4">
      <h2 className="font-bold">Waiting for you to confirm</h2>
      {list.map((m) => (
        <div key={m.id} className="flex flex-col gap-2 rounded-2xl bg-raised p-3">
          <p className="text-sm">
            {side(m.sideA)} <b className="tabular-nums">{score(m)}</b> {side(m.sideB)}
          </p>
          <div className="flex gap-2">
            <button className="btn flex-1" disabled={busy} onClick={() => setDisputing(m)}>
              That&apos;s wrong
            </button>
            <button className="btn-primary flex-1" disabled={busy} onClick={() => run(() => db().confirmMatch(m.id))}>
              <Icon name="check" size={18} />
              Confirm
            </button>
          </div>
        </div>
      ))}
      <p className="text-xs text-muted">Results count straight away and confirm themselves after 24 hours.</p>
      {error && <ErrorNote message={error} />}
      <DisputeSheet match={disputing} onClose={() => setDisputing(null)} />
    </section>
  );
}

/** Admins: disputed matches, left out of ratings until settled. */
export function NeedsSettling() {
  const { view, data, name, admin, profiles } = useGroupContext();
  const { busy, error, run } = useAction();
  const [other, setOther] = useState<Match | null>(null);
  if (!admin) return null;
  const byId = new Map(data.matches.map((m) => [m.id, m]));
  const list = view.disputed.map((id) => byId.get(id)).filter((m): m is Match => !!m);
  if (!list.length) return null;
  const side = (ids: string[]) => ids.map(name).join(" & ");
  const who = (userId: string | null | undefined) => {
    const p = data.players.find((x) => x.userId && x.userId === userId);
    return p ? p.name : `@${profiles.get(userId ?? "")?.username ?? "someone"}`;
  };
  return (
    <section className="card flex flex-col gap-3 border border-danger/40 p-4">
      <h2 className="font-bold">Needs settling</h2>
      <p className="-mt-2 text-xs text-muted">Disputed matches are left out of the ratings until you settle them.</p>
      {list.map((m) => (
        <div key={m.id} className="flex flex-col gap-2 rounded-2xl bg-raised p-3">
          <p className="text-sm">
            {side(m.sideA)} <b className="tabular-nums">{score(m)}</b> {side(m.sideB)}
          </p>
          <p className="text-sm text-muted">
            {who(m.disputedBy)} says <b className="text-foreground tabular-nums">{m.disputeGoalsA}-{m.disputeGoalsB}</b>
            {m.disputeNote && `: “${m.disputeNote}”`}
          </p>
          <div className="grid grid-cols-3 gap-2">
            <button className="btn px-2 text-sm leading-tight" disabled={busy} onClick={() => run(() => db().settleDispute(m.id, "keep"))}>
              Keep {score(m)}
            </button>
            <button className="btn px-2 text-sm leading-tight" disabled={busy} onClick={() => run(() => db().settleDispute(m.id, "disputed"))}>
              Use {m.disputeGoalsA}-{m.disputeGoalsB}
            </button>
            <button className="btn px-2 text-sm leading-tight" disabled={busy} onClick={() => setOther(m)}>
              Other
            </button>
          </div>
        </div>
      ))}
      {error && <ErrorNote message={error} />}
      <ScoreSheet
        title="Settle with another score"
        action="Settle"
        match={other}
        onClose={() => setOther(null)}
        onSave={(a, b) => db().settleDispute(other!.id, "other", a, b)}
      />
    </section>
  );
}

/** A small "Dispute" button on a match row, for players in it. */
export function DisputeButton({ match }: { match: Match }) {
  const { data, userId } = useGroupContext();
  const [open, setOpen] = useState(false);
  if (!canDispute(data, match, userId, new Date().toISOString())) return null;
  return (
    <>
      <button className="btn-quiet min-h-9 px-2 text-xs" onClick={() => setOpen(true)}>
        Dispute
      </button>
      <DisputeSheet match={open ? match : null} onClose={() => setOpen(false)} />
    </>
  );
}

function DisputeSheet({ match, onClose }: { match: Match | null; onClose: () => void }) {
  return (
    <ScoreSheet
      title="What was the score?"
      action="Dispute"
      withNote
      match={match}
      onClose={onClose}
      onSave={(a, b, note) => db().disputeMatch(match!.id, a, b, note)}
    />
  );
}

function ScoreSheet({
  title,
  action,
  match,
  withNote,
  onClose,
  onSave,
}: {
  title: string;
  action: string;
  match: Match | null;
  withNote?: boolean;
  onClose: () => void;
  onSave: (goalsA: number, goalsB: number, note: string) => Promise<unknown>;
}) {
  return (
    <Sheet open={!!match} onClose={onClose} title={title}>
      {match && <ScoreForm key={match.id} match={match} action={action} withNote={withNote} onDone={onClose} onSave={onSave} />}
    </Sheet>
  );
}

function ScoreForm({
  match,
  action,
  withNote,
  onDone,
  onSave,
}: {
  match: Match;
  action: string;
  withNote?: boolean;
  onDone: () => void;
  onSave: (goalsA: number, goalsB: number, note: string) => Promise<unknown>;
}) {
  const { name } = useGroupContext();
  const [a, setA] = useState(match.goalsA);
  const [b, setB] = useState(match.goalsB);
  const [note, setNote] = useState("");
  const { busy, error, run } = useAction();
  const step = (value: number, set: (n: number) => void, label: string) => (
    <div className="flex items-center gap-1" role="group" aria-label={label}>
      <button type="button" className="btn size-11 p-0 text-xl" onClick={() => set(Math.max(0, value - 1))} aria-label={`${label}: one less`}>
        −
      </button>
      <span className="w-12 text-center text-3xl font-black tabular-nums">{value}</span>
      <button type="button" className="btn size-11 p-0 text-xl" onClick={() => set(Math.min(99, value + 1))} aria-label={`${label}: one more`}>
        +
      </button>
    </div>
  );
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        run(async () => {
          await onSave(a, b, note);
          onDone();
        });
      }}
    >
      <p className="text-sm text-muted">Recorded as {score(match)}.</p>
      {(
        [
          [match.sideA, a, setA],
          [match.sideB, b, setB],
        ] as const
      ).map(([ids, value, set], i) => (
        <div key={i} className="flex items-center justify-between gap-2 rounded-[20px] bg-raised p-3">
          <span className="min-w-0 truncate font-bold">{ids.map(name).join(" & ")}</span>
          {step(value, set, `Goals for ${ids.map(name).join(" & ")}`)}
        </div>
      ))}
      {withNote && (
        <input className="field" placeholder="What happened? (optional)" value={note} onChange={(e) => setNote(e.target.value)} maxLength={140} />
      )}
      {withNote && <p className="text-xs text-muted">The match leaves the ratings until an admin settles it.</p>}
      {error && <ErrorNote message={error} />}
      <button className="btn-primary" disabled={busy}>
        {action}
      </button>
    </form>
  );
}
