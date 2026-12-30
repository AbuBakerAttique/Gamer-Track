"use client";

import type { Outgoing } from "@/lib/outbox";

/** Results entered with no connection: waiting to send, or refused by the server with the reason. */
export function OutboxCard({ items, onDismiss }: { items: Outgoing[]; onDismiss: (id: string) => void }) {
  if (!items.length) return null;
  const waiting = items.filter((i) => !i.refused).length;
  return (
    <section className="card flex flex-col gap-2" aria-label="Results on this phone">
      <h2 className="label">{waiting ? `Waiting to send · ${waiting}` : "Not saved"}</h2>
      {waiting > 0 && <p className="text-sm text-muted">Saved on this phone. They&apos;re sent by themselves once you&apos;re back online, and then count.</p>}
      <ul className="flex flex-col gap-1">
        {items.map((i) => (
          <li key={i.id} className="flex min-h-11 items-center gap-3 rounded-2xl bg-foreground/[0.04] px-3 py-2 text-sm">
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate font-semibold">{i.label}</span>
              <span className={i.refused ? "text-danger" : "text-muted"}>{i.refused ? `Not saved: ${i.refused}` : "Waiting to send"}</span>
            </span>
            {i.refused && (
              <button className="btn-quiet min-h-9 px-2 text-xs" onClick={() => onDismiss(i.id)}>
                Dismiss
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
