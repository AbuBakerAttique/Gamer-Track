"use client";

import { useState } from "react";
import { ShareCardButton } from "@/components/share-card";
import { Empty, Icon, signed } from "@/components/ui";
import { resultCard } from "@/lib/game/cards";
import { shortDate } from "@/lib/format";
import type { MatchView } from "@/lib/game/types";
import { DisputeButton, NeedsSettling, StatusTag, ToConfirm } from "./confirm-panel";
import { useGroupContext } from "./context";
import { MatchSheet, type MatchDraft } from "./match-form";

/** Full history, newest first, grouped by night. Admins tap a match to edit or delete it. */
export function MatchesTab() {
  const { view, admin } = useGroupContext();
  const [draft, setDraft] = useState<MatchDraft | null>(null);

  if (!view.matches.length) return <Empty title="No matches yet">Enter a result from the Tonight tab.</Empty>;

  const groups: { key: string; label: string; matches: MatchView[] }[] = [];
  for (const m of view.matches) {
    const key = m.sessionId ?? `day-${m.playedAt.slice(0, 10)}`;
    let g = groups.find((x) => x.key === key);
    if (!g) {
      g = { key, label: `${shortDate(m.playedAt)}${m.sessionId ? " session" : ""}`, matches: [] };
      groups.push(g);
    }
    g.matches.push(m);
  }

  return (
    <>
      <ToConfirm />
      <NeedsSettling />
      {admin && <p className="-mb-2 text-sm text-muted">Tap a match to fix or delete it. Ratings are worked out again.</p>}
      {groups.map((g) => (
        <section key={g.key} className="flex flex-col gap-2">
          <h3 className="label">{g.label}</h3>
          <ul className="grid gap-2 md:grid-cols-2">
            {g.matches.map((m) => (
              <li key={m.id}>
                <MatchRow match={m} onEdit={admin ? () => setDraft({ sideA: m.sideA, sideB: m.sideB, size: m.sideA.length === 2 ? 2 : 1, edit: m }) : undefined} />
              </li>
            ))}
          </ul>
        </section>
      ))}
      <MatchSheet draft={draft} onClose={() => setDraft(null)} />
    </>
  );
}

function MatchRow({ match: m, onEdit }: { match: MatchView; onEdit?: () => void }) {
  const { view, data, name } = useGroupContext();
  const side = (ids: string[]) => ids.map(name).join(" & ");
  const change = Math.round(m.change);
  const body = (
    <>
      <div className="flex items-center gap-2">
        <span className={`flex-1 truncate font-semibold ${m.goalsA > m.goalsB ? "" : "text-muted"}`}>{side(m.sideA)}</span>
        <span className="text-xl font-black tabular-nums">
          {m.goalsA}-{m.goalsB}
        </span>
        <span className={`flex-1 truncate text-right font-semibold ${m.goalsB > m.goalsA ? "" : "text-muted"}`}>{side(m.sideB)}</span>
      </div>
      <div className="flex items-center gap-2 text-xs text-muted">
        <span className="flex-1 truncate">{m.clubA}</span>
        <span>
          {m.sideA.length === 2 ? "2v2" : "1v1"} · {m.halfLength} min
          {m.penaltyWinner && ` · ${side(m.penaltyWinner === "a" ? m.sideA : m.sideB)} won on penalties`}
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
          {onEdit && <Icon name="edit" size={14} className="text-muted" />}
          <ShareCardButton
            groupId={view.id}
            title="Result card"
            label="Share"
            className="btn-quiet min-h-9 px-2 text-xs"
            iconSize={14}
            make={() => {
              const card = resultCard(data, m.id);
              return card && { kind: "result", ref: m.id, card };
            }}
          />
        </span>
        <span className={-change >= 0 ? "text-gain" : "text-danger"}>{signed(-change)}</span>
      </div>
      <div className="flex items-center justify-between empty:hidden">
        <StatusTag match={m} />
        <DisputeButton match={m} />
      </div>
    </div>
  );
}
