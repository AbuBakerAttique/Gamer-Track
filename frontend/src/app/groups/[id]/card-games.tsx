"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Confirm, CountUp, Crown, Empty, ErrorNote, Icon, Medal, Segmented, Sheet, podiumClass, signed, useAction } from "@/components/ui";
import { monthName, ordinal } from "@/lib/format";
import {
  FORMAT_LABEL,
  activeGames,
  cardRecords,
  cardReplay,
  cardTable,
  describeResult,
  type CardResult,
  type CardRow,
  type Game,
  type GameFormat,
} from "@/lib/game/card-games";
import { oneList } from "@/lib/game/rankings";
import { GAME_LIST, gameEmoji, gamePreset } from "@/lib/game/game-list";
import { isConnectionProblem, queueResult } from "@/lib/outbox";
import { db } from "@/lib/supabase";
import { useGroupContext } from "./context";

/** What the result sheet opens with: a new result for a game, or an existing one to fix. */
export type CardDraft = { gameId: string; edit?: CardResult };

const ffaPlace = (i: number) => ordinal(i + 1);
const teamsPlace = (i: number) => (i < 2 ? "Winner" : "Loser");

// ---------------------------------------------------------------------------
// Entering a result
// ---------------------------------------------------------------------------

export function CardResultSheet({ draft, onClose }: { draft: CardDraft | null; onClose: () => void }) {
  return (
    <Sheet open={!!draft} onClose={onClose} title={draft?.edit ? "Edit game result" : "Other game result"}>
      {draft && <CardResultForm key={draft.edit?.id ?? draft.gameId} draft={draft} onDone={onClose} />}
    </Sheet>
  );
}

function CardResultForm({ draft, onDone }: { draft: CardDraft; onDone: () => void }) {
  const { view, data, name, admin, reload, userId } = useGroupContext();
  const edit = draft.edit;
  // The new result's id, fixed when the form opens: sending it again saves it once.
  const [newId] = useState(() => crypto.randomUUID());
  const pickable = edit ? data.games.filter((g) => !g.archivedAt || g.id === edit.gameId) : activeGames(data.games);
  const [gameId, setGameId] = useState(draft.gameId);
  const game = pickable.find((g) => g.id === gameId) ?? pickable[0];
  const [order, setOrder] = useState<string[]>(edit?.placings ?? []);
  // Team games: who is in which team, and which team won. A saved result lists the winners first.
  const [teamA, setTeamA] = useState<string[]>(edit ? edit.placings.slice(0, 2) : []);
  const [teamB, setTeamB] = useState<string[]>(edit ? edit.placings.slice(2, 4) : []);
  const [winner, setWinner] = useState<"a" | "b" | null>(edit ? "a" : null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const { busy, error, run } = useAction();

  if (!game) return <Empty title="No other games yet">An admin adds them in Settings, like Ludo or UNO.</Empty>;

  const teams = game.format === "teams";
  const max = 8;
  const ready = teams ? teamA.length === 2 && teamB.length === 2 && winner !== null : order.length >= 2;
  const placings = teams ? (winner === "b" ? [...teamB, ...teamA] : [...teamA, ...teamB]) : order;
  // Players here tonight first, then everyone else.
  const present = new Set(view.session?.present ?? []);
  const choices = view.players
    .filter((p) => !p.removed || order.includes(p.id))
    .sort((x, y) => Number(present.has(y.id)) - Number(present.has(x.id)));
  const toggle = (id: string) => setOrder((o) => (o.includes(id) ? o.filter((x) => x !== id) : o.length < max ? [...o, id] : o));
  const place = teams ? teamsPlace : ffaPlace;

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        run(async () => {
          if (edit) {
            await db().saveCardResult(view.id, edit.id, game.id, placings);
          } else {
            // With no connection, a new result waits on this phone and is sent once it's back.
            const played = new Date().toISOString();
            const keep = async () => {
              await queueResult({ kind: "card", id: newId, userId, groupId: view.id, createdAt: played, label: `${game.name}: ${placings.map(name).join(", ")}`, gameId: game.id, placings });
              onDone();
            };
            if (navigator.onLine === false) return keep();
            try {
              await db().saveCardResultOnce(view.id, game.id, placings, newId, played);
            } catch (e) {
              if (!isConnectionProblem(e)) throw e;
              return keep();
            }
          }
          await reload();
          onDone();
        });
      }}
    >
      {pickable.length > 1 && (
        <div className="flex flex-col gap-2">
          <span className="label">Game</span>
          <div className="-mx-1 flex flex-wrap gap-2">
            {pickable.map((g) => (
              <button
                key={g.id}
                type="button"
                className={`tag min-h-10 px-4 ${g.id === game.id ? "border-accent bg-accent text-on-accent" : ""}`}
                aria-pressed={g.id === game.id}
                onClick={() => {
                  // A different format means a different kind of order.
                  if (g.format !== game.format) {
                    setOrder([]);
                    setTeamA([]);
                    setTeamB([]);
                    setWinner(null);
                  }
                  setGameId(g.id);
                }}
              >
                {gameEmoji(g.name)} {g.name}
              </button>
            ))}
          </div>
        </div>
      )}

      {teams ? (
        <TeamsPicker
          choices={choices.map((p) => ({ id: p.id, name: p.name, here: present.has(p.id) }))}
          teamA={teamA}
          teamB={teamB}
          winner={winner}
          onChange={(a, b) => {
            setTeamA(a);
            setTeamB(b);
          }}
          onWinner={setWinner}
          admin={admin}
        />
      ) : (
        <>
      <p className="text-sm text-muted">
        Tap the players in the order they finished: the winner first.
        {!admin && " Include yourself: you can enter a game you played in."}
      </p>

      <ol className="flex flex-col gap-2" aria-label="Finishing order">
        {order.map((id, i) => (
          <li key={id} className={`flex items-center gap-3 rounded-[16px] bg-raised px-3 py-2 ${teams && i === 2 ? "mt-2" : ""}`}>
            <span className={`w-16 shrink-0 text-sm font-bold ${i === 0 || (teams && i < 2) ? "text-gold" : "text-muted"}`}>{place(i)}</span>
            <span className="flex-1 truncate font-semibold">{name(id)}</span>
            <button type="button" className="btn-quiet min-h-9 px-2" onClick={() => toggle(id)} aria-label={`Take ${name(id)} out`}>
              <Icon name="close" size={16} />
            </button>
          </li>
        ))}
        {order.length < (teams ? 4 : 2) && (
          <li className="rounded-[16px] border border-dashed border-foreground/15 px-3 py-2 text-sm text-muted">
            {teams ? `${place(order.length)}: tap a player` : order.length === 0 ? "Winner: tap a player" : "Next: tap a player"}
          </li>
        )}
      </ol>

      <div className="flex flex-wrap gap-2" role="group" aria-label="Players">
        {choices
          .filter((p) => !order.includes(p.id))
          .map((p) => (
            <button key={p.id} type="button" className="tag min-h-10 px-4 text-sm normal-case tracking-normal disabled:opacity-30" disabled={order.length >= max} onClick={() => toggle(p.id)}>
              {p.name}
              {present.has(p.id) && <span className="sr-only"> (here tonight)</span>}
            </button>
          ))}
      </div>

        </>
      )}

      {error && <ErrorNote message={error} />}
      <button className="btn-primary" disabled={busy || !ready}>
        <Icon name="check" />
        {edit ? "Save changes" : "Save"}
      </button>
      {!edit && <p className="text-center text-xs text-muted">Counts straight away. The {game.name} table updates for everyone.</p>}

      {edit && admin && (
        <>
          <button type="button" className="btn-danger" onClick={() => setConfirmDelete(true)}>
            <Icon name="trash" size={18} />
            Delete result
          </button>
          <Confirm
            open={confirmDelete}
            title="Delete this result?"
            body={`${game.name}: ${describeResult(game.format, edit.placings, name)}. The ${game.name} table is worked out again without it.`}
            action="Delete"
            onClose={() => setConfirmDelete(false)}
            onConfirm={async () => {
              await db().deleteCardResult(edit.id);
              await reload();
              onDone();
            }}
          />
        </>
      )}
    </form>
  );
}

/**
 * A team game's result: put each player in Team 1 or Team 2 (2 each), move them across if needed,
 * then pick the team that won.
 */
function TeamsPicker({
  choices,
  teamA,
  teamB,
  winner,
  onChange,
  onWinner,
  admin,
}: {
  choices: { id: string; name: string; here: boolean }[];
  teamA: string[];
  teamB: string[];
  winner: "a" | "b" | null;
  onChange: (a: string[], b: string[]) => void;
  onWinner: (w: "a" | "b") => void;
  admin: boolean;
}) {
  const { name } = useGroupContext();
  const [adding, setAdding] = useState<"a" | "b">("a");
  const SIZE = 2;
  const add = (id: string) => {
    // Into the team being filled; when that one is full, the other.
    const into = (adding === "a" ? teamA : teamB).length < SIZE ? adding : adding === "a" ? "b" : "a";
    if (into === "a" && teamA.length < SIZE) onChange([...teamA, id], teamB);
    else if (into === "b" && teamB.length < SIZE) onChange(teamA, [...teamB, id]);
  };
  const remove = (id: string) => onChange(teamA.filter((x) => x !== id), teamB.filter((x) => x !== id));
  // To the other team; when it is full, swap with its last player.
  const move = (id: string) => {
    const fromA = teamA.includes(id);
    const [from, to] = fromA ? [teamA, teamB] : [teamB, teamA];
    let nextFrom = from.filter((x) => x !== id);
    let nextTo = [...to, id];
    if (to.length >= SIZE) {
      const swapped = to[to.length - 1];
      nextTo = [...to.slice(0, -1), id];
      nextFrom = [...nextFrom, swapped];
    }
    if (fromA) onChange(nextFrom, nextTo);
    else onChange(nextTo, nextFrom);
  };
  const picked = new Set([...teamA, ...teamB]);
  const full = teamA.length >= SIZE && teamB.length >= SIZE;

  const team = (key: "a" | "b", label: string, ids: string[]) => (
    <div
      className={`flex flex-col gap-2 rounded-[18px] border p-3 transition ${
        winner === key ? "border-gold" : adding === key && !full ? "border-accent/50" : "border-foreground/12"
      }`}
    >
      <button type="button" className="flex items-center justify-between text-left" onClick={() => setAdding(key)} aria-pressed={adding === key}>
        <span className="label">{label}</span>
        {winner === key ? <span className="tag tag-gold">Won</span> : <span className="text-xs text-muted">{ids.length}/{SIZE}</span>}
      </button>
      <ul className="flex flex-col gap-1.5">
        {ids.map((id) => (
          <li key={id} className="flex items-center gap-1 rounded-xl bg-raised py-1 pr-1 pl-3">
            <span className="flex-1 truncate text-sm font-semibold">{name(id)}</span>
            <button type="button" className="btn-quiet min-h-9 px-2" onClick={() => move(id)} aria-label={`Move ${name(id)} to the other team`}>
              <Icon name="swap" size={16} />
            </button>
            <button type="button" className="btn-quiet min-h-9 px-2" onClick={() => remove(id)} aria-label={`Take ${name(id)} out`}>
              <Icon name="close" size={16} />
            </button>
          </li>
        ))}
        {Array.from({ length: SIZE - ids.length }, (_, i) => (
          <li key={`empty-${i}`} className="rounded-xl border border-dashed border-foreground/15 px-3 py-2 text-xs text-muted">
            Tap a player below
          </li>
        ))}
      </ul>
    </div>
  );

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted">
        Put the players in their teams, then pick who won. Tap a team to fill it, and use the arrows to move someone across.
        {!admin && " Include yourself: you can enter a game you played in."}
      </p>
      <div className="grid gap-2 sm:grid-cols-2">
        {team("a", "Team 1", teamA)}
        {team("b", "Team 2", teamB)}
      </div>
      {!full && (
        <div className="flex flex-wrap gap-2" role="group" aria-label="Players">
          {choices
            .filter((p) => !picked.has(p.id))
            .map((p) => (
              <button key={p.id} type="button" className="tag min-h-10 px-4 text-sm normal-case tracking-normal" onClick={() => add(p.id)}>
                {p.name}
                {p.here && <span className="sr-only"> (here tonight)</span>}
              </button>
            ))}
        </div>
      )}
      <div className="flex flex-col gap-2">
        <span className="label">Who won?</span>
        <div className="segmented" role="group" aria-label="Who won">
          <button type="button" aria-pressed={winner === "a"} onClick={() => onWinner("a")} disabled={teamA.length < SIZE}>
            Team 1
          </button>
          <button type="button" aria-pressed={winner === "b"} onClick={() => onWinner("b")} disabled={teamB.length < SIZE}>
            Team 2
          </button>
        </div>
      </div>
    </div>
  );
}

/** "Card game result" button. Hidden until the group has a card game. */
export function AddCardResultButton({ gameId, className = "btn" }: { gameId?: string; className?: string }) {
  const { data } = useGroupContext();
  const [draft, setDraft] = useState<CardDraft | null>(null);
  const games = activeGames(data.games);
  if (!games.length) return null;
  return (
    <>
      <button className={className} onClick={() => setDraft({ gameId: gameId ?? games[0].id })}>
        <Icon name="plus" size={18} />
        Other game result
      </button>
      <CardResultSheet draft={draft} onClose={() => setDraft(null)} />
    </>
  );
}

// ---------------------------------------------------------------------------
// History
// ---------------------------------------------------------------------------

/** One card game in the history list. Admins tap it to fix or delete it. */
export function CardResultRow({ result, onEdit }: { result: CardResult; onEdit?: () => void }) {
  const { data, name } = useGroupContext();
  const game = data.games.find((g) => g.id === result.gameId);
  const changes = useMemo(() => (game ? cardReplay(game, data.cardResults).changes.get(result.id) : undefined), [game, data.cardResults, result.id]);
  if (!game) return null;
  const teams = game.format === "teams";
  const body = (
    <>
      <div className="flex items-center gap-2 text-xs text-muted">
        <span className="font-bold text-foreground">{gameEmoji(game.name)} {game.name}</span>
        <span>· {teams ? "2 vs 2" : `${result.placings.length} players`}</span>
        {onEdit && <Icon name="edit" size={14} className="ml-auto" />}
      </div>
      <ol className="flex flex-col gap-0.5 text-sm">
        {result.placings.map((id, i) => {
          const change = Math.round(changes?.get(id) ?? 0);
          return (
            <li key={id} className="flex items-center gap-2">
              <span className={`w-14 shrink-0 text-xs font-bold ${i === 0 || (teams && i < 2) ? "text-gold" : "text-muted"}`}>{teams ? teamsPlace(i) : ffaPlace(i)}</span>
              <span className={`flex-1 truncate ${i === 0 || (teams && i < 2) ? "font-semibold" : ""}`}>{name(id)}</span>
              <span className={`text-xs tabular-nums ${change >= 0 ? "text-gain" : "text-danger"}`}>{signed(change)}</span>
            </li>
          );
        })}
      </ol>
    </>
  );
  return (
    <div className="card flex flex-col gap-2 p-3">
      {onEdit ? (
        <button className="flex w-full flex-col gap-2 text-left transition active:scale-[0.99]" onClick={onEdit} aria-label={`Edit ${game.name}: ${describeResult(game.format, result.placings, name)}`}>
          {body}
        </button>
      ) : (
        body
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Table
// ---------------------------------------------------------------------------

export function CardTableView({ game }: { game: Game }) {
  const { view, data, name } = useGroupContext();
  const [season, setSeason] = useState<"current" | "all">("current");
  const listed = useMemo(() => view.players.filter((p) => !p.removed).map((p) => p.id), [view.players]);
  const table = useMemo(
    () => cardTable(game, data.cardResults, listed, season === "current" ? view.season : null),
    [game, data.cardResults, listed, season, view.season],
  );
  const teams = game.format === "teams";
  const empty = table.ranked.length === 0 && table.unranked.every((r) => r.played === 0);

  return (
    <>
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4" role="group" aria-label="Season">
        {(
          [
            { id: "current", label: "This month" },
            { id: "all", label: "All time" },
          ] as const
        ).map((s) => (
          <button key={s.id} className={`tag min-h-9 shrink-0 px-3 ${season === s.id ? "border-accent bg-accent text-on-accent" : ""}`} aria-pressed={season === s.id} onClick={() => setSeason(s.id)}>
            {s.label}
          </button>
        ))}
      </div>
      <p className="-mt-2 flex flex-wrap gap-x-3 text-sm text-muted">
        {season === "current" ? `${monthName(view.season)} · ratings start at 0` : "All time"} · {FORMAT_LABEL[game.format]}
        {game.archivedAt && " · removed game"}
        <Link href="/rules#cards" className="font-semibold text-accent underline">
          How it works
        </Link>
      </p>

      {empty ? (
        <div className="card flex flex-col items-center gap-3 px-6 py-10 text-center">
          <span className="text-4xl" aria-hidden>
            {gameEmoji(game.name)}
          </span>
          <p className="text-lg font-bold">No {game.name} games {season === "current" ? "this month" : "yet"}</p>
          <p className="max-w-sm text-sm text-muted">
            {teams ? "Save who won and who lost after each game." : "Save the finishing order after each game."} The table fills in by itself.
          </p>
          {!game.archivedAt && <AddCardResultButton gameId={game.id} className="btn-primary" />}
        </div>
      ) : (
        <div className="card overflow-x-auto p-0">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-muted">
                <th className="py-3 pl-3 pr-1 font-semibold sm:pl-4">#</th>
                <th className="px-1 font-semibold">Player</th>
                <th className="px-1 text-right font-semibold" title="Played">P</th>
                <th className="px-1 text-right font-semibold" title={teams ? "Wins" : "Games won (finished first)"}>
                  {teams ? "W" : "1st"}
                </th>
                {!teams && (
                  <th className="hidden px-1 text-right font-semibold sm:table-cell" title="Average finishing place">
                    Avg
                  </th>
                )}
                <th className="px-1 pr-3 text-right font-semibold sm:pr-4">Rating</th>
              </tr>
            </thead>
            <tbody>
              {oneList(table).map((r) => (
                <CardTableRow key={r.playerId} row={r} rank={r.rank} teams={teams} name={name(r.playerId)} me={r.playerId === view.me} groupId={view.id} />
              ))}
            </tbody>
          </table>
          {table.unranked.length > 0 && <p className="border-t border-foreground/10 px-4 py-3 text-xs text-muted">– means fewer than 3 games: no place in the table yet.</p>}
        </div>
      )}
      {!empty && !game.archivedAt && <AddCardResultButton gameId={game.id} />}
    </>
  );
}

function CardTableRow({ row, rank, teams, name, me, groupId }: { row: CardRow; rank: number | null; teams: boolean; name: string; me: boolean; groupId: string }) {
  return (
    <tr className={`border-t border-foreground/5 ${podiumClass(rank)} ${me ? "bg-foreground/5" : ""} ${rank === null ? "text-muted" : ""}`}>
      <td className="py-3 pl-3 pr-1 num font-semibold sm:pl-4">
        <Medal rank={rank} />
      </td>
      <td className="px-1">
        <Link href={`/groups/${groupId}/players/${row.playerId}`} className={`inline-flex items-center gap-1 font-semibold ${rank === 1 ? "text-gold" : ""}`}>
          {rank === 1 && <Crown />}
          {name}
        </Link>
      </td>
      <td className="px-1 text-right tabular-nums">{row.played}</td>
      <td className="px-1 text-right tabular-nums">{row.wins}</td>
      {!teams && <td className="hidden px-1 text-right tabular-nums sm:table-cell">{row.played ? (row.placeTotal / row.played).toFixed(1) : "–"}</td>}
      <td className="px-1 pr-3 text-right font-bold sm:pr-4">
        <CountUp value={Math.round(row.rating)} />
      </td>
    </tr>
  );
}

// ---------------------------------------------------------------------------
// Player page
// ---------------------------------------------------------------------------

/** A player's record in each card game they have played. Nothing when there is none. */
export function CardRecords({ playerId }: { playerId: string }) {
  const { data } = useGroupContext();
  const records = useMemo(() => cardRecords(data.games, data.cardResults, playerId), [data.games, data.cardResults, playerId]);
  if (!records.length) return null;
  return (
    <section className="flex flex-col gap-2">
      <h2 className="label">Other games</h2>
      <ul className="grid gap-2 sm:grid-cols-2">
        {records.map(({ game, row, rank }) => (
          <li key={game.id} className="card flex items-center gap-3 p-4">
            <span className="text-2xl" aria-hidden>
              {gameEmoji(game.name)}
            </span>
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate font-bold">{game.name}</span>
              <span className="text-xs text-muted">
                {row.played} played · {row.wins} {game.format === "teams" ? "won" : "won (1st)"}
                {game.format === "ffa" && ` · avg place ${(row.placeTotal / row.played).toFixed(1)}`}
              </span>
            </span>
            <span className="flex flex-col items-end">
              <span className="text-xl num">{Math.round(row.rating)}</span>
              <span className="text-xs text-muted">{rank ? `${ordinal(rank)} all time` : "not ranked yet"}</span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Settings (admins)
// ---------------------------------------------------------------------------

const OTHER = "__other__";

export function GamesSettings() {
  const { view, data, reload } = useGroupContext();
  /** The game picked from the list, OTHER for a name of your own, or "" before choosing. */
  const [pick, setPick] = useState("");
  const [name, setName] = useState("");
  const [format, setFormat] = useState<GameFormat>("ffa");
  const { busy, error, run } = useAction();
  const [removing, setRemoving] = useState<Game | null>(null);
  const count = (id: string) => data.cardResults.filter((r) => r.gameId === id).length;
  const active = activeGames(data.games);
  const removed = data.games.filter((g) => g.archivedAt);

  return (
    <section className="card flex flex-col gap-3 p-5">
      <h2 className="text-lg font-bold">Games</h2>
      <p className="-mt-2 text-sm text-muted">FIFA / EA FC is always here. Add the other games you play, like Ludo or UNO; each gets its own table.</p>
      {active.length > 0 && (
        <ul className="flex flex-col divide-y divide-foreground/5">
          {active.map((g) => (
            <li key={g.id} className="flex min-h-12 items-center gap-3">
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate font-semibold">
                  {gameEmoji(g.name)} {g.name}
                </span>
                <span className="text-xs text-muted">
                  {FORMAT_LABEL[g.format]} · {count(g.id)} {count(g.id) === 1 ? "game" : "games"} played
                </span>
              </span>
              <button className="btn-quiet min-h-10 px-3 text-sm" onClick={() => setRemoving(g)}>
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          run(async () => {
            await db().addGame(view.id, name, format);
            setName("");
            setPick("");
            await reload();
          });
        }}
      >
        <label className="flex flex-col gap-1.5">
          <span className="label">Add a game</span>
          <select
            className="field select"
            value={pick}
            onChange={(e) => {
              const value = e.target.value;
              const preset = value === OTHER ? undefined : gamePreset(value);
              setPick(value);
              setName(preset?.name ?? "");
              setFormat(preset?.format ?? "ffa");
            }}
          >
            <option value="" disabled>
              Choose a game…
            </option>
            <option value="football" disabled>
              ⚽ FIFA / EA FC (always here)
            </option>
            {GAME_LIST.map((group) => (
              <optgroup key={group.group} label={group.group}>
                {group.games.map((g) => {
                  const added = active.some((a) => a.name.toLowerCase() === g.name.toLowerCase());
                  return (
                    <option key={g.name} value={g.name} disabled={added}>
                      {`${g.emoji} ${g.name}${added ? " (added)" : ""}`}
                    </option>
                  );
                })}
              </optgroup>
            ))}
            <option value={OTHER}>Other: type a name</option>
          </select>
        </label>
        {pick === OTHER && (
          <input className="field" placeholder="Game name, e.g. Jenga" value={name} onChange={(e) => setName(e.target.value)} maxLength={30} aria-label="Game name" autoFocus />
        )}
        {pick && (
          <Segmented<GameFormat>
            label="How it is played"
            value={format}
            onChange={setFormat}
            options={[
              { value: "ffa", label: "Everyone for themselves" },
              { value: "teams", label: "2 vs 2" },
            ]}
          />
        )}
        {error && <ErrorNote message={error} />}
        <button className="btn" disabled={busy || !name.trim()}>
          <Icon name="plus" size={18} />
          {name.trim() ? `Add ${gameEmoji(name)} ${name.trim()}` : "Add game"}
        </button>
      </form>
      {removed.length > 0 && (
        <>
          <h3 className="label mt-2">Removed</h3>
          <ul className="flex flex-col divide-y divide-foreground/5">
            {removed.map((g) => (
              <li key={g.id} className="flex min-h-12 items-center gap-3">
                <span className="flex-1 truncate text-muted">
                  {gameEmoji(g.name)} {g.name}
                </span>
                <button className="btn-quiet min-h-10 px-3 text-sm" onClick={() => run(async () => (await db().restoreGame(g.id), await reload()))}>
                  Add back
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      <Confirm
        open={!!removing}
        title={`Remove ${removing?.name}?`}
        body={
          removing && count(removing.id) > 0
            ? `Its ${count(removing.id)} results and its table stay. Nobody can enter a new ${removing.name} result until you add it back.`
            : "It has no results, so it is deleted."
        }
        action="Remove"
        onClose={() => setRemoving(null)}
        onConfirm={async () => {
          if (removing) await db().removeGame(removing.id);
          await reload();
        }}
      />
    </section>
  );
}
