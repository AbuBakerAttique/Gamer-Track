"use client";

import { useState } from "react";
import { ScanResultButton } from "@/components/scan-result";
import { Confirm, ErrorNote, Icon, Segmented, Sheet, signed, useAction } from "@/components/ui";
import { LOSS_PENALTY, POINTS_PER_GOAL, WIN_BONUS, goalChange } from "@/lib/game/rankings";
import type { Match, Side, Size } from "@/lib/game/types";
import { isConnectionProblem, queueResult } from "@/lib/outbox";
import { db } from "@/lib/supabase";
import { useGroupContext } from "./context";

export type MatchDraft = { sideA: string[]; sideB: string[]; size: Size; edit?: Match };

/**
 * Enter or edit a result. Players come filled in from the suggestion; "change players"
 * lets them be picked by hand. Target: under ten seconds.
 */
export function MatchSheet({ draft, onClose }: { draft: MatchDraft | null; onClose: () => void }) {
  return (
    <Sheet open={!!draft} onClose={onClose} title={draft?.edit ? "Edit result" : "Full time"}>
      {draft && <MatchForm key={draft.edit?.id ?? draft.sideA.join() + draft.sideB.join()} draft={draft} onDone={onClose} />}
    </Sheet>
  );
}

function Stepper({ value, onChange, label }: { value: number; onChange: (n: number) => void; label: string }) {
  return (
    <div className="flex items-center gap-1" role="group" aria-label={label}>
      <button type="button" className="btn size-11 p-0 text-xl" onClick={() => onChange(Math.max(0, value - 1))} aria-label={`${label}: one less`}>
        −
      </button>
      <input
        className="w-14 bg-transparent text-center text-4xl num outline-none"
        inputMode="numeric"
        value={value}
        onChange={(e) => onChange(Math.min(99, Number(e.target.value.replace(/\D/g, "")) || 0))}
        aria-label={label}
      />
      <button type="button" className="btn size-11 p-0 text-xl" onClick={() => onChange(Math.min(99, value + 1))} aria-label={`${label}: one more`}>
        +
      </button>
    </div>
  );
}

/** One dropdown per player slot, home and away. Empty slots are "". */
function SlotPickers({
  size,
  pickedA,
  pickedB,
  onPick,
  only,
}: {
  size: Size;
  pickedA: string[];
  pickedB: string[];
  onPick: (side: "a" | "b", slot: number, id: string) => void;
  /** Offer only these players (tonight: who is here). */
  only?: string[];
}) {
  const { view } = useGroupContext();
  const choices = view.players.filter((p) => !p.removed && (!only || only.includes(p.id)));
  return (
    <div className="flex flex-col gap-3">
      {(["a", "b"] as const).map((side) => (
        <fieldset key={side} className="flex flex-col gap-2">
          <legend className="label mb-1">{side === "a" ? "Home side" : "Away side"}</legend>
          {Array.from({ length: size }, (_, slot) => (
            <select
              key={slot}
              className="field"
              value={(side === "a" ? pickedA : pickedB)[slot] ?? ""}
              onChange={(e) => onPick(side, slot, e.target.value)}
              aria-label={`${side === "a" ? "Home" : "Away"} player ${slot + 1}`}
            >
              <option value="">Pick a player</option>
              {choices.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          ))}
        </fieldset>
      ))}
    </div>
  );
}

/**
 * Admins: choose who plays now instead of the suggestion, for everyone (phones and the TV).
 * Saves no result: that is entered after the match from "Enter result".
 */
export function PickPlayersSheet({
  open,
  size,
  current,
  only,
  onPick,
  onClose,
}: {
  open: boolean;
  size: Size;
  current: { sideA: string[]; sideB: string[] };
  only: string[];
  onPick: (sides: { sideA: string[]; sideB: string[] }) => Promise<void>;
  onClose: () => void;
}) {
  return (
    <Sheet open={open} onClose={onClose} title="Who is playing now?">
      {/* Mounted fresh each time it opens, so a refresh while picking keeps the picks. */}
      {open && <PickPlayersForm size={size} current={current} only={only} onPick={onPick} onClose={onClose} />}
    </Sheet>
  );
}

function PickPlayersForm({
  size,
  current,
  only,
  onPick,
  onClose,
}: {
  size: Size;
  current: { sideA: string[]; sideB: string[] };
  only: string[];
  onPick: (sides: { sideA: string[]; sideB: string[] }) => Promise<void>;
  onClose: () => void;
}) {
  const { busy, error, run } = useAction();
  const slots = (ids: string[]) => Array.from({ length: size }, (_, i) => ids[i] ?? "");
  const [pickedA, setPickedA] = useState(() => slots(current.sideA));
  const [pickedB, setPickedB] = useState(() => slots(current.sideB));
  const sideA = pickedA.filter(Boolean);
  const sideB = pickedB.filter(Boolean);
  const ready = sideA.length === size && sideB.length === size && new Set([...sideA, ...sideB]).size === size * 2;
  const pick = (side: "a" | "b", slot: number, id: string) => {
    const next = [...(side === "a" ? pickedA : pickedB)];
    next[slot] = id;
    (side === "a" ? setPickedA : setPickedB)(next);
  };
  return (
    <div className="flex flex-col gap-4">
      <SlotPickers size={size} pickedA={pickedA} pickedB={pickedB} onPick={pick} only={only} />
      {!ready && sideA.length === size && sideB.length === size && <p className="text-sm text-muted">Pick a different player for each place.</p>}
      <button
        type="button"
        className="btn-primary"
        disabled={!ready || busy}
        onClick={() =>
          run(async () => {
            await onPick({ sideA, sideB });
            onClose();
          })
        }
      >
        <Icon name="check" />
        Play this match
      </button>
      {error && <ErrorNote message={error} />}
      <p className="text-center text-xs text-muted">Shows on every phone and the TV. No result is saved: enter it after the match.</p>
    </div>
  );
}

function MatchForm({ draft, onDone }: { draft: MatchDraft; onDone: () => void }) {
  const { view, name, admin, reload, userId } = useGroupContext();
  // The new match's id and when it was entered, fixed when the form opens: sending the same result
  // again (a retry, or later from the outbox) saves it once.
  const [newId] = useState(() => crypto.randomUUID());
  const edit = draft.edit;
  // Kept one entry per slot ("" while empty), so picking the second slot first stays in the second slot.
  const slots = (ids: string[]) => Array.from({ length: draft.size }, (_, i) => ids[i] ?? "");
  const [pickedA, setSideA] = useState(() => slots(draft.sideA));
  const [pickedB, setSideB] = useState(() => slots(draft.sideB));
  const sideA = pickedA.filter(Boolean);
  const sideB = pickedB.filter(Boolean);
  const [picking, setPicking] = useState(!draft.sideA.length);
  const [goalsA, setGoalsA] = useState(edit?.goalsA ?? 0);
  const [goalsB, setGoalsB] = useState(edit?.goalsB ?? 0);
  const [clubA, setClubA] = useState(edit?.clubA ?? "");
  const [clubB, setClubB] = useState(edit?.clubB ?? "");
  const [half, setHalf] = useState(edit?.halfLength ?? view.defaultHalfLength);
  // A level match: was there a shootout, and its score. The winner comes from the score.
  const [shootout, setShootout] = useState(!!edit?.penaltyWinner);
  const [pensA, setPensA] = useState(edit?.penaltiesA ?? 0);
  const [pensB, setPensB] = useState(edit?.penaltiesB ?? 0);
  const [scanned, setScanned] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const { busy, error, run } = useAction();
  const size = draft.size;
  const level = goalsA === goalsB;
  const penalty: Side | null = level && shootout && pensA !== pensB ? (pensA > pensB ? "a" : "b") : null;
  const pensMissing = level && shootout && pensA === pensB;

  const sideName = (ids: string[]) => ids.map(name).join(" & ") || "Pick players";
  // Rating points this score gives each side: +5 a goal, +10 for a win, -10 for a loss.
  const pointsA = goalChange(goalsA, goalsB);
  const pointsB = goalChange(goalsB, goalsA);
  // After saving a new result: the score and the points, then Done.
  const [saved, setSaved] = useState<{ sideA: string[]; sideB: string[]; goalsA: number; goalsB: number } | null>(null);

  const pickFor = (side: "a" | "b", slot: number, id: string) => {
    const set = side === "a" ? setSideA : setSideB;
    const next = [...(side === "a" ? pickedA : pickedB)];
    next[slot] = id;
    set(next);
  };

  const ready = sideA.length === size && sideB.length === size && new Set([...sideA, ...sideB]).size === size * 2;

  if (saved) {
    const rows: [string[], number, number, number][] = [
      [saved.sideA, saved.goalsA, saved.goalsB, goalChange(saved.goalsA, saved.goalsB)],
      [saved.sideB, saved.goalsB, saved.goalsA, goalChange(saved.goalsB, saved.goalsA)],
    ];
    return (
      <div className="flex flex-col gap-4" role="status">
        <p className="display text-center text-3xl">
          {sideName(saved.sideA)} <span className="glow tabular-nums">{saved.goalsA}-{saved.goalsB}</span> {sideName(saved.sideB)}
        </p>
        <div className="flex flex-col gap-2">
          {rows.map(([ids, gf, ga, pts]) => (
            <div key={ids.join()} className="flex items-center gap-3 rounded-[20px] bg-raised p-4">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-lg font-bold">{sideName(ids)}</span>
                <span className="text-xs text-muted">
                  {gf} {gf === 1 ? "goal" : "goals"} × {POINTS_PER_GOAL} = {gf * POINTS_PER_GOAL}
                  {gf > ga ? ` · win +${WIN_BONUS}` : gf < ga ? ` · loss −${LOSS_PENALTY}` : " · draw"}
                </span>
              </span>
              <span className={`display text-3xl tabular-nums ${pts >= 0 ? "text-gain" : "text-danger"}`}>{signed(pts)}</span>
            </div>
          ))}
        </div>
        {size === 2 && <p className="text-center text-xs text-muted">Each teammate gets their side&apos;s points.</p>}
        <button type="button" className="btn-primary" onClick={onDone}>
          Done
        </button>
      </div>
    );
  }

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        run(async () => {
          const match = {
            sideA,
            sideB,
            goalsA,
            goalsB,
            halfLength: half,
            clubA,
            clubB,
            penaltyWinner: penalty,
            penaltiesA: penalty ? pensA : null,
            penaltiesB: penalty ? pensB : null,
          };
          if (edit) {
            await db().saveMatch(view.id, edit.id, match);
          } else {
            // With no connection, a new result waits on this phone and is sent once it's back.
            const played = new Date().toISOString();
            const keep = async () => {
              await queueResult({ kind: "match", id: newId, userId, groupId: view.id, createdAt: played, label: `${sideName(sideA)} ${goalsA}-${goalsB} ${sideName(sideB)}`, match });
              onDone();
            };
            if (navigator.onLine === false) return keep();
            try {
              await db().saveMatchOnce(view.id, match, newId, played);
            } catch (e) {
              if (!isConnectionProblem(e)) throw e;
              return keep();
            }
          }
          await reload();
          if (edit) onDone();
          else setSaved({ sideA, sideB, goalsA, goalsB });
        });
      }}
    >
      {picking ? (
        <SlotPickers size={size} pickedA={pickedA} pickedB={pickedB} onPick={pickFor} />
      ) : (
        admin && (
          <button type="button" className="btn-quiet self-start -ml-3" onClick={() => setPicking(true)}>
            <Icon name="swap" size={18} />
            Change players
          </button>
        )
      )}

      {!edit && (
        <ScanResultButton
          onResult={(r) => {
            setGoalsA(r.goalsA);
            setGoalsB(r.goalsB);
            if (r.clubA) setClubA(r.clubA);
            if (r.clubB) setClubB(r.clubB);
            setScanned(true);
          }}
        />
      )}
      {scanned && (
        <p role="status" className="rounded-2xl border border-accent/40 p-3 text-sm">
          Read from the photo. Check the score and clubs, and that home and away are the right way round, before saving.
        </p>
      )}
      {(["a", "b"] as const).map((side) => (
        <div key={side} className="flex flex-col gap-2 rounded-[20px] bg-raised p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="min-w-0 truncate text-lg font-bold">{sideName(side === "a" ? sideA : sideB)}</span>
            <Stepper value={side === "a" ? goalsA : goalsB} onChange={side === "a" ? setGoalsA : setGoalsB} label={`Goals for ${sideName(side === "a" ? sideA : sideB)}`} />
          </div>
          <input
            className="field min-h-10 py-2 text-sm"
            placeholder="Club (optional)"
            value={side === "a" ? clubA : clubB}
            onChange={(e) => (side === "a" ? setClubA : setClubB)(e.target.value)}
            maxLength={40}
          />
        </div>
      ))}

      <div className="flex flex-col gap-2">
        <span className="label">Half length (minutes)</span>
        <Segmented label="Half length" value={half} onChange={setHalf} options={[3, 4, 5, 6].map((n) => ({ value: n, label: n }))} />
      </div>

      {level && (
        <div className="flex flex-col gap-2">
          <span className="label">Level at full time. Penalties? (winner gets 1 extra point)</span>
          <Segmented<"no" | "yes">
            label="Penalties"
            value={shootout ? "yes" : "no"}
            onChange={(v) => setShootout(v === "yes")}
            options={[
              { value: "no", label: "No, a draw" },
              { value: "yes", label: "Yes, penalties" },
            ]}
          />
          {shootout && (
            <div className="flex flex-col gap-2 rounded-[20px] bg-raised p-3">
              <span className="label">Penalty score</span>
              {(["a", "b"] as const).map((side) => (
                <div key={side} className="flex items-center justify-between gap-2">
                  <span className="min-w-0 truncate font-semibold">{sideName(side === "a" ? sideA : sideB)}</span>
                  <Stepper value={side === "a" ? pensA : pensB} onChange={side === "a" ? setPensA : setPensB} label={`Penalties scored by ${sideName(side === "a" ? sideA : sideB)}`} />
                </div>
              ))}
              <p className="text-xs text-muted" role="status">
                {penalty
                  ? `${sideName(penalty === "a" ? sideA : sideB)} win the shootout. Shootout goals do not count as goals; the match stays a draw for ratings.`
                  : "A shootout needs a winner: enter the score."}
              </p>
            </div>
          )}
        </div>
      )}

      {ready && (
        <p className="rounded-2xl bg-raised p-3 text-center text-sm" role="status">
          <span className="text-muted">Rating points: </span>
          <b>
            {sideName(sideA)} <span className={pointsA >= 0 ? "text-gain" : "text-danger"}>{signed(pointsA)}</span>
          </b>
          <span className="text-muted"> · </span>
          <b>
            {sideName(sideB)} <span className={pointsB >= 0 ? "text-gain" : "text-danger"}>{signed(pointsB)}</span>
          </b>
        </p>
      )}
      {error && <ErrorNote message={error} />}
      <button className="btn-primary" disabled={busy || !ready || pensMissing}>
        <Icon name="check" />
        {edit ? "Save changes" : "Save"}
      </button>
      {!edit && <p className="text-center text-xs text-muted">Counts straight away. The table updates for everyone.</p>}

      {edit && admin && (
        <>
          <button type="button" className="btn-danger" onClick={() => setConfirmDelete(true)}>
            <Icon name="trash" size={18} />
            Delete match
          </button>
          <Confirm
            open={confirmDelete}
            title="Delete this match?"
            body={`${sideName(edit.sideA)} ${edit.goalsA}-${edit.goalsB} ${sideName(edit.sideB)}. Ratings, streaks and badges are worked out again without it.`}
            action="Delete"
            onClose={() => setConfirmDelete(false)}
            onConfirm={async () => {
              await db().deleteMatch(edit.id);
              await reload();
              onDone();
            }}
          />
        </>
      )}
    </form>
  );
}
