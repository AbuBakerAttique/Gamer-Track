import Link from "next/link";
import { connection } from "next/server";
import { Crown, Medal } from "@/components/ui";
import { countryFlag, countryName } from "@/lib/countries";
import { chainTable } from "@/lib/game/chain";
import { globalTable, type GlobalPlayer } from "@/lib/game/global";
import { publicChain, publicGlobal } from "@/lib/public-data";
import { GlobalTablePicker } from "./global-table-picker";

/** Top public players worldwide, for visitors on the landing page. Only players who opted in. */
export async function PublicGlobalTable() {
  await connection();
  const [data, chainGames] = await Promise.all([publicGlobal(), publicChain()]);
  return <GlobalTablePicker fifa={<FifaTable data={data} />} chain={<ChainTable players={data.players} games={chainGames} />} />;
}

/** Flag of a player's country, or a gap of the same width. */
function Flag({ country }: { country: string }) {
  return country ? (
    <span className="w-5 shrink-0 text-xl leading-none" role="img" aria-label={countryName(country)} title={countryName(country)}>
      {countryFlag(country)}
    </span>
  ) : (
    <span className="w-5 shrink-0" aria-hidden />
  );
}

/** Chain Five worldwide: all-time points of public players (5 a line, +5 for a win, -5 for a loss). */
function ChainTable({ players, games }: { players: GlobalPlayer[]; games: Parameters<typeof chainTable>[0] }) {
  const byId = new Map(players.map((p) => [p.id, p]));
  const rows = chainTable(games).filter((r) => byId.has(r.userId)).slice(0, 50);
  return (
    <>
      {rows.length === 0 ? (
        <p className="card p-4 text-sm text-muted">No Chain Five games won by public players yet.</p>
      ) : (
        <div className="card !p-2">
          <div className="flex items-center gap-2 px-2 pt-1 pb-1 text-[11px] font-bold tracking-wide text-muted uppercase sm:gap-3 sm:px-3" aria-hidden>
            <span className="w-7">#</span>
            <span className="w-5" />
            <span className="flex-1">Player</span>
            <span className="w-12 text-right">Lines</span>
            <span className="w-10 text-right">Wins</span>
            <span className="w-12 text-right">Pts</span>
          </div>
          <ol className="flex max-h-[15.5rem] flex-col gap-1 overflow-y-auto overscroll-contain">
            {rows.map((r, i) => {
              const p = byId.get(r.userId)!;
              return (
                <li key={r.userId} className={`flex min-h-11 items-center gap-2 rounded-2xl px-2 py-1.5 text-sm sm:gap-3 sm:px-3 ${i < 3 ? `podium-${i + 1}` : ""}`}>
                  <span className="w-7 num font-semibold">
                    <Medal rank={i + 1} />
                  </span>
                  <Flag country={p.country} />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className={`truncate font-semibold ${i === 0 ? "text-gold" : ""}`}>
                      {i === 0 && <Crown />} @{p.username}
                    </span>
                    <span className="text-xs text-muted tabular-nums">{r.played} played</span>
                  </span>
                  <span className="w-12 text-right tabular-nums text-muted">{r.lines}</span>
                  <span className="w-10 text-right tabular-nums text-muted">{r.wins}</span>
                  <span className="w-12 text-right font-bold tabular-nums">{r.points}</span>
                </li>
              );
            })}
          </ol>
          {rows.length > 5 && <p className="px-3 pt-2 text-center text-xs text-muted">Top {rows.length} · scroll for more</p>}
        </div>
      )}
      <p className="text-xs text-muted">
        Players who turned on their public profile, from Chain Five games won in their groups, all time: 5 points for each line of five, 5 more for a win, 5 off
        for a loss.{" "}
        <Link href="/global" className="font-semibold text-accent underline">
          Join the global table
        </Link>{" "}
        ·{" "}
        <Link href="/chain-five" className="font-semibold text-accent underline">
          Chain Five rules
        </Link>
      </p>
    </>
  );
}

/** FIFA worldwide: rating and points from confirmed 1v1 games. */
function FifaTable({ data }: { data: Awaited<ReturnType<typeof publicGlobal>> }) {
  // Everyone with a public profile, players with results first. New players show with no rating yet.
  const rows = globalTable(data).slice(0, 50);
  if (!rows.length) {
    return (
      <>
        <p className="card p-4 text-sm text-muted">
          No one here yet. To show up, open the Global page and turn on your public profile. Your rating comes from confirmed 1v1 games: online challenges and
          group games against other players with a public profile.
        </p>
      </>
    );
  }
  return (
    <>
      {/* Five rows show; the rest scroll inside the card. */}
      <div className="card !p-2">
        <Columns />
        <ol className="flex max-h-[15.5rem] flex-col gap-1 overflow-y-auto overscroll-contain">
          {rows.map((r, i) => (
            <li
              key={r.id}
              className={`flex min-h-11 items-center gap-2 rounded-2xl px-2 py-1.5 text-sm sm:gap-3 sm:px-3 ${i < 3 && r.played > 0 ? `podium-${i + 1}` : ""}`}
            >
              <span className="w-7 num font-semibold">{r.played > 0 ? <Medal rank={i + 1} /> : <span className="text-muted">{i + 1}</span>}</span>
              <Flag country={r.country} />
              {/* Phones: W-D-L sits under the name, so the name keeps its room. */}
              <span className="flex min-w-0 flex-1 flex-col">
                <span className={`truncate font-semibold ${i === 0 && r.played > 0 ? "text-gold" : ""}`}>
                  {i === 0 && r.played > 0 && <Crown />} @{r.username}
                </span>
                <span className="text-xs text-muted tabular-nums sm:hidden">
                  {r.won}-{r.drawn}-{r.lost}
                </span>
              </span>
              <span className="hidden tabular-nums text-muted sm:inline">
                {r.won}-{r.drawn}-{r.lost}
              </span>
              <span className="w-8 text-right font-semibold tabular-nums">{r.points}</span>
              <span className={`w-12 text-right font-bold tabular-nums ${r.played ? "" : "text-xs font-semibold text-muted"}`}>
                {r.played ? r.rating : "New"}
              </span>
            </li>
          ))}
        </ol>
        {rows.length > 5 && <p className="px-3 pt-2 text-center text-xs text-muted">Top {rows.length} · scroll for more</p>}
      </div>
      <p className="text-xs text-muted">
        Players who turned on their public profile. W-D-L (wins, draws, losses), points (Pts: win 3, draw 1, plus 1 per goal) and rating come from confirmed 1v1
        games, online challenges and group games between players with a public profile. Players with fewer than 10 matches come after the others, by points; New means no
        games yet.{" "}
        <Link href="/global" className="font-semibold text-accent underline">
          Join the global table
        </Link>{" "}
        ·{" "}
        <Link href="/rules" className="font-semibold text-accent underline">
          How points work
        </Link>
      </p>
    </>
  );
}

/** Column names, so "0-0-0" reads as wins, draws and losses. Stays put while the rows scroll. */
function Columns() {
  return (
    <div className="flex items-center gap-2 px-2 pt-1 pb-1 text-[11px] sm:gap-3 sm:px-3 font-bold tracking-wide text-muted uppercase" aria-hidden>
      <span className="w-7">#</span>
      <span className="w-5" />
      <span className="flex-1">Player</span>
      <span className="hidden sm:inline" title="Wins - draws - losses">
        W-D-L
      </span>
      <span className="w-8 text-right" title="Points">
        Pts
      </span>
      <span className="w-12 text-right">Rating</span>
    </div>
  );
}
