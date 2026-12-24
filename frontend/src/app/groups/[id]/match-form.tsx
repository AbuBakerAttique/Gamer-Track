"use client";

import { useState } from "react";
import { ScanResultButton } from "@/components/scan-result";
import { Confirm, ErrorNote, Icon, Segmented, Sheet, useAction } from "@/components/ui";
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
        className="w-14 bg-transparent text-center text-4xl font-black tabular-nums outline-none"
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
  const edit = draft.edit;
  // The new match's id, chosen once when the form opens: sending the same result twice saves it once.
  const [newId] = useState(() => crypto.randomUUID());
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
  const [penalty, setPenalty] = useState<Side | null>(edit?.penaltyWinner ?? null);
  const [scanned, setScanned] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const { busy, error, run } = useAction();
  const size = draft.size;
  const level = goalsA === goalsB;

  const sideName = (ids: string[]) => ids.map(name).join(" & ") || "Pick players";

  const pickFor = (side: "a" | "b", slot: number, id: string) => {
    const set = side === "a" ? setSideA : setSideB;
    const next = [...(side === "a" ? pickedA : pickedB)];
    next[slot] = id;
    set(next);
  };

  const ready = sideA.length === size && sideB.length === size && new Set([...sideA, ...sideB]).size === size * 2;

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        run(async () => {
          const match = { sideA, sideB, goalsA, goalsB, halfLength: half, clubA, clubB, penaltyWinner: level ? penalty : null };
          // A new result with no connection waits on this phone and is sent once it's back
          // (its id makes a repeated send save it once). Edits need the connection.
          const keep = () =>
            queueResult({ kind: "match", id: newId, userId, groupId: view.id, createdAt: new Date().toISOString(), label: `${sideName(sideA)} ${goalsA}-${goalsB} ${sideName(sideB)}`, match });
          if (!edit && navigator.onLine === false) {
            await keep();
            return onDone();
          }
          try {
            await db().saveMatch(view.id, edit?.id ?? null, match, newId);
          } catch (e) {
            if (edit || !isConnectionProblem(e)) throw e;
            await keep();
            return onDone();
          }
          await reload();
          onDone();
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
          <Segmented<Side | "none">
            label="Penalty winner"
            value={penalty ?? "none"}
            onChange={(v) => setPenalty(v === "none" ? null : v)}
            options={[
              { value: "none", label: "No" },
              { value: "a", label: sideName(sideA) },
              { value: "b", label: sideName(sideB) },
            ]}
          />
        </div>
      )}

      {error && <ErrorNote message={error} />}
      <button className="btn-primary" disabled={busy || !ready}>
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
