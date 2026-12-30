"use client";

import { useState } from "react";
import { ShareCardButton } from "@/components/share-card";
import { Empty, Icon, signed } from "@/components/ui";
import { shortDate } from "@/lib/format";
import type { CardResult } from "@/lib/game/card-games";
import { globalHint } from "@/lib/game/global-hint";
import type { MatchView } from "@/lib/game/types";
import { AddCardResultButton, CardResultRow, CardResultSheet, type CardDraft } from "./card-games";
import { DisputeButton, NeedsSettling, StatusTag, ToConfirm } from "./confirm-panel";
import { useGroupContext } from "./context";
import { MatchSheet, type MatchDraft } from "./match-form";

type Item = { kind: "match"; match: MatchView } | { kind: "card"; result: CardResult };
const itemAt = (i: Item) => (i.kind === "match" ? i.match.playedAt : i.result.playedAt);
const itemId = (i: Item) => (i.kind === "match" ? i.match.id : i.result.id);
const itemSession = (i: Item) => (i.kind === "match" ? i.match.sessionId : i.result.sessionId);

/** Full history (football and card games), newest first, grouped by night. Admins tap a result to edit or delete it. */
export function MatchesTab() {
  const { view, data, admin } = useGroupContext();
  const [draft, setDraft] = useState<MatchDraft | null>(null);
  const [cardDraft, setCardDraft] = useState<CardDraft | null>(null);

  if (!view.matches.length && !data.cardResults.length) {
    return (
      <>
        <Empty title="No matches yet">Enter a football result from the Tonight tab, or a card game here.</Empty>
        <AddCardResultButton />
      </>
    );
  }

  const items: Item[] = [
    ...view.matches.map((match) => ({ kind: "match" as const, match })),
    ...data.cardResults.map((result) => ({ kind: "card" as const, result })),
  ].sort((x, y) => itemAt(y).localeCompare(itemAt(x)) || itemId(y).localeCompare(itemId(x)));

  const groups: { key: string; label: string; items: Item[] }[] = [];
  for (const item of items) {
    const session = itemSession(item);
    const key = session ?? `day-${itemAt(item).slice(0, 10)}`;
    let g = groups.find((x) => x.key === key);
    if (!g) {
      g = { key, label: `${shortDate(itemAt(item))}${session ? " session" : ""}`, items: [] };
      groups.push(g);
    }
    g.items.push(item);
  }

  return (
    <>
      <ToConfirm />
      <NeedsSettling />
      <AddCardResultButton />
      {admin && <p className="-mb-2 text-sm text-muted">Tap a result to fix or delete it. Ratings are worked out again.</p>}
      {groups.map((g) => (
        <section key={g.key} className="flex flex-col gap-2">
          <h3 className="label">{g.label}</h3>
          <ul className="grid gap-2 md:grid-cols-2">
            {g.items.map((item) =>
              item.kind === "match" ? (
                <li key={item.match.id}>
                  <MatchRow
                    match={item.match}
                    onEdit={admin ? () => setDraft({ sideA: item.match.sideA, sideB: item.match.sideB, size: item.match.sideA.length === 2 ? 2 : 1, edit: item.match }) : undefined}
                  />
                </li>
              ) : (
                <li key={item.result.id}>
                  <CardResultRow result={item.result} onEdit={admin ? () => setCardDraft({ gameId: item.result.gameId, edit: item.result }) : undefined} />
                </li>
              ),
            )}
          </ul>
        </section>
      ))}
      <MatchSheet draft={draft} onClose={() => setDraft(null)} />
      <CardResultSheet draft={cardDraft} onClose={() => setCardDraft(null)} />
    </>
  );
}

function MatchRow({ match: m, onEdit }: { match: MatchView; onEdit?: () => void }) {
  const { view, name, data, profiles, userId } = useGroupContext();
  const global = globalHint(m, data, profiles, userId, new Date().toISOString());
  const side = (ids: string[]) => ids.map(name).join(" & ");
  const change = Math.round(m.change);
  const changeB = Math.round(m.changeB);
  const body = (
    <>
      <div className="flex items-center gap-2">
        <span className={`flex-1 truncate font-semibold ${m.goalsA > m.goalsB ? "" : "text-muted"}`}>{side(m.sideA)}</span>
        <span className="text-xl num">
          {m.goalsA}-{m.goalsB}
        </span>
        <span className={`flex-1 truncate text-right font-semibold ${m.goalsB > m.goalsA ? "" : "text-muted"}`}>{side(m.sideB)}</span>
      </div>
      <div className="flex items-center gap-2 text-xs text-muted">
        <span className="flex-1 truncate">{m.clubA}</span>
        <span>
          {m.sideA.length === 2 ? "2v2" : "1v1"} · {m.halfLength} min
          {m.penaltyWinner &&
            ` · ${side(m.penaltyWinner === "a" ? m.sideA : m.sideB)} won on penalties${m.penaltiesA != null && m.penaltiesB != null ? ` ${m.penaltiesA}-${m.penaltiesB}` : ""}`}
        </span>
        <span className="flex-1 truncate text-right">{m.clubB}</span>
      </div>
    </>
  );
  return (
    <div className="card flex flex-col gap-1 p-3">
      {onEdit ? (
        <button className="flex w-full flex-col gap-1 text-left transition active:scale-[0.99]" onClick={onEdit} aria-label={`Edit ${side(m.sideA)} ${m.goalsA}-${m.goalsB} ${side(m.sideB)}`}>
          {body}
        </button>
      ) : (
        body
      )}
      <div className="flex items-center justify-between text-xs tabular-nums">
        <span className={change >= 0 ? "text-gain" : "text-danger"}>{signed(change)}</span>
        <span className="flex items-center gap-1">
          {onEdit && (
            <button type="button" className="btn-quiet min-h-9 gap-1 px-2 text-xs" onClick={onEdit} aria-label={`Edit or delete ${side(m.sideA)} ${m.goalsA}-${m.goalsB} ${side(m.sideB)}`}>
              <Icon name="edit" size={14} />
              Edit
            </button>
          )}
          <ShareCardButton
            title="Result card"
            label="Share"
            className="btn-quiet min-h-9 px-2 text-xs"
            iconSize={14}
            request={() => ({ kind: "result", groupId: view.id, ref: m.id })}
          />
        </span>
        <span className={changeB >= 0 ? "text-gain" : "text-danger"}>{signed(changeB)}</span>
      </div>
      <div className="flex items-center justify-between empty:hidden">
        <StatusTag match={m} />
        <DisputeButton match={m} />
      </div>
      {global && (
        <p className={`flex items-start gap-1.5 text-xs ${global.counts === "yes" ? "text-gain" : "text-muted"}`}>
          <Icon name="globe" size={14} className="mt-px shrink-0" />
          {global.text}
        </p>
      )}
    </div>
  );
}
