"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { ChallengeForm } from "@/components/challenge-form";
import { OfflineBar } from "@/components/offline-bar";
import { ShareCardButton } from "@/components/share-card";
import { SignedIn } from "@/components/signed-in";
import { Confirm, Crown, Empty, ErrorNote, Icon, Medal, Screen, Sheet, Spinner, TopBar, useAction } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { countries, countryFlag, countryName } from "@/lib/countries";
import { plural } from "@/lib/format";
import { globalTable, PROVISIONAL_UNTIL, timeLeft, type Challenge, type GlobalRow, type MyGlobal } from "@/lib/game/global";
import { useSharingConfigured } from "@/lib/share";
import { db } from "@/lib/supabase";
import { useGlobal } from "@/lib/use-global";

/** Global play (PLAN.md phase 2): your profile, challenges, and the global table. 18 and over. */
export default function GlobalScreen({ publicTable }: { publicTable?: React.ReactNode }) {
  const { ready, userId } = useAuth();
  if (!ready) return <Spinner />;
  // Signed out: the public top players and a way in, instead of sending them back home.
  if (!userId) return <PublicGlobal table={publicTable} />;
  return <SignedIn>{() => <Global />}</SignedIn>;
}

function PublicGlobal({ table }: { table?: React.ReactNode }) {
  return (
    <Screen>
      <TopBar back="/" title="Global table" />
      <p className="text-muted">Players worldwide who turned on their public profile, ranked by their rating from confirmed 1v1 games.</p>
      {table}
      <Link href="/#start" className="btn-primary">
        Sign in to join the table
        <Icon name="arrow" />
      </Link>
    </Screen>
  );
}

function Global() {
  const g = useGlobal(true);
  const { profile } = useAuth();
  // Bumped by the My ranking chip: the table scrolls to your row and marks it.
  const [jump, setJump] = useState(0);
  const rows = useMemo(() => (g.data ? globalTable(g.data) : []), [g.data]);
  if (!g.me || !g.data) {
    return (
      <Screen wide>
        <TopBar back="/?all=1" title="Global" />
        {g.error ? <ErrorNote message={g.error} onRetry={g.reload} /> : <Spinner />}
      </Screen>
    );
  }
  const index = rows.findIndex((r) => r.username === profile?.username);
  const mine = index >= 0 ? rows[index] : undefined;
  // The same rule as the home page's ranking card: your place among everyone ranked.
  const place = mine && !mine.provisional ? index + 1 : null;
  return (
    <Screen wide>
      <TopBar back="/?all=1" title="Global" />
      <OfflineBar savedAt={g.savedAt} />
      <h1 className="display text-5xl">
        Play the <span className="glow">world</span>
      </h1>
      <p className="-mt-3 text-sm text-muted">
        Challenge any public player and play on PS5. Confirmed 1v1 results count: challenges, and group games against other players with a public profile (not guests or 2v2). At most 3 games against the same player count each month.
      </p>
      {g.error && <ErrorNote message={g.error} onRetry={g.reload} />}
      {!g.me.adult ? (
        <AgeCheck onDone={g.reload} />
      ) : g.me.publicProfile ? (
        <MyPlace me={g.me} row={mine} place={place} ranked={rows.filter((r) => !r.provisional).length} onJump={() => setJump((j) => j + 1)} onDone={g.reload} />
      ) : (
        <JoinTable me={g.me} onDone={g.reload} />
      )}
      {g.me.publicProfile && mine && <MyCards />}
      <Challenges list={g.challenges} onDone={g.reload} />
      <GlobalTable
        rows={rows.filter((r) => !g.blocks.includes(r.username))}
        me={profile?.username ?? ""}
        jump={jump}
        open={new Set(g.challenges.filter((c) => c.status === "pending" || c.status === "accepted").map((c) => c.other))}
        adult={g.me.adult}
        onDone={g.reload}
      />
    </Screen>
  );
}

function AgeCheck({ onDone }: { onDone: () => Promise<void> }) {
  const [checked, setChecked] = useState(false);
  const { busy, error, run } = useAction();
  return (
    <section className="card flex flex-col gap-3 p-5">
      <h2 className="text-lg font-bold">Global play is for 18 and over</h2>
      <p className="text-sm text-muted">You can be challenged by players you do not know, and you share your PSN ID with the players you play. Groups are not affected.</p>
      <label className="flex min-h-11 items-center gap-3">
        <input type="checkbox" className="size-5 accent-accent" checked={checked} onChange={(e) => setChecked(e.target.checked)} />
        <span className="font-semibold">I am 18 or over</span>
      </label>
      {error && <ErrorNote message={error} />}
      <button className="btn-primary" disabled={!checked || busy} onClick={() => run(async () => (await db().confirmAdult(), await onDone()))}>
        Continue
      </button>
    </section>
  );
}

/** Not on the global table yet: join it (18+ is checked before this shows). */
function JoinTable({ me, onDone }: { me: MyGlobal; onDone: () => Promise<void> }) {
  const [country, setCountry] = useState(me.country);
  const [psn, setPsn] = useState(me.psnId);
  const { busy, error, run } = useAction();
  return (
    <form
      className="card flex flex-col gap-3 p-5"
      onSubmit={(e) => {
        e.preventDefault();
        if (busy) return;
        run(async () => {
          await db().setGlobalProfile(true, country, psn);
          await onDone();
        });
      }}
    >
      <h2 className="text-lg font-bold">Join the global table</h2>
      <p className="text-sm text-muted">Shows your username, country, global rating and record to everyone, and lets other players challenge you. You can leave any time.</p>
      <ProfileFields country={country} setCountry={setCountry} psn={psn} setPsn={setPsn} />
      {error && <ErrorNote message={error} />}
      <button className="btn-primary" disabled={busy}>
        <Icon name="globe" size={18} />
        {busy ? "Joining…" : "Join the global table"}
      </button>
    </form>
  );
}

/** On the global table: your ranking as a chip, and your profile folded away under "Edit profile". */
function MyPlace({ me, row, place, ranked, onJump, onDone }: { me: MyGlobal; row: GlobalRow | undefined; place: number | null; ranked: number; onJump: () => void; onDone: () => Promise<void> }) {
  const toGo = row ? PROVISIONAL_UNTIL - row.played : PROVISIONAL_UNTIL;
  const text = place ? `#${place} of ${ranked} in the world` : `${plural(toGo, "match", "matches")} to a place`;
  return (
    <section className="flex flex-col gap-3">
      <button
        type="button"
        className="inline-flex min-h-11 items-center gap-2 self-start text-sm font-bold transition active:scale-[0.97]"
        onClick={onJump}
        disabled={!row}
        aria-label={`My ranking: ${text}. Show my row`}
      >
        <Icon name="trophy" size={20} />
        <span>
          My ranking <span className="font-semibold text-muted">· {text}</span>
        </span>
      </button>
      <EditProfile me={me} onDone={onDone} />
    </section>
  );
}

function EditProfile({ me, onDone }: { me: MyGlobal; onDone: () => Promise<void> }) {
  const [country, setCountry] = useState(me.country);
  const [psn, setPsn] = useState(me.psnId);
  const [saved, setSaved] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const { busy, error, run } = useAction();
  const changed = country !== me.country || psn !== me.psnId;
  return (
    <details className="card group p-0 [&_summary::-webkit-details-marker]:hidden">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 px-5 py-3 font-bold">
        Edit profile
        <Icon name="arrow" size={16} className="rotate-90 text-muted transition group-open:-rotate-90" />
      </summary>
      <form
        className="flex flex-col gap-3 px-5 pb-5"
        onSubmit={(e) => {
          e.preventDefault();
          if (busy || !changed) return;
          run(async () => {
            await db().setGlobalProfile(true, country, psn);
            await onDone();
            setSaved(true);
          });
        }}
        onChange={() => setSaved(false)}
      >
        <ProfileFields country={country} setCountry={setCountry} psn={psn} setPsn={setPsn} />
        {error && <ErrorNote message={error} />}
        <button className="btn" disabled={busy || !changed}>
          {saved && !changed ? "Saved" : "Save"}
        </button>
        <button type="button" className="btn-quiet self-center text-sm text-danger" onClick={() => setLeaving(true)}>
          Leave the global table
        </button>
      </form>
      <Confirm
        open={leaving}
        title="Leave the global table?"
        body="You stop showing on the global table and nobody can challenge you. Open challenges are cancelled. You can join again any time."
        action="Leave"
        onClose={() => setLeaving(false)}
        onConfirm={async () => {
          await db().setGlobalProfile(false, me.country, me.psnId);
          await onDone();
        }}
      />
    </details>
  );
}

function ProfileFields({ country, setCountry, psn, setPsn }: { country: string; setCountry: (v: string) => void; psn: string; setPsn: (v: string) => void }) {
  const list = useMemo(() => countries(), []);
  return (
    <>
      <label className="flex flex-col gap-2">
        <span className="label">Country</span>
        <select className="field select" value={country} onChange={(e) => setCountry(e.target.value)}>
          <option value="">Not shown</option>
          {list.map((c) => (
            <option key={c.code} value={c.code}>
              {c.name}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-2">
        <span className="label">
          PSN ID <span className="font-normal normal-case tracking-normal">(optional)</span>
        </span>
        <input className="field" value={psn} onChange={(e) => setPsn(e.target.value.trim())} maxLength={16} placeholder="Your PlayStation name" autoComplete="off" />
        <span className="text-xs text-muted">
          No PSN ID? You can still challenge and be challenged, and your group games against other public players count. If you add one, it is only shown to a player once
          you both agree to a challenge.
        </span>
      </label>
    </>
  );
}

/** Your player and rank cards, built by the server from the real global table. */
function MyCards() {
  if (!useSharingConfigured()) return null;
  return (
    <section className="flex flex-col gap-2">
      <h2 className="label">Share for stories and status</h2>
      <div className="grid grid-cols-2 gap-3">
        <ShareCardButton title="Player card" label="Player card" portrait request={() => ({ kind: "player" })} />
        <ShareCardButton title="Rank card" label="Rank card" portrait request={() => ({ kind: "rank" })} />
      </div>
    </section>
  );
}

function Challenges({ list, onDone }: { list: Challenge[]; onDone: () => Promise<void> }) {
  const open = list.filter((c) => c.status === "pending" || c.status === "accepted");
  const recent = list.filter((c) => c.status === "done").slice(0, 5);
  return (
    <section className="flex flex-col gap-2">
      <h2 className="label">Challenges</h2>
      {open.length === 0 && <p className="text-sm text-muted">No open challenges. Pick a player in the table to challenge them.</p>}
      {open.map((c) => (
        <ChallengeCard key={c.id} c={c} onDone={onDone} />
      ))}
      {recent.length > 0 && (
        <ul className="flex flex-col gap-1">
          {recent.map((c) => (
            <li key={c.id} className="flex min-h-11 items-center gap-2 rounded-2xl bg-surface px-4 text-sm">
              <span className="flex-1">
                You <b className="tabular-nums">{c.myGoals}-{c.theirGoals}</b> @{c.other}
              </span>
              <span className="text-xs text-muted">confirmed</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function ChallengeCard({ c, onDone }: { c: Challenge; onDone: () => Promise<void> }) {
  const { busy, error, run } = useAction();
  const [mine, setMine] = useState(0);
  const [theirs, setTheirs] = useState(0);
  const act = (fn: () => Promise<unknown>) => run(async () => (await fn(), await onDone()));
  const waitingForMe = c.status === "accepted" && c.myGoals !== null && !c.enteredByMe;
  const left = c.deadline ? timeLeft(c.deadline, new Date().toISOString()) : null;
  const hint = !left
    ? null
    : c.status === "pending"
      ? `Expires in ${left} if not answered.`
      : c.myGoals === null
        ? `Play within ${left}, or the challenge expires.`
        : waitingForMe
          ? `This score counts in ${left} unless you send it back.`
          : `It counts in ${left} if @${c.other} does not answer.`;
  return (
    <div className="card flex flex-col gap-3 p-4">
      <div className="flex items-center justify-between gap-2">
        <Link href={`/u/${c.other}`} className="font-bold">
          {c.mine ? "You challenged" : "From"} @{c.other}
        </Link>
        <span className={c.status === "accepted" ? "tag tag-live tag-plain" : "tag"}>{c.status === "accepted" ? "On" : "Waiting"}</span>
      </div>
      {c.status === "pending" &&
        (c.mine ? (
          <button className="btn" disabled={busy} onClick={() => act(() => db().cancelChallenge(c.id))}>
            Call it off
          </button>
        ) : (
          <div className="flex gap-2">
            <button className="btn flex-1" disabled={busy} onClick={() => act(() => db().respondChallenge(c.id, false))}>
              No thanks
            </button>
            <button className="btn-primary flex-1" disabled={busy} onClick={() => act(() => db().respondChallenge(c.id, true))}>
              Accept
            </button>
          </div>
        ))}
      {c.status === "accepted" && (
        <>
          <p className="text-sm">
            {c.psnId ? (
              <>
                Add <b className="select-all">{c.psnId}</b> on PlayStation, play one match with {c.halfLength} minute halves, then enter the score.
              </>
            ) : (
              <>
                @{c.other} has not added a PSN ID, so arrange the match with them another way. Play one match with {c.halfLength} minute halves, then enter the score.
              </>
            )}
          </p>
          {c.myGoals === null ? (
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2 text-sm">
                <span>You</span>
                <Goals value={mine} onChange={setMine} label="Your goals" />
              </div>
              <div className="flex items-center justify-between gap-2 text-sm">
                <span>@{c.other}</span>
                <Goals value={theirs} onChange={setTheirs} label={`Goals for @${c.other}`} />
              </div>
              <button className="btn-primary" disabled={busy} onClick={() => act(() => db().enterChallengeResult(c.id, mine, theirs))}>
                Save result
              </button>
            </div>
          ) : waitingForMe ? (
            <div className="flex flex-col gap-2">
              <p className="text-sm">
                @{c.other} says you {c.myGoals! > c.theirGoals! ? "won" : c.myGoals! < c.theirGoals! ? "lost" : "drew"}{" "}
                <b className="tabular-nums">
                  {c.myGoals}-{c.theirGoals}
                </b>
                .
              </p>
              <div className="flex gap-2">
                <button className="btn flex-1" disabled={busy} onClick={() => act(() => db().confirmChallengeResult(c.id, false))}>
                  That&apos;s wrong
                </button>
                <button className="btn-primary flex-1" disabled={busy} onClick={() => act(() => db().confirmChallengeResult(c.id, true))}>
                  Confirm
                </button>
              </div>
            </div>
          ) : (
            <p className="text-sm text-muted">
              You entered {c.myGoals}-{c.theirGoals}. Waiting for @{c.other} to confirm.
            </p>
          )}
          {c.myGoals === null && (
            <button className="btn-quiet self-start -ml-3 text-sm" disabled={busy} onClick={() => act(() => db().cancelChallenge(c.id))}>
              Call it off
            </button>
          )}
        </>
      )}
      {hint && <p className="text-xs text-muted">{hint}</p>}
      {error && <ErrorNote message={error} />}
    </div>
  );
}

function Goals({ value, onChange, label }: { value: number; onChange: (n: number) => void; label: string }) {
  return (
    <div className="flex items-center gap-1" role="group" aria-label={label}>
      <button type="button" className="btn size-11 p-0 text-xl" onClick={() => onChange(Math.max(0, value - 1))} aria-label={`${label}: one less`}>
        −
      </button>
      <span className="w-10 text-center text-2xl num">{value}</span>
      <button type="button" className="btn size-11 p-0 text-xl" onClick={() => onChange(Math.min(99, value + 1))} aria-label={`${label}: one more`}>
        +
      </button>
    </div>
  );
}

function GlobalTable({
  rows,
  me,
  jump,
  open,
  adult,
  onDone,
}: {
  rows: GlobalRow[];
  me: string;
  jump: number;
  /** Players you already have an open challenge with. */
  open: Set<string>;
  adult: boolean;
  onDone: () => Promise<void>;
}) {
  const [country, setCountry] = useState("");
  // The player being challenged from the table, in a sheet.
  const [challenging, setChallenging] = useState<string | null>(null);
  const present = useMemo(() => [...new Set(rows.map((r) => r.country).filter(Boolean))].map((code) => ({ code, name: countryName(code) })).sort((x, y) => x.name.localeCompare(y.name)), [rows]);
  const shown = country ? rows.filter((r) => r.country === country) : rows;
  // From the home page's ranking (/global#me) or the My ranking chip: jump to your row and mark it for a moment.
  const [flash, setFlash] = useState(false);
  const hasMe = rows.some((r) => r.username === me);
  useEffect(() => {
    if (!hasMe || (jump === 0 && location.hash !== "#me")) return;
    // A country filter may hide your row: show everyone first.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setCountry("");
    const frame = requestAnimationFrame(() => document.getElementById("me")?.scrollIntoView({ behavior: "smooth", block: "center" }));
    // Marking the row once it is on screen, after the jump.
    setFlash(true);
    const t = setTimeout(() => setFlash(false), 2500);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(t);
    };
  }, [hasMe, jump]);
  return (
    <section className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <h2 className="label shrink-0">Global table</h2>
        <select className="field min-h-9 w-auto max-w-[60%] py-1 text-sm" value={country} onChange={(e) => setCountry(e.target.value)} aria-label="Country">
          <option value="">Everywhere</option>
          {present.map((c) => (
            <option key={c.code} value={c.code}>
              {c.name}
            </option>
          ))}
        </select>
      </div>
      {shown.length === 0 ? (
        <Empty title="No public players yet" />
      ) : (
        <ol className="flex flex-col gap-1">
          <li className="flex items-center gap-2 px-3 text-[11px] font-bold tracking-wide text-muted uppercase sm:gap-3 sm:px-4" aria-hidden>
            <span className="w-7">#</span>
            <span className="flex-1">Player</span>
            <span className="w-6" />
            <span className="hidden sm:inline" title="Wins - draws - losses">W-D-L</span>
            <span className="w-8 text-right" title="Points">Pts</span>
            <span className="w-12 text-right">Rating</span>
            <span className="hidden w-3.5 sm:inline" />
            <span className="w-24 sm:w-28" />
          </li>
          {shown.map((r, i) => (
            <li key={r.id} id={r.username === me ? "me" : undefined} className="flex scroll-mt-24 items-center gap-2">
              <Link
                href={`/u/${r.username}`}
                className={`flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-2xl px-3 py-1.5 text-sm transition-shadow duration-500 sm:gap-3 sm:px-4 ${r.username === me ? "bg-foreground/10" : "bg-surface"} ${r.username === me && flash ? "ring-2 ring-accent" : ""}`}
              >
                <span className="w-7 num font-semibold">
                  {r.played > 0 ? <Medal rank={i + 1} /> : <span className="text-muted">{i + 1}</span>}
                </span>
                {/* Phones: W-D-L sits under the name, so the name keeps its room. */}
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className={`truncate font-semibold ${i === 0 && r.played > 0 ? "text-gold" : ""}`}>
                    {i === 0 && r.played > 0 && <Crown />} @{r.username}
                  </span>
                  <span className="text-xs text-muted tabular-nums sm:hidden">
                    {r.won}-{r.drawn}-{r.lost}
                  </span>
                </span>
                <span className="w-6 shrink-0 text-xl leading-none" role="img" aria-label={countryName(r.country)} title={countryName(r.country)}>{countryFlag(r.country)}</span>
                <span className="hidden tabular-nums text-muted sm:inline">
                  {r.won}-{r.drawn}-{r.lost}
                </span>
                <span className="w-8 text-right font-semibold tabular-nums">{r.points}</span>
                <span className="w-12 text-right font-bold tabular-nums">{r.rating}</span>
                <Icon name="arrow" size={14} className="hidden shrink-0 text-muted sm:block" />
              </Link>
              <span className="flex w-24 shrink-0 justify-end sm:w-28">
                {r.username === me ? (
                  <span className="text-xs text-muted">You</span>
                ) : open.has(r.username) ? (
                  <span className="tag text-muted">Sent</span>
                ) : (
                  <button className="btn min-h-9 w-full px-3 text-sm" onClick={() => setChallenging(r.username)} aria-label={`Challenge @${r.username}`}>
                    Challenge
                  </button>
                )}
              </span>
            </li>
          ))}
        </ol>
      )}
      <Sheet open={challenging !== null} onClose={() => setChallenging(null)} title={challenging ? `Challenge @${challenging}` : "Challenge"}>
        {challenging && (
          <ChallengeForm
            key={challenging}
            username={challenging}
            adult={adult}
            onDone={async () => {
              await onDone();
              setChallenging(null);
            }}
          />
        )}
      </Sheet>
      <p className="text-xs text-muted">
        W-D-L is wins, draws and losses. Pts: win 3, draw 1, plus 1 per goal (goals scaled to 4-minute halves). Ratings start at 0. Players with fewer than {PROVISIONAL_UNTIL} counted matches are listed after the others, by points. Only the first 3 results between the same two players each month count.{" "}
        <Link href="/rules#global" className="font-semibold text-accent underline">
          How points work
        </Link>
      </p>
    </section>
  );
}
