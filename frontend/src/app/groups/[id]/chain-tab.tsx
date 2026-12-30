"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  Confirm,
  Crown,
  ErrorNote,
  Icon,
  Medal,
  Segmented,
  useAction,
} from "@/components/ui";
import { monthName } from "@/lib/format";
import {
  BOARD,
  HAND_SIZE,
  POINTS_FOR_LOSS,
  POINTS_FOR_WIN,
  POINTS_PER_LINE,
  chainTable,
  gamePoints,
  PLAYER_COUNTS,
  SIZE,
  TEAM_COLOURS,
  SUIT_SYMBOL,
  cardLabel,
  cardName,
  isCorner,
  isDead,
  isJack,
  isOneEyed,
  isRed,
  isStuck,
  isTwoEyed,
  linesOf,
  rankOf,
  suitOf,
  linesToWin,
  playableCells,
  teamOfSeat,
  teamOptions,
  timeLeftLabel,
  TURN_LIMITS,
  turnDeadline,
  turnLimitLabel,
  type ChainGame,
} from "@/lib/game/chain";
import { enablePush, pushConfigured, pushSupported } from "@/lib/push";
import { chipDown, chipUp, lineMade, setSoundOn, useSoundOn, useSoundUnlock } from "@/lib/sound";
import { db } from "@/lib/supabase";
import { useGroupContext } from "./context";

/** Chain Five: play online with the group. Lobby, then the board, your hand and whose turn it is. */
export function ChainTab() {
  const { data } = useGroupContext();
  const chain = data.chain;
  const showFinished = useShowFinished(chain?.game ?? null);

  if (chain === undefined) {
    return (
      <div className="card flex flex-col gap-2 p-5">
        <h2 className="display text-2xl">Chain Five is almost here</h2>
        <p className="text-muted">
          The database needs an update before you can play. Ask whoever runs
          GameNight to update it.
        </p>
      </div>
    );
  }
  if (!chain) return <NoGame last={null} />;
  if (chain.game.status === "done" && !showFinished) return <NoGame last={chain.game} />;
  if (chain.game.status === "lobby") return <Lobby game={chain.game} />;
  // Playing, or a game just won: the same component, so the last move's sounds still play.
  return <Playing game={chain.game} hand={chain.hand} />;
}

/** The time now, updated every 15 seconds: enough for a countdown in minutes. */
function useNow(every = 15_000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), every);
    return () => clearInterval(timer);
  }, [every]);
  return now;
}

/** Runs a move, then reloads the group so the board shows it at once. True when it worked. */
function useMove() {
  const { reload } = useGroupContext();
  const action = useAction();
  const go = async (fn: () => Promise<unknown>) => {
    const ok = await action.run(async () => {
      await fn();
      return true;
    });
    if (ok) await reload();
    return ok === true;
  };
  return { ...action, go };
}

/** Whether someone in a game is still in the group (not left, removed, or gone with their account). */
function useInGroup() {
  const { data } = useGroupContext();
  return (uid: string) => data.players.some((p) => p.userId === uid && !p.removedAt);
}

function useNames() {
  const { data, profiles, userId } = useGroupContext();
  return (uid: string) => {
    if (uid === userId) return "You";
    return (
      data.players.find((p) => p.userId === uid && !p.removedAt)?.name ??
      profiles.get(uid)?.displayName ??
      "Someone"
    );
  };
}

function Rules() {
  return (
    <details className="card p-4 text-sm">
      <summary className="cursor-pointer font-semibold">How to play</summary>
      <ul className="mt-3 flex list-disc flex-col gap-1.5 pl-5 text-muted">
        <li>
          On your turn, play a card from your hand and put a chip on a space
          that shows the same card. Each card is on the board twice.
        </li>
        <li>
          Make a line of five chips in a row, across, down or diagonally. The
          four corners are free: they count for everyone.
        </li>
        <li>
          Two teams need two lines to win; three teams need one. Two lines may
          share one chip.
        </li>
        <li>
          Two-eyed Jacks (♦ ♣) are wild: put a chip on any open space. One-eyed
          Jacks (♠ ♥) take an opponent&apos;s chip off, but not one in a
          finished line.
        </li>
        <li>
          A dead card (both its spaces taken) can be swapped for a new one, once
          a turn, before you play.
        </li>
        <li>
          Each turn has a time limit, set by the host (12 hours unless
          changed). Once it&apos;s up, the others can skip that turn.
        </li>
        <li>
          2, 3, 4, 6, 8, 9, 10 or 12 players. Up to 3 play on their own; more
          play in 2 or 3 teams, seated so teams take turns.
        </li>
      </ul>
      <Link
        href="/chain-five"
        className="mt-3 inline-block font-semibold text-accent underline"
      >
        Full rules
      </Link>
    </details>
  );
}

/** Chain Five points: 5 a line and 5 for the win, this month (from 0) or all time. */
function PointsTable() {
  const { data, userId } = useGroupContext();
  const names = useNames();
  const [period, setPeriod] = useState<"month" | "all">("month");
  const results = data.chainResults ?? [];
  const month = new Date().toISOString().slice(0, 7);
  const rows = chainTable(results, period === "month" ? month : undefined);
  if (!results.length) return null;
  return (
    <section className="card flex flex-col gap-3 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="display text-2xl">Points</h2>
        <Segmented<"month" | "all">
          label="Period"
          value={period}
          onChange={setPeriod}
          options={[
            { value: "month", label: "This month" },
            { value: "all", label: "All time" },
          ]}
        />
      </div>
      <p className="text-sm text-muted">
        {POINTS_PER_LINE} for each line of five, {POINTS_FOR_WIN} more for the
        win, {-POINTS_FOR_LOSS} off for a loss. Teammates share their
        team&apos;s points.
        {period === "month" && ` ${monthName(month)}, starting from 0.`}
      </p>
      {rows.length === 0 ? (
        <p className="text-sm text-muted">No games won yet this month.</p>
      ) : (
        <ol className="flex flex-col gap-1">
          {rows.map((r, i) => (
            <li
              key={r.userId}
              className={`flex min-h-11 items-center gap-3 rounded-2xl px-4 ${r.userId === userId ? "bg-accent/12" : i < 3 ? `podium-${i + 1}` : "bg-white/6"}`}
            >
              <span className="w-7 tabular-nums">
                <Medal rank={i + 1} />
              </span>
              <span
                className={`min-w-0 flex-1 truncate font-semibold ${i === 0 ? "text-gold" : ""}`}
              >
                {i === 0 && <Crown />} {names(r.userId)}
              </span>
              <span className="text-xs whitespace-nowrap text-muted">
                {r.lines} {r.lines === 1 ? "line" : "lines"} · {r.wins}{" "}
                {r.wins === 1 ? "win" : "wins"}
              </span>
              <span className="w-10 text-right font-bold tabular-nums">
                {r.points}
              </span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

function NoGame({ last }: { last: ChainGame | null }) {
  const { view } = useGroupContext();
  const names = useNames();
  const { busy, error, go } = useMove();
  return (
    <div className="flex flex-col gap-4">
      {last && last.winner !== null && (
        <div className="card flex flex-col gap-1 p-5">
          <p className="text-sm text-muted">Last game</p>
          <p className="display text-2xl">
            <TeamDot team={last.winner} /> {TEAM_COLOURS[last.winner].name} won{" "}
            <span className="tabular-nums">
              {Array.from({ length: last.teams }, (_, t) =>
                linesOf(last, t),
              ).join("–")}
            </span>
          </p>
          <p className="text-sm text-muted">
            {last.seats
              .filter((_, i) => teamOfSeat(i, last.teams) === last.winner)
              .map(names)
              .join(", ")}
          </p>
          <p className="text-sm text-muted">
            Points:{" "}
            {Array.from(
              { length: last.teams },
              (_, t) =>
                `${TEAM_COLOURS[t].name} ${gamePoints({ lines: last.lines, winner: last.winner! }, t)}`,
            ).join(" · ")}
          </p>
        </div>
      )}
      <div className="card flex flex-col gap-3 p-5">
        <h2 className="display text-2xl">Chain Five</h2>
        <p className="text-muted">
          Play a card, place a chip, make lines of five. Everyone plays from
          their own phone.
        </p>
        <button
          type="button"
          className="btn-primary self-start"
          disabled={busy}
          onClick={() => go(() => db().chainCreate(view.id))}
        >
          <Icon name="plus" size={18} /> New game
        </button>
        {error && <ErrorNote message={error} />}
      </div>
      <PointsTable />
      <Rules />
    </div>
  );
}

// A won game stays on screen, its board and winning lines showing, until it is closed (kept on the
// device) or a new game starts. Games won more than a day ago go straight to the summary.
const CLOSED_KEY = "gamenight-chain-closed";
const closedListeners = new Set<() => void>();
const closedGame = () => {
  try {
    return localStorage.getItem(CLOSED_KEY) ?? "";
  } catch {
    return "";
  }
};

/** Whether a finished game still shows its board: won, in the last day, and not closed here. */
function useShowFinished(game: ChainGame | null) {
  const closed = useSyncExternalStore(
    (on) => (closedListeners.add(on), () => closedListeners.delete(on)),
    closedGame,
    () => game?.id ?? "",
  );
  const [now] = useState(() => Date.now());
  if (!game || game.status !== "done" || game.winner === null || !game.finishedAt) return false;
  return closed !== game.id && now - Date.parse(game.finishedAt) < 24 * 60 * 60 * 1000;
}

function closeFinished(id: string) {
  try {
    localStorage.setItem(CLOSED_KEY, id);
  } catch {}
  closedListeners.forEach((on) => on());
}

function TeamDot({ team, size = 12 }: { team: number; size?: number }) {
  return (
    <span
      aria-hidden
      className="inline-block shrink-0 rounded-full align-middle"
      style={{ width: size, height: size, background: TEAM_COLOURS[team].chip }}
    />
  );
}

function Lobby({ game }: { game: ChainGame }) {
  const { userId, admin, reload } = useGroupContext();
  const names = useNames();
  const { busy, error, go } = useMove();
  const [ending, setEnding] = useState(false);
  const n = game.seats.length;
  const options = teamOptions(n);
  const [picked, setPicked] = useState<number | null>(null);
  const teams =
    picked !== null && options.includes(picked) ? picked : (options[0] ?? 0);
  const joined = game.seats.includes(userId);
  const host = game.createdBy === userId || admin;
  const full = n >= 12;

  return (
    <div className="flex flex-col gap-4">
      <div className="card flex flex-col gap-4 p-5">
        <div>
          <h2 className="display text-2xl">Waiting to start</h2>
          <p className="text-sm text-muted">
            {n} {n === 1 ? "player" : "players"} in. Chain Five needs 2, 3, 4,
            6, 8, 9, 10 or 12.
          </p>
        </div>
        <ul className="flex flex-wrap gap-2" aria-label="Players in this game">
          {game.seats.map((uid, i) => (
            <li key={uid} className="tag gap-1.5">
              {options.length > 0 && (
                <TeamDot team={teamOfSeat(i, teams)} size={10} />
              )}
              {names(uid)}
            </li>
          ))}
        </ul>
        {host && options.length > 1 && (
          <Segmented<number>
            label="Teams"
            value={teams}
            onChange={setPicked}
            options={options.map((t) => ({
              value: t,
              label: `${t} teams of ${n / t}`,
            }))}
          />
        )}
        {host && options.length > 0 && (
          <p className="text-sm text-muted">
            {options[0] === n && n <= 3
              ? "Everyone plays on their own."
              : `Teams take turns round the table.`}{" "}
            {HAND_SIZE[n]} cards each, {linesToWin(teams)}{" "}
            {linesToWin(teams) === 1 ? "line" : "lines"} to win.
          </p>
        )}
        <div className="flex flex-col gap-2">
          <p className="text-sm">
            <span className="font-semibold">Time per turn: {turnLimitLabel(game.turnLimit)}.</span>{" "}
            <span className="text-muted">
              {game.turnLimit === null
                ? "Nobody can be skipped for taking too long."
                : "After that, the others can skip a player's turn, so nobody holds the game up."}
            </span>
          </p>
          {host && (
            <Segmented<string>
              label="Time per turn"
              value={String(game.turnLimit)}
              onChange={(v) => go(() => db().chainSetTurnLimit(game.id, v === "null" ? null : Number(v)))}
              options={TURN_LIMITS.map((t) => ({ value: String(t.minutes), label: t.short, disabled: busy }))}
            />
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          {!joined && (
            <button
              type="button"
              className="btn-primary"
              disabled={busy || full}
              onClick={() => go(() => db().chainJoin(game.id))}
            >
              Join game
            </button>
          )}
          {joined && (
            <button
              type="button"
              className="btn"
              disabled={busy}
              onClick={() => go(() => db().chainLeave(game.id))}
            >
              Leave
            </button>
          )}
          {host && (
            <button
              type="button"
              className="btn-primary"
              disabled={busy || options.length === 0}
              onClick={() => go(() => db().chainStart(game.id, teams))}
            >
              Start game
            </button>
          )}
          {host && (
            <button
              type="button"
              className="btn"
              disabled={busy}
              onClick={() => setEnding(true)}
            >
              Cancel game
            </button>
          )}
        </div>
        {host && options.length === 0 && n > 0 && (
          <p className="text-sm text-muted">
            {n < 2
              ? "Waiting for at least one more player."
              : `${n} players can't split evenly. Need ${PLAYER_COUNTS.filter((c) => c > n)[0] ?? 12} or ${PLAYER_COUNTS.filter((c) => c < n).at(-1)}.`}
          </p>
        )}
        {!host && joined && (
          <p className="text-sm text-muted">Waiting for the host to start.</p>
        )}
        {error && <ErrorNote message={error} />}
      </div>
      {joined && <TurnPing />}
      <PointsTable />
      <Rules />
      <Confirm
        open={ending}
        title="Cancel this game?"
        body="Everyone in the lobby is sent back."
        action="Cancel game"
        onConfirm={async () => {
          await db().chainEnd(game.id);
          await reload();
        }}
        onClose={() => setEnding(false)}
      />
    </div>
  );
}

function Playing({ game, hand }: { game: ChainGame; hand: string[] }) {
  const { userId, admin, reload } = useGroupContext();
  const names = useNames();
  const { busy, error, go, setError } = useMove();
  const [selected, setSelected] = useState<string | null>(null);
  // A space tapped but not played yet: the move waits for "Place chip", so a slip costs nothing.
  const [pending, setPending] = useState<{ card: string; cell: number } | null>(null);
  const [ending, setEnding] = useState(false);
  // Phones: the game fills the screen while it is on (board, cards, nothing else). "Back" shows the
  // whole page (players, End game) until "Game view" is tapped again.
  const [gameView, setGameView] = useState(true);
  const sound = useSoundOn();
  useSoundUnlock();
  // A chip sound for every move, yours or a friend's (theirs arrive by realtime). Yours plays the
  // moment you tap Place chip, so it is not played again when the board comes back.
  const mine = useRef<number | null>(null);
  const seen = useRef<{ board: string; lines: number } | null>(null);
  const boardKey = game.board.join(",");
  useEffect(() => {
    const before = seen.current;
    seen.current = { board: boardKey, lines: game.lines.length };
    if (!before) return;
    if (game.lines.length > before.lines) lineMade();
    if (before.board === boardKey) return;
    const m = game.lastMove;
    if (!m || m.cell === null) return;
    if (mine.current === m.cell) {
      mine.current = null;
      return;
    }
    if (m.kind === "chip") chipDown();
    else if (m.kind === "remove") chipUp();
  }, [boardKey, game.lines.length, game.lastMove]);

  const seat = game.seats.indexOf(userId);
  const playing = seat >= 0;
  const team = playing ? teamOfSeat(seat, game.teams) : -1;
  const myTurn = game.status === "playing" && seat === game.turn;
  const card = selected && hand.includes(selected) ? selected : null;
  // Which card goes on each glowing space. With a card picked, only its spaces. With none picked,
  // every space an ordinary card in the hand fits, so a turn is one tap on the board.
  const cardFor = new Map<number, string>();
  if (myTurn) {
    const cards = card ? [card] : hand.filter((c) => !isJack(c));
    for (const c of cards) for (const cell of playableCells(c, game.board, team, game.locked)) if (!cardFor.has(cell)) cardFor.set(cell, c);
  }
  const targets = new Set(cardFor.keys());
  const move = pending && myTurn && hand.includes(pending.card) && cardFor.get(pending.cell) === pending.card ? pending : null;
  const host = game.createdBy === userId || admin;
  const need = linesToWin(game.teams);
  const done = game.status === "done";
  const turnTeam = teamOfSeat(game.turn, game.teams);
  const last = game.lastMove;
  const hasJack = hand.some(isJack);
  const deadCards = hand.filter((c) => isDead(c, game.board));
  // No card can go anywhere: any card can be swapped, as often as it takes.
  const stuck = myTurn && !done && isStuck(hand, game.board, team, game.locked);
  const inGroup = useInGroup();
  // Whose turn it is left the group: anyone in the game can skip them, or the game would wait forever.
  const gone = !done && !inGroup(game.seats[game.turn]);
  // The turn timer: time left on this turn; once it's up, the others can skip it.
  const now = useNow();
  const deadline = done ? null : turnDeadline(game);
  const left = deadline === null ? null : deadline - now;
  const timeUp = left !== null && left <= 0;
  const clock = left === null ? "" : timeUp ? "time's up" : `${timeLeftLabel(left)} left`;
  const canSkip = (gone || (timeUp && !myTurn)) && (playing || admin);

  function pick(cell: number) {
    const c = cardFor.get(cell);
    if (!c) return;
    setError("");
    setPending({ card: c, cell });
  }

  async function play() {
    if (!move) return;
    mine.current = move.cell;
    if (isOneEyed(move.card)) chipUp();
    else chipDown();
    const ok = await go(() => db().chainPlay(game.id, move.card, move.cell));
    if (ok) {
      setSelected(null);
      setPending(null);
    } else mine.current = null;
  }

  // The move waiting for "Place chip": under the board on computers, in the dock on phones.
  // Compact (the phone game view): two short rows, no taller than the cards it stands in for.
  const moveBar = (m: { card: string; cell: number }, compact = false) => (
    <div className={`flex flex-wrap items-center ${compact ? "gap-2" : "gap-3"}`} role="group" aria-label="Your move">
      <span className={`${compact ? "w-7" : "w-10"} shrink-0`}>
        <HandCard card={m.card} selected={false} dead={false} disabled onClick={() => {}} />
      </span>
      <p className={`min-w-0 flex-1 font-semibold ${compact ? "text-sm" : ""}`}>
        {isOneEyed(m.card)
          ? `Take this ${TEAM_COLOURS[Number(game.board[m.cell])].name.toLowerCase()} chip off with the ${cardLabel(m.card)}?`
          : `Put your chip on the ${cardLabel(BOARD[m.cell])}${isTwoEyed(m.card) ? ` with the wild ${cardLabel(m.card)}` : ""}?`}
      </p>
      <div className={`flex gap-2 max-sm:w-full max-sm:[&>*]:flex-1 ${compact ? "w-full [&>*]:min-h-10 [&>*]:flex-1" : ""}`}>
        <button type="button" className="btn" onClick={() => setPending(null)} disabled={busy}>
          Cancel
        </button>
        <button type="button" className="btn-primary" onClick={play} disabled={busy}>
          {isOneEyed(m.card) ? "Take it off" : "Place chip"}
        </button>
      </div>
      {error && <ErrorNote message={error} />}
    </div>
  );

  const handCards = (className: string, label: string) => (
    <ul className={className} aria-label={label}>
      {hand.map((c, i) => (
        <li key={`${c}-${i}`}>
          <HandCard
            card={c}
            selected={card === c}
            dead={isDead(c, game.board)}
            disabled={done}
            onClick={() => (setError(""), setPending(null), setSelected(card === c ? null : c))}
          />
        </li>
      ))}
    </ul>
  );

  async function swapDead() {
    if (!card) return;
    if (await go(() => db().chainDeadCard(game.id, card))) setSelected(null);
  }
  const canSwap = !!card && myTurn && !done && (stuck || isDead(card, game.board));
  const swapUsed = game.deadUsed && !stuck;

  const focus = playing && !done && gameView;
  const lastText = !last
    ? ""
    : `${names(game.seats[last.seat])} ${
        last.kind === "skip"
          ? last.reason === "time"
            ? "ran out of time: their turn was skipped"
            : "left the group: their turn was skipped"
          : last.kind === "dead"
            ? `swapped the ${cardName(last.card)} for a new card`
            : last.kind === "remove"
              ? `took a chip off with the ${cardName(last.card)}`
              : `played the ${cardName(last.card)}`
      }`;

  // What to do right now, in one line above the board.
  const guide = done
    ? null
    : gone
      ? `${names(game.seats[game.turn])} has left the group.${canSkip ? " Skip their turn to keep playing." : ""}`
      : timeUp && !myTurn
        ? `${names(game.seats[game.turn])} ran out of time.${canSkip ? " Skip their turn to keep playing." : ""}`
      : !playing
      ? "You're watching this game."
      : !myTurn
        ? `Waiting for ${names(game.seats[game.turn])} to play. Plan your next move with your cards below.`
        : stuck
          ? card
            ? "Swap this card for a new one."
            : "None of your cards can be played. Tap one and swap it for a new card."
          : card && isOneEyed(card)
          ? targets.size
            ? "Tap an opponent's chip to take it off."
            : "No chip can be taken off right now. Pick another card."
          : card && isTwoEyed(card)
            ? "Wild Jack: tap any open space."
            : card && isDead(card, game.board)
              ? "Both spaces for this card are taken. Swap it for a new one below."
              : card
                ? `Tap a glowing ${cardLabel(card)} space.`
                : targets.size
                  ? "Your turn! Tap a glowing space to put your chip there."
                  : hasJack
                    ? "None of your cards fit an open space. Pick a Jack below."
                    : "None of your cards fit. Swap a dead card below.";

  const score = (compact = false) => (
    <ul className="flex shrink-0 items-center gap-3 text-sm" aria-label="Lines">
      <li className={`text-muted ${compact ? "sr-only" : ""}`}>First to {need}</li>
      {Array.from({ length: game.teams }, (_, t) => (
        <li key={t} className="flex items-center gap-1.5">
          <TeamDot team={t} size={10} />
          <span className="tabular-nums">
            {linesOf(game, t)}/{need}
          </span>
        </li>
      ))}
    </ul>
  );
  const soundButton = (
    <button
      type="button"
      className="btn-quiet"
      onClick={() => setSoundOn(!sound)}
      aria-label={sound ? "Turn sound off" : "Turn sound on"}
      title={sound ? "Sound on" : "Sound off"}
    >
      <Icon name={sound ? "volume" : "mute"} />
    </button>
  );
  const skipButton = canSkip && (
    <button type="button" className="btn-primary mt-2 flex" disabled={busy} onClick={() => go(() => db().chainSkip(game.id))}>
      Skip their turn
    </button>
  );
  // Your cards on a phone, or the Place chip question once a space is tapped.
  const phoneCards = (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2 text-sm">
        <span className="flex min-w-0 items-center gap-1.5 font-semibold">
          <TeamDot team={team} size={10} /> Your cards
          <span className="truncate font-normal text-muted">{myTurn ? "· your turn" : `· ${names(game.seats[game.turn])} is playing`}</span>
        </span>
        {canSwap && (
          <button type="button" className="btn min-h-8 px-3 text-sm" disabled={busy || swapUsed} onClick={swapDead}>
            <Icon name="swap" size={14} /> {swapUsed ? "Swapped" : stuck ? "Swap" : "Swap dead"}
          </button>
        )}
      </div>
      {handCards("grid grid-cols-7 gap-1.5", "Your cards (bottom)")}
      {error && <ErrorNote message={error} />}
    </div>
  );
  const phoneHand = move ? moveBar(move) : phoneCards;

  return (
    <>
      <div className={`flex flex-col gap-4 lg:flex-row lg:items-start ${focus ? "max-lg:hidden" : ""}`}>
        <div className="flex min-w-0 flex-1 flex-col gap-3">
          <div
            className="card flex flex-wrap items-center justify-between gap-3 p-4"
            aria-live="polite"
          >
            {done && game.winner !== null ? (
              <p className="display text-2xl">
                <TeamDot team={game.winner} size={16} />{" "}
                {game.winner === team
                  ? "You won!"
                  : `${TEAM_COLOURS[game.winner].name} won`}
              </p>
            ) : (
              <p className="text-lg font-semibold">
                <TeamDot team={turnTeam} />{" "}
                {myTurn ? "Your turn" : `${names(game.seats[game.turn])}'s turn`}
                {clock && <span className={`text-sm font-normal ${timeUp ? "text-danger" : "text-muted"}`}> · {clock}</span>}
              </p>
            )}
            <div className="flex items-center gap-2">
              {score()}
              {soundButton}
            </div>
            {playing && !done && (
              <button type="button" className="btn-primary w-full lg:hidden" onClick={() => setGameView(true)}>
                <Icon name="expand" size={18} /> Game view
              </button>
            )}
          </div>
          {playing && !done && <TurnPing />}
          <HowToPlay />
          {guide && (
            <p className={`rounded-2xl px-4 py-3 text-base font-semibold ${myTurn ? "bg-accent text-on-accent" : "bg-white/6"}`} aria-live="polite">
              {guide}
              {skipButton}
            </p>
          )}
          {/* Players see errors with their cards; an admin watching sees them here. */}
          {canSkip && !playing && error && <ErrorNote message={error} />}
          <BoardGrid game={game} targets={targets} onPick={pick} busy={busy} pending={move} team={team} />
          {move && <div className="card p-3 max-lg:hidden">{moveBar(move)}</div>}
          {last && (
            <p className="text-sm text-muted">
              Last: {lastText}
              {game.deckLeft >= 0 && ` · ${game.deckLeft} cards left in the deck`}
            </p>
          )}
        </div>

        <aside className="flex flex-col gap-3 lg:w-80 lg:shrink-0">
          {playing ? (
            // Phones show the hand in the dock at the bottom instead.
            <div className="card flex flex-col gap-3 p-4 max-lg:hidden">
              <div className="flex items-center justify-between">
                <h2 className="font-semibold">
                  Your hand{" "}
                  <span className="text-sm font-normal text-muted">
                    · {TEAM_COLOURS[team].name}
                  </span>
                </h2>
                <TeamDot team={team} size={14} />
              </div>
              {handCards("grid grid-cols-4 gap-2 pt-2 max-lg:hidden", "Your cards")}
              {canSwap && (
                <button type="button" className="btn" disabled={busy || swapUsed} onClick={swapDead}>
                  <Icon name="swap" size={18} /> {swapUsed ? "Already swapped this turn" : stuck ? "Swap for a new card" : "Swap dead card"}
                </button>
              )}
              {myTurn && !done && (
                <p className="text-sm text-muted">
                  {hasJack ? "Jacks: tap the Jack first, then the board. " : ""}
                  {deadCards.length > 0 ? "A dead card (both spaces taken) can be swapped: tap it." : "Or tap a card to see only its spaces."}
                </p>
              )}
              {error && !move && <ErrorNote message={error} />}
            </div>
          ) : (
            <div className="card p-4 text-sm text-muted">
              You&apos;re watching. Join the next game to play.
            </div>
          )}
          <div className="card flex flex-col gap-2 p-4 text-sm">
            <h2 className="font-semibold">Players</h2>
            <ol className="flex flex-col gap-1.5">
              {game.seats.map((uid, i) => (
                <li
                  key={uid}
                  className={`flex items-center gap-2 ${i === game.turn && !done ? "font-semibold" : "text-muted"}`}
                >
                  <TeamDot team={teamOfSeat(i, game.teams)} size={10} />
                  {names(uid)}
                  {!inGroup(uid) && <span className="text-xs">(left)</span>}
                  {i === game.turn && !done && (
                    <span className="tag tag-live tag-plain ml-auto">Turn</span>
                  )}
                  {game.discards[String(i)] && (
                    <span className="ml-auto text-xs">
                      {cardLabel(game.discards[String(i)])}
                    </span>
                  )}
                </li>
              ))}
            </ol>
          </div>
          {done ? (
            <>
              <NewGameButton />
              <button type="button" className="btn" onClick={() => closeFinished(game.id)}>
                Close
              </button>
            </>
          ) : (
            host && (
              <button
                type="button"
                className="btn"
                onClick={() => setEnding(true)}
              >
                End game
              </button>
            )
          )}
        </aside>
        {playing && !done && !focus && (
          <>
            {/* Phones, out of the game view: the hand stays at the bottom, above the tab bar. */}
            <div aria-hidden className="h-44 lg:hidden" />
            <div
              className={`fixed inset-x-3 bottom-[5.5rem] z-40 [@media(display-mode:standalone)]:bottom-[calc(max(0.5rem,calc(env(safe-area-inset-bottom)-0.5rem))+4.75rem)] rounded-[22px] border-2 bg-background p-3 shadow-2xl lg:hidden ${move ? "border-accent" : "border-white/12"}`}
            >
              {phoneHand}
            </div>
          </>
        )}
      </div>
      {focus && (
        // Phones: the whole screen is the game. The board takes whatever height is left, never more.
        <div
          data-game-view
          data-no-pull
          className="fixed inset-0 z-50 flex flex-col gap-2 bg-background px-2 pt-[max(0.5rem,env(safe-area-inset-top))] pb-[max(0.5rem,env(safe-area-inset-bottom))] lg:hidden"
        >
          <div className="flex items-center gap-1">
            <button type="button" className="btn-quiet shrink-0 px-2" onClick={() => setGameView(false)} aria-label="Back to the page">
              <Icon name="back" />
            </button>
            <div className="min-w-0 flex-1" aria-live="polite">
              <p className="flex items-center gap-1.5 truncate font-semibold">
                <TeamDot team={turnTeam} /> {myTurn ? "Your turn" : `${names(game.seats[game.turn])}'s turn`}
              </p>
              {(clock || lastText) && (
                <p className="truncate text-xs text-muted">
                  {clock && <span className={timeUp ? "font-semibold text-danger" : "font-semibold text-foreground"}>{clock}</span>}
                  {clock && lastText && " · "}
                  {lastText && `Last: ${lastText}`}
                </p>
              )}
            </div>
            {score(true)}
            {soundButton}
          </div>
          <HowToPlay />
          {guide && (
            <p className={`rounded-xl px-3 py-2 text-sm font-semibold ${myTurn ? "bg-accent text-on-accent" : "bg-white/6"}`}>
              {guide}
              {skipButton}
            </p>
          )}
          <div className="grid min-h-0 flex-1 place-items-center" style={{ containerType: "size" }}>
            {/* A board is about 1.4 times as tall as it is wide: as wide as fits both ways. */}
            <div style={{ width: "min(100cqw, calc(100cqh * 0.71))" }}>
              <BoardGrid game={game} targets={targets} onPick={pick} busy={busy} pending={move} team={team} />
            </div>
          </div>
          {/* The question sits on top of the cards (kept, invisible, for their height), so the board
            never jumps when a space is tapped. */}
        <div className={`grid rounded-[22px] border-2 bg-background p-2.5 ${move ? "border-accent" : "border-white/12"}`}>
          <div className={`col-start-1 row-start-1 ${move ? "invisible" : ""}`} aria-hidden={move ? true : undefined}>
            {phoneCards}
          </div>
          {move && <div className="col-start-1 row-start-1 self-center">{moveBar(move, true)}</div>}
        </div>
        </div>
      )}
      <Confirm
        open={ending}
        title="End this game?"
        body="The game stops for everyone, with no winner."
        action="End game"
        onConfirm={async () => {
          await db().chainEnd(game.id);
          await reload();
        }}
        onClose={() => setEnding(false)}
      />
    </>
  );
}

// Asks once to turn on notifications, so a turn never waits on someone who isn't looking. Only where
// the phone can show them and nobody has said yes or no yet; "Not now" is remembered on the device.
const PING_KEY = "gamenight-chain-ping";
const pingListeners = new Set<() => void>();
const pingAsk = () => {
  try {
    return pushConfigured && pushSupported() && Notification.permission === "default" && !localStorage.getItem(PING_KEY);
  } catch {
    return false;
  }
};

function TurnPing() {
  const ask = useSyncExternalStore(
    (on) => (pingListeners.add(on), () => pingListeners.delete(on)),
    pingAsk,
    () => false,
  );
  const [busy, setBusy] = useState(false);
  if (!ask) return null;
  const close = () => {
    try {
      localStorage.setItem(PING_KEY, "1");
    } catch {}
    pingListeners.forEach((on) => on());
  };
  return (
    <div className="card flex flex-wrap items-center gap-3 p-4">
      <Icon name="bell" className="text-accent" />
      <p className="min-w-0 flex-1 text-sm">
        <span className="font-semibold">Get a notification when it&apos;s your turn</span>
        <span className="text-muted">, so nobody waits on you.</span>
      </p>
      <div className="flex gap-2">
        <button type="button" className="btn-quiet" onClick={close}>
          Not now
        </button>
        <button
          type="button"
          className="btn-primary"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            await enablePush().catch(() => {});
            setBusy(false);
            close();
          }}
        >
          Turn on
        </button>
      </div>
    </div>
  );
}

const HOWTO_KEY = "gamenight-chain-howto";
const howtoListeners = new Set<() => void>();
const howtoSeen = () => {
  try {
    return localStorage.getItem(HOWTO_KEY) === "1";
  } catch {
    return true;
  }
};

/** Three steps, shown above the board until "Got it" (kept on the device). */
function HowToPlay() {
  const seen = useSyncExternalStore(
    (on) => (howtoListeners.add(on), () => howtoListeners.delete(on)),
    howtoSeen,
    () => true,
  );
  if (seen) return null;
  const steps = [
    ["Tap a glowing space", "Spaces that match a card in your hand glow on your turn. Tap one, then Place chip."],
    ["Make lines of five", "Five of your chips in a row, across, down or diagonally. The star corners count for everyone."],
    ["Jacks are special", "J♦ J♣ go anywhere. J♠ J♥ take an opponent's chip off. Tap the Jack first, then the board."],
  ];
  return (
    <div className="card flex flex-col gap-3 p-4">
      <h2 className="font-semibold">How to play</h2>
      <ol className="grid gap-3 sm:grid-cols-3">
        {steps.map(([title, body], i) => (
          <li key={title} className="flex gap-3">
            <span className="grid size-7 shrink-0 place-items-center rounded-full bg-accent text-sm font-bold text-on-accent">{i + 1}</span>
            <span className="text-sm">
              <span className="block font-semibold">{title}</span>
              <span className="text-muted">{body}</span>
            </span>
          </li>
        ))}
      </ol>
      <button
        type="button"
        className="btn self-start"
        onClick={() => {
          try {
            localStorage.setItem(HOWTO_KEY, "1");
          } catch {}
          howtoListeners.forEach((on) => on());
        }}
      >
        Got it
      </button>
    </div>
  );
}

function NewGameButton() {
  const { view } = useGroupContext();
  const { busy, error, go } = useMove();
  return (
    <>
      <button
        type="button"
        className="btn-primary"
        disabled={busy}
        onClick={() => go(() => db().chainCreate(view.id))}
      >
        <Icon name="plus" size={18} /> New game
      </button>
      {error && <ErrorNote message={error} />}
    </>
  );
}

function HandCard({
  card,
  selected,
  dead,
  disabled,
  onClick,
}: {
  card: string;
  selected: boolean;
  dead: boolean;
  disabled: boolean;
  onClick: () => void;
}) {
  // The same face as the board's spaces, bigger. Jacks are not on the board, so they say what they do.
  const note = isTwoEyed(card) ? "Wild" : isOneEyed(card) ? "Remove" : dead ? "Dead" : "";
  return (
    <button
      type="button"
      aria-pressed={selected}
      aria-label={`${cardName(card)}${isTwoEyed(card) ? ", wild" : isOneEyed(card) ? ", removes a chip" : ""}${dead ? ", dead" : ""}`}
      disabled={disabled}
      onClick={onClick}
      className={`chain-card @container relative block aspect-[5/7] w-full overflow-hidden rounded-xl transition ${
        selected ? "-translate-y-2 outline-3 outline-offset-2 outline-accent" : "hover:-translate-y-1"
      } ${dead ? "opacity-50" : ""}`}
    >
      <BoardCard card={card} faded={false} />
      {note && (
        <span className="absolute inset-x-[8%] bottom-[5%] rounded-full bg-[#1d1d27] py-[2%] text-center text-[13cqw] font-bold tracking-wide text-[#fff] uppercase">
          {note}
        </span>
      )}
    </button>
  );
}

function BoardGrid({
  game,
  targets,
  onPick,
  busy,
  pending,
  team,
}: {
  game: ChainGame;
  targets: Set<number>;
  onPick: (cell: number) => void;
  busy: boolean;
  pending: { card: string; cell: number } | null;
  team: number;
}) {
  const locked = new Set(game.locked);
  const lastCell = game.lastMove?.cell ?? null;
  return (
    <div className="chain-felt rounded-2xl p-1.5 shadow-xl sm:p-3" role="grid" aria-label="Board">
      <div className="grid gap-[3px] sm:gap-1.5" style={{ gridTemplateColumns: `repeat(${SIZE}, minmax(0, 1fr))` }}>
        {BOARD.map((c, cell) => {
          const chip = game.board[cell] ?? "";
          const corner = isCorner(cell);
          const target = targets.has(cell);
          const label = corner
            ? "Free corner"
            : `${cardName(c)}${chip !== "" ? `, ${TEAM_COLOURS[Number(chip)].name} chip` : ""}${locked.has(cell) ? " in a line" : ""}`;
          return (
            <button
              key={cell}
              type="button"
              role="gridcell"
              aria-label={label}
              disabled={!target || busy}
              aria-pressed={pending?.cell === cell || undefined}
              onClick={() => onPick(cell)}
              className={`chain-card @container relative aspect-[5/7] overflow-hidden rounded-[5px] sm:rounded-lg ${corner ? "chain-corner" : ""} ${
                target ? "z-10 cursor-pointer chain-glow" : ""
              } ${lastCell === cell ? "outline-2 outline-offset-1 outline-[#fff]" : ""}`}
            >
              {corner ? (
                <span className="absolute inset-0 flex items-center justify-center text-[#b45309]">
                  <Icon name="star" size={22} className="h-[60cqw] w-[60cqw]" />
                </span>
              ) : (
                <BoardCard card={c} faded={chip !== ""} />
              )}
              {chip !== "" && <Chip team={Number(chip)} locked={locked.has(cell)} />}
              {pending?.cell === cell &&
                (isOneEyed(pending.card) ? (
                  <span aria-hidden className="absolute inset-0 flex items-center justify-center text-[70cqw] font-black text-[#fff] drop-shadow-[0_1px_2px_rgb(0_0_0/0.8)]">
                    ×
                  </span>
                ) : (
                  <Chip team={team} locked={false} ghost />
                ))}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Suit shapes on a 100 by 100 grid, and where the rank sits inside each (its vertical centre). */
const SUIT_SHAPES: Record<string, { d: string; y: number }> = {
  D: { d: "M50 3 L93 50 L50 97 L7 50Z", y: 51 },
  H: { d: "M50 93 C22 72 3 54 3 33 C3 16 15 5 30 5 C40 5 47 11 50 19 C53 11 60 5 70 5 C85 5 97 16 97 33 C97 54 78 72 50 93Z", y: 43 },
  S: {
    d: "M50 3 C68 25 96 39 96 60 C96 74 85 82 73 82 C65 82 59 78 55 73 L60 96 H40 L45 73 C41 78 35 82 27 82 C15 82 4 74 4 60 C4 39 32 25 50 3Z",
    y: 54,
  },
  C: {
    d: "M50 6 A21 21 0 0 1 68 38 A21 21 0 1 1 57 74 L61 96 H39 L43 74 A21 21 0 1 1 32 38 A21 21 0 0 1 50 6Z",
    y: 50,
  },
};

/** A board space drawn as a small playing card: a big suit shape with the rank inside, and the index in two corners. */
function BoardCard({ card, faded }: { card: string; faded: boolean }) {
  const rank = rankOf(card);
  const suit = suitOf(card);
  const shape = SUIT_SHAPES[suit];
  const ink = isRed(card) ? "#e0352b" : "#1d1d27";
  const index = (
    <span className="flex flex-col items-center leading-[0.95] font-bold">
      <span className="text-[19cqw] tracking-tighter">{rank}</span>
      <span className="text-[16cqw]">{SUIT_SYMBOL[suit]}</span>
    </span>
  );
  return (
    <span className={`absolute inset-0 ${faded ? "opacity-60" : ""}`} style={{ color: ink }}>
      <span className="absolute top-[4%] left-[6%]">{index}</span>
      <span className="absolute right-[6%] bottom-[4%] rotate-180">{index}</span>
      <svg viewBox="0 0 100 100" aria-hidden className="absolute top-1/2 left-1/2 w-[66%] -translate-x-1/2 -translate-y-1/2 overflow-visible">
        <path d={shape.d} fill={ink} />
        <text
          x="50"
          y={shape.y}
          textAnchor="middle"
          dominantBaseline="central"
          fill="#fff"
          fontWeight="800"
          fontSize={rank === "10" ? 36 : 46}
          letterSpacing={rank === "10" ? -3 : 0}
          fontFamily="inherit"
        >
          {rank}
        </text>
      </svg>
    </span>
  );
}

/** A poker chip in the team's colour, seen from above at a slight tilt: a thick striped edge, an inlaid
 * centre and a shine. A gold ring once it is part of a line; see-through while a move waits for "Place chip". */
function Chip({ team, locked, ghost = false }: { team: number; locked: boolean; ghost?: boolean }) {
  return (
    <span aria-hidden className="absolute inset-0 flex items-center justify-center">
      <span
        className={`chain-chip ${locked ? "chain-chip-locked" : ""} ${ghost ? "chain-chip-ghost" : ""}`}
        style={{ "--chip": TEAM_COLOURS[team].chip } as React.CSSProperties}
      >
        <span className="chain-chip-inlay" />
      </span>
    </span>
  );
}
