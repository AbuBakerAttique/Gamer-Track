// Draws a shared card as a 1200x630 PNG on the server (PLAN.md: "Result cards: images
// generated on the server"). The same image is the link preview in WhatsApp and the file
// people save and paste. Only flexbox works here (Satori), so every box sets display.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { APP_NAME } from "./brand";
import type { Card, PlayerCard, RankCard, RecapCard, ResultCard, SeasonCard, SharedCard, YearCard } from "./game/cards";
import { monthName, ordinal, shortDate } from "./format";

export const CARD_SIZE = { width: 1200, height: 630 };
/** Instagram stories and WhatsApp status. */
export const STORY_SIZE = { width: 1080, height: 1920 };
export const isStory = (card: Card) => card.kind === "player" || card.kind === "rank";

// Game night, like the app: flat black and white, with yellow for first place and gains.
const INK = "#000000";
const SURFACE = "#1c1c1c";
const TEXT = "#ffffff";
const MUTED = "#d6d6d6";
const ACCENT = "#ffffff";
const GOLD = "#ffd60a";
const CORAL = "#ffa199";
const GAIN = "#ffd60a";

const font = (file: string) => readFile(join(process.cwd(), "assets/fonts", file));
const fonts = Promise.all([font("Geist-Regular.ttf"), font("Geist-Bold.ttf"), font("Geist-Black.ttf"), font("Geist-BlackItalic.ttf")]).then(
  ([regular, bold, black, blackItalic]) => [
    { name: "Geist", data: regular, weight: 400 as const, style: "normal" as const },
    { name: "Geist", data: bold, weight: 700 as const, style: "normal" as const },
    { name: "Geist", data: black, weight: 900 as const, style: "normal" as const },
    { name: "Geist", data: blackItalic, weight: 900 as const, style: "italic" as const },
  ],
);

const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `-${Math.abs(n)}` : "0");
const changeColour = (n: number) => (n > 0 ? GAIN : n < 0 ? CORAL : MUTED);

export async function cardImage(shared: SharedCard, link: string): Promise<ImageResponse> {
  const story = isStory(shared.card);
  const element = story ? <Story link={link} card={shared.card as PlayerCard | RankCard} /> : <Frame groupName={shared.groupName} link={link} card={shared.card} />;
  return new ImageResponse(element, {
    ...(story ? STORY_SIZE : CARD_SIZE),
    fonts: await fonts,
    headers: { "Cache-Control": "public, max-age=300" },
  });
}

function Frame({ groupName, link, card }: { groupName: string; link: string; card: Card }) {
  return (
    <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: INK, color: TEXT, fontFamily: "Geist", padding: "44px 56px" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 26 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 14, fontWeight: 700 }}>
          <svg width="34" height="34" viewBox="0 0 40 40">
            <rect x="2" y="2" width="36" height="36" rx="9" fill={GOLD} />
            <circle cx="12" cy="12" r="3.6" fill={INK} />
            <circle cx="20" cy="20" r="3.6" fill={INK} />
            <circle cx="28" cy="28" r="3.6" fill={INK} />
          </svg>
          <span style={{ maxWidth: 640, overflow: "hidden", whiteSpace: "nowrap", textOverflow: "ellipsis" }}>{groupName}</span>
        </div>
        <span style={{ color: MUTED }}>{subtitle(card)}</span>
      </div>
      <div style={{ display: "flex", flex: 1, flexDirection: "column", justifyContent: "center" }}>
        {card.kind === "result" && <Result card={card} />}
        {card.kind === "recap" && <Recap card={card} />}
        {card.kind === "season" && <Season card={card} />}
        {card.kind === "year" && <Year card={card} />}
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 22, color: MUTED }}>
        <span>{link}</span>
        <span style={{ fontWeight: 700, color: TEXT }}>{APP_NAME}</span>
      </div>
    </div>
  );
}

/** A 1080x1920 card for stories and status: one big number, made to be read on a phone. */
function Story({ link, card }: { link: string; card: PlayerCard | RankCard }) {
  const big = card.kind === "rank" ? `#${card.rank}` : String(card.rating);
  const lines =
    card.kind === "rank"
      ? [`of ${card.of} · ${card.scope}`, `Rating ${card.rating}`]
      : [
          card.provisional ? "Global rating · provisional" : "Global rating",
          `Won ${card.won} · drew ${card.drawn} · lost ${card.lost}`,
          ...(card.country ? [card.country] : []),
        ];
  return (
    <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: INK, color: TEXT, fontFamily: "Geist", padding: "120px 90px" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 20, fontSize: 40, fontWeight: 700 }}>
        <svg width="56" height="56" viewBox="0 0 40 40">
          <rect x="2" y="2" width="36" height="36" rx="9" fill={GOLD} />
          <circle cx="12" cy="12" r="3.6" fill={INK} />
          <circle cx="20" cy="20" r="3.6" fill={INK} />
          <circle cx="28" cy="28" r="3.6" fill={INK} />
        </svg>
        {APP_NAME} global
      </div>
      <div style={{ display: "flex", flex: 1, flexDirection: "column", justifyContent: "center", gap: 24 }}>
        <span style={{ fontSize: 76, fontWeight: 900, letterSpacing: "-0.03em" }}>{`@${card.username}`}</span>
        <span style={{ fontSize: 300, fontWeight: 900, fontStyle: "italic", letterSpacing: "-0.05em", color: card.kind === "rank" && card.rank === 1 ? GOLD : ACCENT }}>{big}</span>
        {lines.map((line, i) => (
          <span key={i} style={{ fontSize: 48, color: i === 0 ? TEXT : MUTED, fontWeight: i === 0 ? 700 : 400 }}>
            {line}
          </span>
        ))}
      </div>
      <span style={{ fontSize: 36, color: MUTED }}>{link}</span>
    </div>
  );
}

function subtitle(card: Card) {
  if (card.kind === "result") return `${card.size} · ${shortDate(card.playedAt)} · ${card.halfLength} min halves`;
  if (card.kind === "recap") return `Game night · ${shortDate(card.startedAt)}`;
  if (card.kind === "season") return `${monthName(card.season)} season`;
  if (card.kind === "year") return "The year in review";
  return "";
}

function Callouts({ lines, max }: { lines: string[]; max: number }) {
  if (!lines.length) return null;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 22, fontSize: 24 }}>
      {lines.slice(0, max).map((line, i) => (
        <div key={i} style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <div style={{ width: 10, height: 10, borderRadius: 5, background: ACCENT }} />
          <span>{line}</span>
        </div>
      ))}
    </div>
  );
}

function Result({ card }: { card: ResultCard }) {
  const side = (players: ResultCard["sideA"], change: number, club: string, won: boolean, align: "flex-start" | "flex-end") => (
    <div style={{ display: "flex", flexDirection: "column", alignItems: align, flex: 1, gap: 8 }}>
      {players.map((p, i) => (
        <div key={i} style={{ display: "flex", flexDirection: "column", alignItems: align, gap: 4 }}>
          <span style={{ fontSize: players.length > 1 ? 44 : 58, fontWeight: 900, textTransform: "uppercase", letterSpacing: "-0.03em", color: won ? TEXT : MUTED }}>
            {p.name}
          </span>
          <div style={{ display: "flex", gap: 12, fontSize: 24, alignItems: "center" }}>
            <span style={{ color: MUTED }}>{p.rating}</span>
            <span style={{ fontWeight: 700, color: changeColour(change) }}>{signed(change)}</span>
            {p.streak && (
              <span style={{ border: `2px solid ${ACCENT}`, color: ACCENT, borderRadius: 999, padding: "2px 12px", fontSize: 18, fontWeight: 700, textTransform: "uppercase" }}>
                {p.streak}
              </span>
            )}
          </div>
        </div>
      ))}
      {club && <span style={{ fontSize: 22, color: MUTED }}>{club}</span>}
    </div>
  );
  const penalty = card.penaltyWinner ? (card.penaltyWinner === "a" ? card.sideA : card.sideB).map((p) => p.name).join(" & ") : null;
  return (
    <div style={{ display: "flex", flexDirection: "column" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 32 }}>
        {side(card.sideA, card.change, card.clubA, card.goalsA >= card.goalsB, "flex-start")}
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
          <span style={{ fontSize: 150, fontWeight: 900, letterSpacing: "-0.04em", color: ACCENT }}>{`${card.goalsA}-${card.goalsB}`}</span>
          {penalty && <span style={{ fontSize: 22, color: MUTED }}>{`${penalty} won on penalties`}</span>}
        </div>
        {side(card.sideB, card.changeB, card.clubB, card.goalsB >= card.goalsA, "flex-end")}
      </div>
      <Callouts lines={card.callouts} max={3} />
    </div>
  );
}

function Recap({ card }: { card: RecapCard }) {
  const shown = card.results.slice(-7);
  const table = card.movement[0];
  return (
    <div style={{ display: "flex", flexDirection: "column" }}>
      <span style={{ fontSize: 56, fontWeight: 900, textTransform: "uppercase", letterSpacing: "-0.03em" }}>
        {`${card.matches} ${card.matches === 1 ? "match" : "matches"} tonight`}
      </span>
      <div style={{ display: "flex", gap: 32, marginTop: 18 }}>
        <div style={{ display: "flex", flexDirection: "column", flex: 1, gap: 6 }}>
          {card.results.length > shown.length && <span style={{ fontSize: 20, color: MUTED }}>{`Last ${shown.length} of ${card.results.length}`}</span>}
          {shown.map((r, i) => (
            <div key={i} style={{ display: "flex", alignItems: "center", gap: 12, fontSize: 24, background: SURFACE, borderRadius: 16, padding: "6px 16px" }}>
              <span style={{ flex: 1, textAlign: "right", color: r.goalsA >= r.goalsB ? TEXT : MUTED, overflow: "hidden", whiteSpace: "nowrap" }}>{r.a}</span>
              <span style={{ fontWeight: 900, width: 76, textAlign: "center" }}>{`${r.goalsA}-${r.goalsB}`}</span>
              <span style={{ flex: 1, color: r.goalsB >= r.goalsA ? TEXT : MUTED, overflow: "hidden", whiteSpace: "nowrap" }}>{r.b}</span>
            </div>
          ))}
        </div>
        {table && (
          <div style={{ display: "flex", flexDirection: "column", width: 430, gap: 6 }}>
            <span style={{ fontSize: 20, color: MUTED }}>{`${table.size} table after tonight`}</span>
            {table.rows.slice(0, 6).map((row, i) => (
              <div key={i} style={{ display: "flex", alignItems: "center", gap: 12, fontSize: 24 }}>
                <span style={{ width: 40, fontWeight: 900, color: row.rank === 1 ? GOLD : MUTED }}>{row.rank ?? "-"}</span>
                <span style={{ flex: 1, fontWeight: 700, overflow: "hidden", whiteSpace: "nowrap" }}>{row.name}</span>
                <span style={{ color: MUTED }}>{row.rating}</span>
                <span style={{ width: 64, textAlign: "right", fontWeight: 700, color: changeColour(row.change) }}>{signed(row.change)}</span>
              </div>
            ))}
          </div>
        )}
      </div>
      <Callouts lines={card.callouts} max={2} />
    </div>
  );
}

function Season({ card }: { card: SeasonCard }) {
  return (
    <div style={{ display: "flex", flexDirection: "column" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
        <span style={{ fontSize: 72, fontWeight: 900, textTransform: "uppercase", letterSpacing: "-0.03em" }}>{card.name}</span>
        {card.tables.some((t) => t.champion) && (
          <span style={{ border: `2px solid ${GOLD}`, color: GOLD, borderRadius: 999, padding: "4px 16px", fontSize: 22, fontWeight: 700, textTransform: "uppercase" }}>
            Champion
          </span>
        )}
      </div>
      <div style={{ display: "flex", gap: 28, marginTop: 22 }}>
        {card.tables.map((t) => (
          <div key={t.size} style={{ display: "flex", flexDirection: "column", flex: 1, gap: 10, background: SURFACE, borderRadius: 28, padding: "22px 28px" }}>
            <span style={{ fontSize: 20, color: MUTED, textTransform: "uppercase" }}>{t.size}</span>
            <div style={{ display: "flex", alignItems: "baseline", gap: 16 }}>
              <span style={{ fontSize: 64, fontWeight: 900, color: t.champion ? GOLD : ACCENT }}>{t.rating}</span>
              <span style={{ fontSize: 24, color: MUTED }}>{t.rank ? `${ordinal(t.rank)} of ${t.ranked}` : "not ranked"}</span>
            </div>
            <span style={{ fontSize: 26, fontWeight: 700 }}>{`Won ${t.won} · drew ${t.drawn} · lost ${t.lost}`}</span>
            {t.bestWin && <span style={{ fontSize: 22 }}>{`Best win: ${t.bestWin.score} v ${t.bestWin.opponents} (rated ${t.bestWin.opponentRating})`}</span>}
            {t.rival && <span style={{ fontSize: 22, color: MUTED }}>{`Rival: ${t.rival.name}, ${t.rival.played} played, ${t.rival.won}-${t.rival.drawn}-${t.rival.lost}`}</span>}
          </div>
        ))}
      </div>
    </div>
  );
}

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const oneLine = { overflow: "hidden", whiteSpace: "nowrap", textOverflow: "ellipsis" } as const;

/** The group's year: the big number, the totals, four awards and the rivalry of the year. */
function Year({ card }: { card: YearCard }) {
  const totals = [
    count(card.matches, "match", "matches"),
    count(card.goals, "goal"),
    count(card.nights, "game night"),
    card.cardGames ? count(card.cardGames, "card game") : count(card.players, "player"),
  ];
  const r = card.rivalry;
  return (
    <div style={{ display: "flex", gap: 40, alignItems: "stretch" }}>
      <div style={{ display: "flex", flexDirection: "column", width: 340, justifyContent: "center" }}>
        <span style={{ fontSize: 132, fontWeight: 900, fontStyle: "italic", letterSpacing: "-0.05em", color: GOLD, lineHeight: 1 }}>{String(card.year)}</span>
        <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 24, fontSize: 28 }}>
          {totals.map((t, i) => (
            <span key={i} style={{ fontWeight: i === 0 ? 700 : 400, color: i === 0 ? TEXT : MUTED }}>
              {t}
            </span>
          ))}
        </div>
      </div>
      <div style={{ display: "flex", flexDirection: "column", flex: 1, gap: 16, justifyContent: "center" }}>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 16 }}>
          {card.awards.map((a) => (
            <div key={a.id} style={{ display: "flex", flexDirection: "column", width: 340, gap: 4, background: SURFACE, borderRadius: 24, padding: "16px 22px" }}>
              <span style={{ fontSize: 18, color: MUTED, textTransform: "uppercase" }}>{a.title}</span>
              <span style={{ fontSize: 32, fontWeight: 900, ...oneLine }}>{a.names}</span>
              <span style={{ fontSize: 22, color: a.id === "scorer" || a.id === "wins" ? GOLD : TEXT, fontWeight: 700 }}>{a.value}</span>
            </div>
          ))}
        </div>
        {r && (
          <div style={{ display: "flex", flexDirection: "column", gap: 2, fontSize: 22 }}>
            <span style={{ fontSize: 18, color: MUTED, textTransform: "uppercase" }}>Rivalry of the year</span>
            <span style={{ fontWeight: 700, ...oneLine }}>
              {`${r.a} ${r.winsA}-${r.winsB} ${r.b}${r.draws ? `, ${count(r.draws, "draw")}` : ""} · ${count(r.played, "meeting")}`}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
