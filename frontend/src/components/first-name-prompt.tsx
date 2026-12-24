"use client";

import { usePathname } from "next/navigation";
import { useState, useSyncExternalStore } from "react";
import { useAuth } from "@/lib/auth";
import { tidyFirstName, validFirstName } from "@/lib/first-name";
import { db } from "@/lib/supabase";
import { ErrorNote, Sheet, useAction } from "./ui";

/** Sign-in steps and TV mode: not the moment to ask. */
const SKIP = /^\/(welcome|auth\/)|^\/groups\/[^/]+\/tv$/;
const LATER = "gamenight-first-name-later";

/**
 * Accounts made before first names existed: once signed in, a popup asks for one. "Later" hides it
 * until the app is next opened.
 */
export function FirstNamePrompt() {
  const { userId, profile, refreshProfile } = useAuth();
  const pathname = usePathname();
  const later = useSyncExternalStore(
    () => () => {},
    () => sessionStorage.getItem(LATER) === "1",
    () => true,
  );
  const [hidden, setHidden] = useState(false);
  const [firstName, setFirstName] = useState("");
  const { busy, error, run } = useAction();

  const open = !!userId && !!profile && !profile.displayName && !later && !hidden && !SKIP.test(pathname);
  const close = () => {
    sessionStorage.setItem(LATER, "1");
    setHidden(true);
  };

  return (
    <Sheet open={open} onClose={close} title="What's your first name?">
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          run(async () => {
            await db().setFirstName(firstName.trim());
            await refreshProfile();
            setHidden(true);
          });
        }}
      >
        <p className="text-sm text-muted">
          Friends will see it in group tables with your username next to it, like <b className="text-foreground">{firstName.trim() || "Ali"}</b>{" "}
          <span>(@{profile?.username})</span>.
        </p>
        <label className="flex flex-col gap-2">
          <span className="label">First name</span>
          <input
            className="field"
            value={firstName}
            onChange={(e) => setFirstName(tidyFirstName(e.target.value))}
            placeholder="Ali"
            maxLength={30}
            required
            autoCapitalize="words"
            autoComplete="given-name"
            name="given-name"
            autoFocus
          />
        </label>
        {error && <ErrorNote message={error} />}
        <button className="btn-primary" disabled={busy || !validFirstName(firstName)}>
          {busy ? "Saving…" : "Save"}
        </button>
        <button type="button" className="btn-quiet self-center text-sm" onClick={close}>
          Later
        </button>
      </form>
    </Sheet>
  );
}
