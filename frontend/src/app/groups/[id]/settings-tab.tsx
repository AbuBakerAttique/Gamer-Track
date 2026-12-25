"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Confirm, ErrorNote, Icon, Segmented, Sheet, useAction } from "@/components/ui";
import type { PlayerView } from "@/lib/game/types";
import { db } from "@/lib/supabase";
import { useGroupContext } from "./context";
import { GamesSettings } from "./card-games";
import { PublicPageSettings } from "./public-page";

/** Admins only: the group, its players, the invite link and join requests. */
export function SettingsTab() {
  return (
    <>
      <GroupSettings />
      <GamesSettings />
      <JoinRequests />
      <PublicPageSettings />
      <ManagePlayers />
      <DangerZone />
    </>
  );
}

function Toggle({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex min-h-11 items-center gap-3">
      <span className="flex flex-1 flex-col">
        <span className="font-semibold">{label}</span>
        {hint && <span className="text-xs text-muted">{hint}</span>}
      </span>
      <input type="checkbox" role="switch" className="size-5 accent-accent" checked={checked} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}

function GroupSettings() {
  const { view, data, reload } = useGroupContext();
  const [name, setName] = useState(view.name);
  const [half, setHalf] = useState(view.defaultHalfLength);
  const [winLimit, setWinLimit] = useState(view.winLimit);
  const [approval, setApproval] = useState(view.joinApproval);
  const [banter, setBanter] = useState(view.banterBadges);
  const [chainFive, setChainFive] = useState(view.chainFive);
  const { busy, error, run } = useAction();
  const [saved, setSaved] = useState(false);
  const changed =
    name !== view.name || half !== view.defaultHalfLength || winLimit !== view.winLimit || approval !== view.joinApproval || banter !== view.banterBadges || chainFive !== view.chainFive;

  return (
    <form
      className="card flex flex-col gap-4 p-5"
      onSubmit={(e) => {
        e.preventDefault();
        run(async () => {
          await db().updateGroup({ ...data.group, name, defaultHalfLength: half, winLimit, joinApproval: approval, banterBadges: banter });
          if (chainFive !== view.chainFive) await db().setChainFive(view.id, chainFive);
          await reload();
          setSaved(true);
        });
      }}
      onChange={() => setSaved(false)}
    >
      <h2 className="text-lg font-bold">Group</h2>
      <label className="flex flex-col gap-2">
        <span className="label">Name</span>
        <input className="field" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} required />
      </label>
      <div className="flex flex-col gap-2">
        <span className="label">Half length (minutes)</span>
        <Segmented label="Default half length" value={half} onChange={(v) => (setHalf(v), setSaved(false))} options={[3, 4, 5, 6].map((n) => ({ value: n, label: n }))} />
      </div>
      <div className="flex items-center justify-between gap-3">
        <span className="flex flex-col">
          <span className="font-semibold">Win limit</span>
          <span className="text-xs text-muted">In winner stays on, a winner sits out after this many wins in a row</span>
        </span>
        <div className="flex items-center gap-1">
          <button type="button" className="btn size-11 p-0" onClick={() => (setWinLimit(Math.max(1, winLimit - 1)), setSaved(false))} aria-label="Lower win limit">
            −
          </button>
          <span className="w-8 text-center text-xl num">{winLimit}</span>
          <button type="button" className="btn size-11 p-0" onClick={() => (setWinLimit(Math.min(20, winLimit + 1)), setSaved(false))} aria-label="Raise win limit">
            +
          </button>
        </div>
      </div>
      <Toggle label="Approve each join myself" checked={approval} onChange={setApproval} />
      <Toggle label="Banter badges" hint="Adds the Wooden Spoon for the bottom of the table" checked={banter} onChange={setBanter} />
      <Toggle label="Chain Five" hint="Shows the Chain Five card game tab. Leave it off for a FIFA-only group" checked={chainFive} onChange={setChainFive} />
      {error && <ErrorNote message={error} />}
      <button className="btn" disabled={busy || !changed}>
        {saved && !changed ? "Saved" : "Save"}
      </button>
      <Link href={`/groups/${view.id}/invite`} className="btn">
        <Icon name="qr" size={18} />
        Invite link and QR code
      </Link>
    </form>
  );
}

function JoinRequests() {
  const { view } = useGroupContext();
  const { busy, error, run } = useAction();
  if (!view.joinRequests.length) return null;
  return (
    <section className="card flex flex-col gap-3 p-5">
      <h2 className="text-lg font-bold">Waiting to join</h2>
      {view.joinRequests.map((r) => (
        <div key={r.id} className="flex flex-wrap items-center gap-2">
          <span className="min-w-0 flex-1 basis-40">
            <span className="font-semibold">@{r.username}</span>
            {r.claimName && <span className="text-sm text-muted"> as {r.claimName}</span>}
          </span>
          <button className="btn px-4" disabled={busy} onClick={() => run(() => db().reject(r.id))}>
            No
          </button>
          <button className="btn px-4 border-accent text-accent" disabled={busy} onClick={() => run(() => db().approve(r.id))}>
            Let in
          </button>
        </div>
      ))}
      {error && <ErrorNote message={error} />}
    </section>
  );
}

function ManagePlayers() {
  const { view } = useGroupContext();
  const [editing, setEditing] = useState<PlayerView | null>(null);
  return (
    <section className="card flex flex-col gap-2 p-5">
      <h2 className="text-lg font-bold">Players</h2>
      <p className="text-sm text-muted">Rename, make admin, remove, or undo a claim.</p>
      {view.players.map((p) => (
        <button key={p.id} className="flex min-h-11 items-center gap-2 rounded-2xl bg-raised px-4 text-left" onClick={() => setEditing(p)}>
          <span className="flex-1 font-semibold">{p.name}</span>
          <span className="text-xs text-muted">{p.role === "admin" ? "admin" : p.guest ? "guest" : `@${p.username}`}</span>
          <Icon name="edit" size={16} className="text-muted" />
        </button>
      ))}
      {view.removedPlayers.length > 0 && (
        <>
          <h3 className="label mt-3">Removed</h3>
          {view.removedPlayers.map((p) => (
            <RemovedPlayer key={p.id} player={p} />
          ))}
        </>
      )}
      <Sheet open={!!editing} onClose={() => setEditing(null)} title={editing?.name ?? ""}>
        {editing && <PlayerActions player={editing} onDone={() => setEditing(null)} />}
      </Sheet>
    </section>
  );
}

function RemovedPlayer({ player }: { player: PlayerView }) {
  const { busy, error, run } = useAction();
  return (
    <div className="flex flex-col gap-1">
      <div className="flex min-h-11 items-center gap-2 rounded-2xl bg-raised px-4">
        <span className="flex-1 text-muted line-through">{player.name}</span>
        <button className="btn min-h-9 px-3 text-sm" disabled={busy} onClick={() => run(() => db().restorePlayer(player.id))}>
          Add back
        </button>
      </div>
      {error && <ErrorNote message={error} />}
    </div>
  );
}

function PlayerActions({ player, onDone }: { player: PlayerView; onDone: () => void }) {
  const { view, reload } = useGroupContext();
  const [name, setName] = useState(player.name);
  const [confirm, setConfirm] = useState<"remove" | "unlink" | null>(null);
  const { busy, error, run } = useAction();
  const me = player.id === view.me;
  const done = async () => {
    await reload();
    onDone();
  };

  return (
    <div className="flex flex-col gap-3">
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          run(async () => {
            await db().renamePlayer(player.id, name);
            await done();
          });
        }}
      >
        <input className="field" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} aria-label="Name" />
        <button className="btn shrink-0" disabled={busy || name.trim() === player.name}>
          Rename
        </button>
      </form>
      {!player.guest && player.role !== "admin" && (
        <button className="btn" disabled={busy} onClick={() => run(async () => (await db().makeAdmin(player.id), await done()))}>
          Make admin
        </button>
      )}
      {player.guest && <p className="text-sm text-muted">A guest has no account, so cannot be an admin. They can claim this name with the invite link.</p>}
      {player.guest && <MergeGuest player={player} onDone={done} />}
      {!player.guest && !me && (
        <button className="btn" onClick={() => setConfirm("unlink")}>
          Undo claim (make a guest again)
        </button>
      )}
      {!me && (
        <button className="btn-danger" onClick={() => setConfirm("remove")}>
          Remove from group
        </button>
      )}
      {error && <ErrorNote message={error} />}
      <Confirm
        open={confirm === "remove"}
        title={`Remove ${player.name}?`}
        body="Their matches stay in the history and tables, but they are hidden from lists and cannot be picked. With an account, they cannot rejoin by link until you add them back."
        action="Remove"
        onClose={() => setConfirm(null)}
        onConfirm={async () => {
          await db().removePlayer(player.id);
          await done();
        }}
      />
      <Confirm
        open={confirm === "unlink"}
        title={`Undo ${player.name}'s claim?`}
        body={`@${player.username} is taken out of the group, and ${player.name} becomes a guest again, with all their matches.`}
        action="Undo claim"
        onClose={() => setConfirm(null)}
        onConfirm={async () => {
          await db().unlinkPlayer(player.id);
          await done();
        }}
      />
    </div>
  );
}

/** Merges a guest into another player, for example a name typed twice (PLAN.md: admins merge players). */
function MergeGuest({ player, onDone }: { player: PlayerView; onDone: () => Promise<void> }) {
  const { view } = useGroupContext();
  const [into, setInto] = useState("");
  const [confirm, setConfirm] = useState(false);
  const target = view.players.find((p) => p.id === into);
  return (
    <div className="flex flex-col gap-2 rounded-[20px] bg-raised p-3">
      <span className="label">Merge {player.name} into</span>
      <select className="field" value={into} onChange={(e) => setInto(e.target.value)} aria-label={`Merge ${player.name} into`}>
        <option value="">Pick a player</option>
        {view.players
          .filter((p) => p.id !== player.id)
          .map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
              {p.guest ? "" : ` (@${p.username})`}
            </option>
          ))}
      </select>
      <button className="btn" disabled={!target} onClick={() => setConfirm(true)}>
        Merge
      </button>
      <Confirm
        open={confirm && !!target}
        title={`Merge ${player.name} into ${target?.name ?? ""}?`}
        body={`${player.name}'s ${player.matches === 1 ? "match moves" : `${player.matches} matches move`} to ${target?.name ?? ""}, and ${player.name} is removed. Ratings are worked out again. This cannot be undone.`}
        action="Merge"
        onClose={() => setConfirm(false)}
        onConfirm={async () => {
          await db().mergePlayers(player.id, into);
          await onDone();
        }}
      />
    </div>
  );
}

function DangerZone() {
  const { view } = useGroupContext();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="btn-danger" onClick={() => setOpen(true)}>
        <Icon name="trash" size={18} />
        Delete group
      </button>
      <Confirm
        open={open}
        title={`Delete ${view.name}?`}
        body="Every player, match and session in it is deleted for everyone. This cannot be undone."
        action="Delete group"
        onClose={() => setOpen(false)}
        onConfirm={async () => {
          await db().deleteGroup(view.id);
          router.replace("/?all=1");
        }}
      />
    </>
  );
}
