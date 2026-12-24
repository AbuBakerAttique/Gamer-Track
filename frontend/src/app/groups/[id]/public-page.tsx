"use client";

import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import { ErrorNote, Icon, useAction } from "@/components/ui";
import { db } from "@/lib/supabase";
import { useGroupContext } from "./context";

const DISMISSED = "gamenight-public-ask";
const PRIVACY = "Visitors see usernames and results only. Guests are shown as Guest 1, Guest 2 and never named.";

/** Status line shared by the admin switch and the member card. */
function Status() {
  const { view } = useGroupContext();
  const p = view.publicPage;
  if (!p.requested) return <p className="text-sm text-muted">The group is private. Only members see it.</p>;
  if (p.live)
    return (
      <p className="text-sm">
        <span className="tag tag-live tag-plain mr-2">Public</span>
        Everyone with an account agreed.{" "}
        <Link href={`/p/${view.id}`} className="font-semibold underline">
          Open the public page
        </Link>
      </p>
    );
  return (
    <p className="text-sm">
      <span className="tag mr-2">Waiting</span>
      Hidden until everyone with an account agrees. Still to agree:{" "}
      {p.waiting.map((w) => (w.username ? `@${w.username}` : w.name)).join(", ")}.
    </p>
  );
}

/** Admins: ask for the public page or switch it off (Settings tab). */
export function PublicPageSettings() {
  const { view } = useGroupContext();
  const { busy, error, run } = useAction();
  const p = view.publicPage;
  return (
    <section className="card flex flex-col gap-3 p-5">
      <h2 className="text-lg font-bold">Public page</h2>
      <p className="text-sm text-muted">
        Shows the group and its table on the home page. {PRIVACY} Every member with an account must agree first, and anyone can withdraw, which hides it again.
      </p>
      <Status />
      {error && <ErrorNote message={error} />}
      <button className={p.requested ? "btn" : "btn-primary"} disabled={busy} onClick={() => run(() => db().setPublicPage(view.id, !p.requested))}>
        {p.requested ? "Switch the public page off" : "Ask members to go public"}
      </button>
      {p.requested && <p className="text-xs text-muted">Switching it off clears every agreement; asking again needs everyone to agree again.</p>}
    </section>
  );
}

/** Every member: agree or withdraw (Table tab). Admins asked, so they have agreed already. */
export function PublicPageCard() {
  const { view } = useGroupContext();
  const { busy, error, run } = useAction();
  const p = view.publicPage;
  if (!p.requested) return null;
  return (
    <section className="card flex flex-col gap-3 p-5">
      <h2 className="text-lg font-bold">Public page</h2>
      <Status />
      {error && <ErrorNote message={error} />}
      <button
        className={p.agreed ? "btn" : "btn-primary"}
        disabled={busy}
        onClick={() =>
          run(async () => {
            // Someone who just withdrew is not asked again at the top during this visit.
            if (p.agreed) sessionStorage.setItem(`${DISMISSED}:${view.id}`, "1");
            await db().agreePublicPage(view.id, !p.agreed);
          })
        }
      >
        {p.agreed ? "Withdraw my agreement" : "I agree"}
      </button>
      <p className="text-xs text-muted">{PRIVACY}</p>
    </section>
  );
}

const subscribe = () => () => {};

/** Asks a member who has not agreed yet, at the top of the group, once per visit. */
export function PublicPageAsk() {
  const { view } = useGroupContext();
  const { busy, error, run } = useAction();
  const key = `${DISMISSED}:${view.id}`;
  const dismissedBefore = useSyncExternalStore(subscribe, () => sessionStorage.getItem(key) === "1", () => false);
  const [dismissed, setDismissed] = useState(false);
  const p = view.publicPage;
  if (!p.requested || p.agreed || dismissed || dismissedBefore) return null;
  return (
    <section className="card flex flex-col gap-3 border border-accent/40 p-5" aria-live="polite">
      <h2 className="text-lg font-bold">Make {view.name} public?</h2>
      <p className="text-sm text-muted">
        An admin wants the group and its table on the home page. {PRIVACY} It stays hidden until every member with an account agrees.
      </p>
      {error && <ErrorNote message={error} />}
      <div className="flex gap-3">
        <button
          className="btn flex-1"
          onClick={() => {
            sessionStorage.setItem(key, "1");
            setDismissed(true);
          }}
        >
          Not now
        </button>
        <button className="btn-primary flex-1" disabled={busy} onClick={() => run(() => db().agreePublicPage(view.id, true))}>
          <Icon name="check" size={18} />I agree
        </button>
      </div>
    </section>
  );
}
