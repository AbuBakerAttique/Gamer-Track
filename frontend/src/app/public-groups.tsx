import Link from "next/link";
import { connection } from "next/server";
import { Icon } from "@/components/ui";
import { publicGroupData } from "@/lib/game/cards";
import { Stats } from "@/lib/game/views";
import { publicGroup, publicGroups } from "@/lib/public-data";

/** Groups that opted in, with the top of their table (PLAN.md: "appear on the home page with their table"). */
export async function PublicGroupList() {
  await connection();
  const list = (await publicGroups()).slice(0, 6);
  if (!list.length) return null;
  const now = new Date().toISOString();
  const groups = await Promise.all(
    list.map(async (g) => {
      const pub = await publicGroup(g.id);
      if (!pub) return null;
      const data = publicGroupData(pub);
      const stats = new Stats(data, now);
      const names = new Map(data.players.map((p) => [p.id, p.name]));
      const top = stats.tables(stats.season)["1v1"].ranked.slice(0, 3).map((r) => ({ id: r.playerId, name: names.get(r.playerId) ?? "Someone", rating: Math.round(r.rating) }));
      return { ...g, top };
    }),
  );
  return (
    <section className="flex flex-col gap-3">
      <h2 className="label">Public groups</h2>
      <ul className="flex flex-col gap-3">
        {groups.map(
          (g) =>
            g && (
              <li key={g.id}>
                <Link href={`/p/${g.id}`} className="card flex flex-col gap-2 p-4 transition active:scale-[0.99]">
                  <span className="flex items-center gap-2">
                    <span className="flex-1 truncate font-bold">{g.name}</span>
                    <span className="text-xs text-muted">{g.members} players</span>
                    <Icon name="arrow" size={18} className="text-muted" />
                  </span>
                  {g.top.length ? (
                    <ol className="flex flex-col gap-1 text-sm">
                      {g.top.map((r, i) => (
                        <li key={r.id} className="flex gap-3">
                          <span className={`w-4 font-black ${i === 0 ? "text-gold" : "text-muted"}`}>{i + 1}</span>
                          <span className="flex-1 truncate">{r.name}</span>
                          <span className="tabular-nums text-muted">{r.rating}</span>
                        </li>
                      ))}
                    </ol>
                  ) : (
                    <span className="text-sm text-muted">{g.matches} matches · nobody ranked this month yet</span>
                  )}
                </Link>
              </li>
            ),
        )}
      </ul>
    </section>
  );
}
