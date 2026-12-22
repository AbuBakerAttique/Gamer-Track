import Link from "next/link";
import { connection } from "next/server";
import { countryFlag, countryName } from "@/lib/countries";
import { globalTable } from "@/lib/game/global";
import { publicGlobal } from "@/lib/public-data";

/** Top public players worldwide, for visitors on the landing page. Only players who opted in. */
export async function PublicGlobalTable() {
  await connection();
  const rows = globalTable(await publicGlobal())
    .filter((r) => r.played > 0)
    .slice(0, 10);
  if (!rows.length) {
    // No public players yet: show the table's shape with empty places.
    return (
      <section className="flex flex-col gap-3">
        <h2 className="label">Global top players</h2>
        <ol className="card flex flex-col gap-1 !p-2" aria-label="No players yet">
          {[1, 2, 3, 4, 5].map((n) => (
            <li key={n} className="flex min-h-11 items-center gap-3 rounded-2xl px-3 text-sm text-muted">
              <span className={`w-6 font-black tabular-nums ${n === 1 ? "text-gold" : ""}`}>{n}</span>
              <span className="size-5 rounded-full bg-raised" aria-hidden />
              <span className="flex-1 truncate font-semibold">{n === 1 ? "This could be you" : "Empty place"}</span>
              <span className="tabular-nums">0-0-0</span>
              <span className="w-12 text-right font-bold tabular-nums">–</span>
            </li>
          ))}
        </ol>
        <p className="text-xs text-muted">
          No one here yet. Create an account, turn on your public profile on the Global page, and challenge a friend online. Confirmed results show up here, with your flag.
        </p>
      </section>
    );
  }
  return (
    <section className="flex flex-col gap-3">
      <h2 className="label">Global top players</h2>
      <ol className="card flex flex-col gap-1 !p-2">
        {rows.map((r, i) => (
          <li key={r.id} className="flex min-h-11 items-center gap-3 rounded-2xl px-3 text-sm">
            <span className={`w-6 font-black tabular-nums ${i === 0 && !r.provisional ? "text-gold" : "text-muted"}`}>{r.provisional ? "–" : i + 1}</span>
            {r.country ? (
              <span className="text-xl leading-none" role="img" aria-label={countryName(r.country)} title={countryName(r.country)}>
                {countryFlag(r.country)}
              </span>
            ) : (
              <span className="w-5" aria-hidden />
            )}
            <span className="flex-1 truncate font-semibold">@{r.username}</span>
            <span className="tabular-nums text-muted">
              {r.won}-{r.drawn}-{r.lost}
            </span>
            <span className="w-12 text-right font-bold tabular-nums">{r.rating}</span>
          </li>
        ))}
      </ol>
      <p className="text-xs text-muted">
        Players who chose to show their results. Win-draw-loss and rating from confirmed online challenges. – means fewer than 10 matches so far.{" "}
        <Link href="/global" className="font-semibold text-accent underline">
          Join the global table
        </Link>
      </p>
    </section>
  );
}
