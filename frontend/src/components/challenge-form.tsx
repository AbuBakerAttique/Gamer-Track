"use client";

import { useState } from "react";
import { db } from "@/lib/supabase";
import { ErrorNote, Segmented, useAction } from "./ui";

/**
 * Challenge a public player: pick the half length and send. No PSN ID is needed. Global play is
 * for 18 and over, so someone who has not said so yet ticks it here, in the same step.
 */
export function ChallengeForm({ username, adult, onDone }: { username: string; adult: boolean; onDone: () => Promise<void> | void }) {
  const [half, setHalf] = useState(4);
  const [over18, setOver18] = useState(false);
  const [sent, setSent] = useState(false);
  const { busy, error, run } = useAction();
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-2">
        <span className="label">Half length (minutes)</span>
        <Segmented label="Half length" value={half} onChange={setHalf} options={[3, 4, 5, 6].map((n) => ({ value: n, label: n }))} />
      </div>
      <p className="text-xs text-muted">If they accept, you arrange the match together. Each of you sees the other&apos;s PSN ID, if they added one.</p>
      {!adult && (
        <label className="flex min-h-11 items-center gap-3">
          <input type="checkbox" className="size-5 accent-accent" checked={over18} onChange={(e) => setOver18(e.target.checked)} />
          <span className="font-semibold">I am 18 or over</span>
        </label>
      )}
      {error && <ErrorNote message={error} />}
      <button
        className="btn-primary"
        disabled={busy || sent || (!adult && !over18)}
        onClick={() =>
          run(async () => {
            if (!adult) await db().confirmAdult();
            await db().sendChallenge(username, half);
            setSent(true);
            await onDone();
          })
        }
      >
        {sent ? "Challenge sent" : "Send challenge"}
      </button>
    </div>
  );
}
