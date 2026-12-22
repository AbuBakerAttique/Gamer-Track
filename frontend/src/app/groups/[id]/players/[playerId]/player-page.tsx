"use client";

import { useParams } from "next/navigation";
import { useMemo } from "react";
import { ShareCardButton } from "@/components/share-card";
import { SignedIn } from "@/components/signed-in";
import { Empty, Screen, TopBar, signed } from "@/components/ui";
import { monthName, shortDate } from "@/lib/format";
import { seasonCard, seasonsPlayed } from "@/lib/game/cards";
import { playerPage } from "@/lib/game/views";
import { GroupLoader } from "../../group-screen";
import { useGroupContext } from "../../context";

/** Every earned badge there is, so the ones not earned yet can be shown dashed. */
const ALL_BADGES = [
  "First Win",
  "5 matches",
  "10 matches",
  "25 matches",
  "50 matches",
  "100 matches",
  "3 wins in a row",
  "5 wins in a row",
  "10 wins in a row",
  "5 unbeaten",
  "Hat-trick",
  "Goal Fest",
  "Thrashing",
  "50 goals",
  "100 goals",
  "Dynamic Duo",
  "Big Night",
  "Marathon",
  "Streak Ender",
  "Perfect Night",
  "Clean Sheet",
  "10 clean sheets",
  "Season Champion",
];

export default function PlayerScreen() {
  return (
    <SignedIn>
      {(userId) => (
        <GroupLoader userId={userId}>
          <Profile />
        </GroupLoader>
      )}
    </SignedIn>
  );
}

function Profile() {
  const { playerId } = useParams<{ playerId: string }>();
  const { view, data, profiles, userId, name } = useGroupContext();
  const page = useMemo(() => playerPage(data, playerId, userId, profiles, new Date().toISOString()), [data, profiles, playerId, userId]);

  const back = `/groups/${view.id}?tab=players`;
  if (!page) {
    return (
      <Screen wide>
        <TopBar back={back} title="Player" />
        <Empty title="Player not found" />
      </Screen>
    );
  }
  const { player } = page;
  const earned = new Set(page.badges.map((b) => b.name));

  return (
    <Screen wide>
      <TopBar back={back} title={view.name} />
      <header className="flex items-center gap-4">
        <span className="grid size-16 shrink-0 place-items-center rounded-full bg-raised text-2xl font-black uppercase">{player.name[0]}</span>
        <div className="min-w-0">
          <h1 className="display truncate text-4xl">{player.name}</h1>
          <p className="text-sm text-muted">
            {player.guest ? "Guest" : `@${player.username}`} {player.id === view.me && "· you"} {player.removed && "· removed"}
          </p>
        </div>
      </header>

      {(["1v1", "2v2"] as const).map((k) => {
        const r = page.ratings[k];
        const rec = page.record[k];
        const st = page.streaks[k];
        if (!rec.played) return null;
        return (
          <section key={k} className="card grid grid-cols-3 gap-3 p-5 text-center">
            <p className="label col-span-3 text-left">{k}</p>
            <Stat value={r.season ?? "–"} label="rating this month" />
            <Stat value={`${rec.won}-${rec.drawn}-${rec.lost}`} label="W-D-L all time" />
            <Stat value={st.win >= 1 ? `${st.win}W` : st.unbeaten >= 1 ? `${st.unbeaten}U` : "–"} label="current streak" />
            <Stat value={r.allTime ?? "–"} label="all-time rating" />
            <Stat value={st.bestWin} label="best win streak" />
            <Stat value={st.weekly} label="weeks in a row" />
          </section>
        );
      })}

      {page.titles.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="label">Titles held now</h2>
          <div className="flex flex-wrap gap-2">
            {page.titles.map((t) => (
              <span key={`${t.name}${t.size}`} className={t.name === "Champion" ? "tag tag-gold" : "tag"}>
                {t.name} · {t.size === 1 ? "1v1" : "2v2"}
              </span>
            ))}
          </div>
        </section>
      )}

      <section className="flex flex-col gap-2">
        <h2 className="label">Badges</h2>
        <div className="flex flex-wrap gap-2">
          {page.badges.map((b, i) => (
            <span key={i} className="tag tag-live">
              {b.name}
              {b.detail && <span className="font-normal normal-case"> · {b.detail}</span>}
            </span>
          ))}
          {ALL_BADGES.filter((b) => !earned.has(b)).map((b) => (
            <span key={b} className="tag border-dashed text-muted">
              {b}
            </span>
          ))}
        </div>
        <p className="text-xs text-muted">Dashed badges are not earned yet. Badges are given by the app, never by hand.</p>
      </section>

      {page.headToHead && (
        <section className="card flex flex-col gap-1 p-5">
          <h2 className="label">You v {player.name}</h2>
          {page.headToHead.played ? (
            <p className="text-lg">
              Played {page.headToHead.played} · you won {page.headToHead.won}, drew {page.headToHead.drawn}, lost {page.headToHead.lost} · goals{" "}
              {page.headToHead.goalsFor}-{page.headToHead.goalsAgainst}
            </p>
          ) : (
            <p className="text-muted">You have not played each other yet.</p>
          )}
        </section>
      )}

      <SeasonCards playerId={player.id} />

      <section className="flex flex-col gap-2">
        <h2 className="label">Recent matches</h2>
        {page.recent.length === 0 && <p className="text-sm text-muted">No matches yet.</p>}
        <ul className="flex flex-col gap-1">
          {page.recent.map((m) => {
            const onA = m.sideA.includes(player.id);
            const change = Math.round(onA ? m.change : -m.change);
            return (
              <li key={m.id} className="flex min-h-11 items-center gap-2 rounded-2xl bg-surface px-4 text-sm">
                <span className="w-14 text-muted">{shortDate(m.playedAt)}</span>
                <span className="flex-1 truncate">
                  {m.sideA.map(name).join(" & ")} <b className="tabular-nums">{m.goalsA}-{m.goalsB}</b> {m.sideB.map(name).join(" & ")}
                </span>
                <span className={`tabular-nums ${change >= 0 ? "text-gain" : "text-danger"}`}>{signed(change)}</span>
              </li>
            );
          })}
        </ul>
      </section>
    </Screen>
  );
}

/** A card for each finished month the player played in (PLAN.md flow 8). */
function SeasonCards({ playerId }: { playerId: string }) {
  const { view, data } = useGroupContext();
  const seasons = useMemo(() => seasonsPlayed(data, playerId, new Date().toISOString()), [data, playerId]);
  if (!seasons.length) return null;
  return (
    <section className="flex flex-col gap-2">
      <h2 className="label">Season cards</h2>
      <ul className="flex flex-col gap-1">
        {seasons.map((season) => (
          <li key={season} className="flex min-h-11 items-center gap-2 rounded-2xl bg-surface pl-4 pr-1 text-sm">
            <span className="flex-1 font-semibold">{monthName(season)}</span>
            <ShareCardButton
              groupId={view.id}
              title={`${monthName(season)} season card`}
              label="Card"
              className="btn-quiet min-h-9 px-3 text-sm"
              iconSize={16}
              make={() => {
                const card = seasonCard(data, season, playerId);
                return card && { kind: "season", ref: `${season}:${playerId}`, card };
              }}
            />
          </li>
        ))}
      </ul>
    </section>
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
