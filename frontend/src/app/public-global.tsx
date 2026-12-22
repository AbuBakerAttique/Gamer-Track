import Link from "next/link";
import { connection } from "next/server";
import { countryFlag, countryName } from "@/lib/countries";
import { globalTable } from "@/lib/game/global";
import { publicGlobal } from "@/lib/public-data";

/** Top public players worldwide, for visitors on the landing page. Only players who opted in. */
export async function PublicGlobalTable() {
  await connection();
  // Everyone with a public profile, players with results first. New players show with no rating yet.
  const rows = globalTable(await publicGlobal()).slice(0, 10);
  if (!rows.length) {
    // No public players yet: show the table's shape with empty places.
    return (
      <section className="flex flex-col gap-3">
        <h2 className="label">Global top players</h2>
        <ol className="card flex flex-col gap-1 !p-2" aria-label="No players yet">
          <Columns />
          {[1, 2, 3, 4, 5].map((n) => (
            <li key={n} className="flex min-h-11 items-center gap-2 rounded-2xl px-2 text-sm text-muted sm:gap-3 sm:px-3">
              <span className={`w-6 font-black tabular-nums ${n === 1 ? "text-gold" : ""}`}>{n}</span>
              <span className="size-5 shrink-0 rounded-full bg-raised" aria-hidden />
              <span className="flex-1 truncate font-semibold">{n === 1 ? "This could be you" : "Empty place"}</span>
              <span className="hidden tabular-nums sm:inline">0-0-0</span>
              <span className="w-8 text-right tabular-nums">0</span>
              <span className="w-12 text-right font-bold tabular-nums">–</span>
            </li>
          ))}
        </ol>
        <p className="text-xs text-muted">
          No one here yet. To show up, open the Global page and turn on your public profile. Your rating comes from confirmed 1v1 games: online challenges and group games against other players with an account.
        </p>
      </section>
    );
  }
  return (
    <section className="flex flex-col gap-3">
      <h2 className="label">Global top players</h2>
      <ol className="card flex flex-col gap-1 !p-2">
        <Columns />
        {rows.map((r, i) => (
          <li key={r.id} className="flex min-h-11 items-center gap-2 rounded-2xl px-2 py-1.5 text-sm sm:gap-3 sm:px-3">
            <span className={`w-6 font-black tabular-nums ${i === 0 && !r.provisional ? "text-gold" : "text-muted"}`}>{r.provisional ? "–" : i + 1}</span>
            {r.country ? (
              <span className="w-5 shrink-0 text-xl leading-none" role="img" aria-label={countryName(r.country)} title={countryName(r.country)}>
                {countryFlag(r.country)}
              </span>
            ) : (
              <span className="w-5 shrink-0" aria-hidden />
            )}
            {/* Phones: W-D-L sits under the name, so the name keeps its room. */}
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate font-semibold">@{r.username}</span>
              <span className="text-xs text-muted tabular-nums sm:hidden">
                {r.won}-{r.drawn}-{r.lost}
              </span>
            </span>
            <span className="hidden tabular-nums text-muted sm:inline">
              {r.won}-{r.drawn}-{r.lost}
            </span>
            <span className="w-8 text-right font-semibold tabular-nums">{r.points}</span>
            <span className={`w-12 text-right font-bold tabular-nums ${r.played ? "" : "text-xs font-semibold text-muted"}`}>{r.played ? r.rating : "New"}</span>
          </li>
        ))}
        {Array.from({ length: Math.max(0, 5 - rows.length) }, (_, i) => (
          <li key={`empty-${i}`} className="flex min-h-11 items-center gap-2 rounded-2xl px-2 text-sm text-muted sm:gap-3 sm:px-3">
            <span className="w-6 font-black">–</span>
            <span className="size-5 shrink-0 rounded-full bg-raised" aria-hidden />
            <span className="flex-1 truncate font-semibold">Empty place</span>
            <span className="hidden tabular-nums sm:inline">0-0-0</span>
            <span className="w-8 text-right tabular-nums">0</span>
            <span className="w-12 text-right font-bold">–</span>
          </li>
        ))}
      </ol>
      <p className="text-xs text-muted">
        Players who turned on their public profile. W-D-L (wins, draws, losses), points (Pts: win 3, draw 1, plus 1 per goal) and rating come from confirmed 1v1 games, online challenges and group games against players with an account. A – in the # column means fewer than 10 matches so far; New means no games yet.{" "}
        <Link href="/global" className="font-semibold text-accent underline">
          Join the global table
        </Link>{" "}
        ·{" "}
        <Link href="/rules" className="font-semibold text-accent underline">
          How points work
        </Link>
      </p>
    </section>
  );
}

/** Column names, so "0-0-0" reads as wins, draws and losses. A list item, so it can sit inside the list. */
function Columns() {
  return (
    <li className="flex items-center gap-2 px-2 pt-1 text-[11px] sm:gap-3 sm:px-3 font-bold tracking-wide text-muted uppercase" aria-hidden>
      <span className="w-6">#</span>
      <span className="w-5" />
      <span className="flex-1">Player</span>
      <span className="hidden sm:inline" title="Wins - draws - losses">W-D-L</span>
      <span className="w-8 text-right" title="Points">Pts</span>
      <span className="w-12 text-right">Rating</span>
    </li>
  );
}
