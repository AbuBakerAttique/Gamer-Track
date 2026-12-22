"use client";

import { useParams } from "next/navigation";
import { useMemo, useState } from "react";
import { SignedIn } from "@/components/signed-in";
import { Confirm, Empty, ErrorNote, Screen, Segmented, Sheet, Spinner, TopBar, useAction } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { countryName } from "@/lib/countries";
import { globalTable, PROVISIONAL_UNTIL } from "@/lib/game/global";
import { db } from "@/lib/supabase";
import { useGlobal } from "@/lib/use-global";

/** A public global profile: rating, record, and challenge, block or report (PLAN.md phase 2). */
export default function ProfileScreen() {
  return <SignedIn>{() => <Profile />}</SignedIn>;
}

function Profile() {
  const { username } = useParams<{ username: string }>();
  const { profile } = useAuth();
  const g = useGlobal(true);
  const rows = useMemo(() => (g.data ? globalTable(g.data) : []), [g.data]);
  const name = decodeURIComponent(username).toLowerCase();
  if (!g.data || !g.me) {
    return (
      <Screen wide>
        <TopBar back="/global" title="Player" />
        {g.error ? <ErrorNote message={g.error} onRetry={g.reload} /> : <Spinner />}
      </Screen>
    );
  }
  const index = rows.findIndex((r) => r.username === name);
  const row = rows[index];
  const blocked = g.blocks.includes(name);
  const self = profile?.username === name;
  const open = g.challenges.find((c) => c.other === name && (c.status === "pending" || c.status === "accepted"));

  return (
    <Screen wide>
      <TopBar back="/global" title="Global" />
      {!row ? (
        <Empty title="Not a public player">This player has no public profile, or has hidden it.</Empty>
      ) : (
        <>
          <header className="flex flex-col gap-1">
            <h1 className="display truncate text-5xl">@{row.username}</h1>
            <p className="text-sm text-muted">
              {row.country ? countryName(row.country) : "Country not shown"} {self && "· you"}
            </p>
          </header>
          <section className="card grid grid-cols-3 gap-3 p-5 text-center">
            <Stat value={row.rating} label={row.provisional ? "rating, provisional" : "global rating"} />
            <Stat value={row.provisional ? "–" : index + 1} label={row.provisional ? `${PROVISIONAL_UNTIL - row.played} to rank` : "rank"} />
            <Stat value={`${row.won}-${row.drawn}-${row.lost}`} label="W-D-L" />
          </section>
          {!self && (
            <>
              {g.error && <ErrorNote message={g.error} />}
              {blocked ? (
                <p className="text-sm text-muted">You blocked this player. Unblock to challenge them.</p>
              ) : open ? (
                <p className="text-sm text-muted">You have an open challenge with @{row.username}. See it on the Global page.</p>
              ) : (
                <ChallengeButton username={row.username} canChallenge={g.me.adult && !!g.me.psnId} onDone={g.reload} />
              )}
              <SafetyButtons username={row.username} blocked={blocked} onDone={g.reload} />
            </>
          )}
        </>
      )}
    </Screen>
  );
}

function ChallengeButton({ username, canChallenge, onDone }: { username: string; canChallenge: boolean; onDone: () => Promise<void> }) {
  const [half, setHalf] = useState(4);
  const [sent, setSent] = useState(false);
  const { busy, error, run } = useAction();
  if (!canChallenge) return <p className="text-sm text-muted">To send a challenge, confirm you are 18 or over and add your PSN ID on the Global page.</p>;
  return (
    <section className="card flex flex-col gap-3 p-5">
      <h2 className="font-bold">Challenge @{username}</h2>
      <div className="flex flex-col gap-2">
        <span className="label">Half length (minutes)</span>
        <Segmented label="Half length" value={half} onChange={setHalf} options={[3, 4, 5, 6].map((n) => ({ value: n, label: n }))} />
      </div>
      <p className="text-xs text-muted">If they accept, you each see the other&apos;s PSN ID and arrange the match on PlayStation.</p>
      {error && <ErrorNote message={error} />}
      <button className="btn-primary" disabled={busy || sent} onClick={() => run(async () => (await db().sendChallenge(username, half), setSent(true), await onDone()))}>
        {sent ? "Challenge sent" : "Send challenge"}
      </button>
    </section>
  );
}

function SafetyButtons({ username, blocked, onDone }: { username: string; blocked: boolean; onDone: () => Promise<void> }) {
  const [confirmBlock, setConfirmBlock] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [reason, setReason] = useState("");
  const [reported, setReported] = useState(false);
  const { busy, error, run } = useAction();
  return (
    <div className="flex flex-col gap-2">
      <div className="grid grid-cols-2 gap-3">
        <button className="btn" onClick={() => (blocked ? run(async () => (await db().block(username, false), await onDone())) : setConfirmBlock(true))} disabled={busy}>
          {blocked ? "Unblock" : "Block"}
        </button>
        <button className="btn-danger" onClick={() => setReporting(true)} disabled={reported}>
          {reported ? "Reported" : "Report"}
        </button>
      </div>
      {error && <ErrorNote message={error} />}
      <Confirm
        open={confirmBlock}
        title={`Block @${username}?`}
        body="They cannot challenge you, open challenges between you are called off, and they leave your global table. They are not told."
        action="Block"
        onClose={() => setConfirmBlock(false)}
        onConfirm={async () => {
          await db().block(username, true);
          await onDone();
        }}
      />
      <Sheet open={reporting} onClose={() => setReporting(false)} title={`Report @${username}`}>
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            run(async () => {
              await db().report(username, reason);
              setReported(true);
              setReporting(false);
            });
          }}
        >
          <textarea className="field min-h-28" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} placeholder="What happened?" required />
          <p className="text-xs text-muted">Reports go to the people who run GameNight. You can also block this player.</p>
          {error && <ErrorNote message={error} />}
          <button className="btn-danger" disabled={busy || !reason.trim()}>
            Send report
          </button>
        </form>
      </Sheet>
    </div>
  );
}

function Stat({ value, label }: { value: React.ReactNode; label: string }) {
  return (
    <div className="flex flex-col">
      <span className="text-2xl font-black tabular-nums">{value}</span>
      <span className="text-[11px] text-muted">{label}</span>
    </div>
  );
}
