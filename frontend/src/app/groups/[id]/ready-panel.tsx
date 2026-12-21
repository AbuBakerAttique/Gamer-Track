"use client";

import { useState } from "react";
import { ErrorNote, Icon, useAction } from "@/components/ui";
import { db } from "@/lib/supabase";
import { useGroupContext } from "./context";
import { MatchSheet, type MatchDraft } from "./match-form";

const timeLeft = (until: string) => {
  const minutes = Math.max(0, Math.round((Date.parse(until) - Date.now()) / 60000));
  return minutes >= 60 ? `${Math.floor(minutes / 60)} h ${minutes % 60} min` : `${minutes} min`;
};

/**
 * Online play (PLAN.md flow 7): "Ready to play" for 3 hours, who else is ready, and a
 * suggested opponent. One player enters the result; the opponent confirms it on Matches.
 */
export function ReadyToPlay() {
  const { view, name } = useGroupContext();
  const { busy, error, run } = useAction();
  const [draft, setDraft] = useState<MatchDraft | null>(null);
  const mine = view.ready.find((r) => r.playerId === view.me);
  const others = view.ready.filter((r) => r.playerId !== view.me);
  const s = view.readySuggestion;

  return (
    <section className="card flex flex-col gap-3 p-5">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-lg font-bold">Playing online</h2>
        {mine && <span className="tag tag-live">Ready · {timeLeft(mine.until)}</span>}
      </div>
      {s && (
        <div className="flex flex-col gap-2 rounded-[20px] bg-raised p-4">
          <span className="label">Suggested opponent</span>
          <p className="display text-3xl">
            You <span className="italic text-muted">v</span> <span className="text-accent">{name(s.playerId)}</span>
          </p>
          <p className="text-sm">
            <span className="font-semibold text-accent">Why: </span>
            {s.reason}
          </p>
          <button className="btn-primary" onClick={() => setDraft({ sideA: [view.me], sideB: [s.playerId], size: 1 })}>
            Enter result
            <Icon name="arrow" />
          </button>
        </div>
      )}
      {others.length > 0 ? (
        <ul className="flex flex-col gap-1">
          {others.map((r) => (
            <li key={r.playerId} className="flex min-h-11 items-center gap-3 rounded-2xl bg-raised px-4">
              <span className="size-2 rounded-full bg-accent" aria-hidden />
              <span className="flex-1 font-semibold">{name(r.playerId)}</span>
              <span className="text-xs text-muted">ready for {timeLeft(r.until)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted">Nobody else is ready right now.</p>
      )}
      {error && <ErrorNote message={error} />}
      <button className={mine ? "btn" : "btn-primary"} disabled={busy} onClick={() => run(() => db().setReady(view.id, !mine))}>
        {mine ? "I'm not ready any more" : "Ready to play (3 hours)"}
      </button>
      <MatchSheet draft={draft} onClose={() => setDraft(null)} />
    </section>
  );
}
