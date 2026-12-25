"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore } from "react";
import { SignedIn } from "@/components/signed-in";
import { ErrorNote, Icon, Screen, Sheet, TopBar, useAction } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { tidyFirstName, validFirstName } from "@/lib/first-name";
import { db } from "@/lib/supabase";
import { THEMES, THEME_CHANGED, currentTheme, setTheme, type ThemeId } from "@/lib/theme";

export default function Account() {
  return <SignedIn>{() => <AccountScreen />}</SignedIn>;
}

/** Your account: the look of the app, your first name or username, sign out, or delete the account. */
function AccountScreen() {
  const { profile, session, signOut } = useAuth();
  const router = useRouter();
  if (!profile) return null;
  return (
    <Screen>
      <TopBar back="/?all=1" title="Account" />
      <h1 className="display text-4xl">Account</h1>
      <p className="text-sm text-muted">
        Signed in as <b className="text-foreground">{session?.user.email ?? `@${profile.username}`}</b>. Only you see your email.
      </p>

      <Appearance />
      <ChangeFirstName current={profile.displayName} />
      <ChangeUsername current={profile.username} />

      <Link href="/global" className="card flex min-h-11 items-center gap-3 transition active:scale-[0.99]">
        <Icon name="globe" size={20} className="text-accent" />
        <span className="flex flex-1 flex-col">
          <span className="font-bold">Global profile and ranking</span>
          <span className="text-sm text-muted">Country, PSN ID and your place on the Global table</span>
        </span>
        <Icon name="arrow" className="text-muted" />
      </Link>

      <button className="btn" onClick={() => signOut().then(() => router.replace("/"))}>
        <Icon name="signout" size={18} />
        Sign out
      </button>

      <DeleteAccount username={profile.username} />
    </Screen>
  );
}

/** Pick a theme. It applies at once and is kept on this device (no account setting, no save button). */
function Appearance() {
  const theme = useSyncExternalStore<ThemeId | null>(
    (changed) => {
      window.addEventListener(THEME_CHANGED, changed);
      return () => window.removeEventListener(THEME_CHANGED, changed);
    },
    currentTheme,
    () => null,
  );

  return (
    <fieldset className="card flex flex-col gap-3">
      <legend className="sr-only">Appearance</legend>
      <span className="label" aria-hidden>
        Appearance
      </span>
      <div className="grid gap-2 sm:grid-cols-2">
        {THEMES.map((t) => {
          const on = theme === t.id;
          return (
            <label
              key={t.id}
              className={`flex min-h-11 cursor-pointer items-center gap-3 rounded-2xl bg-raised p-3 ring-1 transition hover:bg-white/16 ${on ? "ring-accent" : "ring-transparent"}`}
            >
              <input type="radio" name="theme" className="sr-only" checked={on} onChange={() => setTheme(t.id)} />
              {/* A tiny preview: the page, a panel on it, a button and the highlight colour. */}
              <span aria-hidden className="relative h-12 w-16 shrink-0 overflow-hidden rounded-xl border border-white/15" style={{ background: t.swatch[0] }}>
                <span className="absolute inset-x-2 top-2 h-5 rounded-md" style={{ background: t.swatch[1] }} />
                <span className="absolute bottom-2 left-2 h-2 w-7 rounded-full" style={{ background: t.swatch[2] }} />
                <span className="absolute right-2 bottom-2 size-2 rounded-full" style={{ background: t.swatch[3] }} />
              </span>
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="font-semibold leading-tight">{t.name}</span>
                <span className="text-xs text-muted">{t.hint}</span>
              </span>
              {on && <Icon name="check" size={18} className="shrink-0 text-accent" />}
            </label>
          );
        })}
      </div>
      <p className="text-xs text-muted">Only changes how the app looks on this device. Shared cards look the same for everyone.</p>
    </fieldset>
  );
}

function ChangeFirstName({ current }: { current: string }) {
  const { refreshProfile } = useAuth();
  const [firstName, setFirstName] = useState(current);
  const [saved, setSaved] = useState(false);
  const { busy, error, run } = useAction();
  const changed = firstName.trim() !== current;

  return (
    <form
      className="card flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (busy || !changed) return;
        run(async () => {
          await db().setFirstName(firstName.trim());
          await refreshProfile();
          setSaved(true);
        });
      }}
    >
      <label className="flex flex-col gap-2">
        <span className="label">First name</span>
        <input
          className="field"
          value={firstName}
          onChange={(e) => {
            setFirstName(tidyFirstName(e.target.value));
            setSaved(false);
          }}
          placeholder="Ali"
          maxLength={30}
          required
          autoCapitalize="words"
          autoComplete="given-name"
          name="given-name"
        />
        <span className="text-xs text-muted">What friends see in group tables</span>
      </label>
      {error && <ErrorNote message={error} />}
      {saved && !changed && (
        <p role="status" className="text-sm font-semibold text-gain">
          Saved.
        </p>
      )}
      <button className="btn-primary" disabled={busy || !changed || !validFirstName(firstName)}>
        {busy ? "Saving…" : "Save first name"}
      </button>
    </form>
  );
}

const cleanUsername = (value: string) => value.toLowerCase().replace(/[^a-z0-9_]/g, "");

function ChangeUsername({ current }: { current: string }) {
  const { refreshProfile } = useAuth();
  const [username, setUsername] = useState(current);
  const [saved, setSaved] = useState(false);
  const { busy, error, run } = useAction();
  const changed = username !== current;

  return (
    <form
      className="card flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (busy || !changed) return;
        run(async () => {
          await db().setUsername(username);
          await refreshProfile();
          setSaved(true);
        });
      }}
    >
      <label className="flex flex-col gap-2">
        <span className="label">Username</span>
        <input
          className="field"
          value={username}
          onChange={(e) => {
            setUsername(cleanUsername(e.target.value));
            setSaved(false);
          }}
          minLength={3}
          maxLength={20}
          required
          autoCapitalize="none"
          // Not "username": that makes browsers offer the saved email and password here.
          autoComplete="off"
          name="gamenight-name"
          spellCheck={false}
        />
        <span className="text-xs text-muted">3 to 20 characters: a to z, 0 to 9 and _</span>
      </label>
      <p className="text-sm text-muted">
        Your friends and results stay. Your name inside each group doesn&apos;t change (a group admin can rename you in Settings), and old links to
        your profile or your add-friend QR code stop working.
      </p>
      {error && <ErrorNote message={error} />}
      {saved && !changed && (
        <p role="status" className="text-sm font-semibold text-gain">
          Saved. You are now @{current}.
        </p>
      )}
      <button className="btn-primary" disabled={busy || !changed || username.length < 3}>
        {busy ? "Saving…" : "Save username"}
      </button>
    </form>
  );
}

function DeleteAccount({ username }: { username: string }) {
  const { signOut } = useAuth();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const { busy, error, run } = useAction();
  const matches = typed.trim().toLowerCase().replace(/^@/, "") === username;

  return (
    <section className="flex flex-col gap-2 border-t border-foreground/10 pt-5">
      <h2 className="label">Delete account</h2>
      <p className="text-sm text-muted">Deletes your account and username. This can&apos;t be undone.</p>
      <button className="btn-danger self-start" onClick={() => setOpen(true)}>
        Delete my account
      </button>
      <Sheet
        open={open}
        onClose={() => {
          setOpen(false);
          setTyped("");
        }}
        title="Delete your account?"
      >
        <ul className="flex list-disc flex-col gap-1 pl-5 text-sm text-muted">
          <li>Your username, friends, global profile and challenges are deleted.</li>
          <li>In each group you stay as a guest player with your results, so the tables don&apos;t change.</li>
          <li>Where you are the only admin, the longest-standing member with an account becomes admin.</li>
        </ul>
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (busy || !matches) return;
            run(async () => {
              await db().deleteAccount();
              // The account is gone, so signing out may fail on the server; the session is cleared here either way.
              await signOut().catch(() => {});
              router.replace("/");
            });
          }}
        >
          <label className="flex flex-col gap-2">
            <span className="text-sm">
              Type <b>{username}</b> to confirm
            </span>
            <input
              className="field"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              autoCapitalize="none"
              autoComplete="off"
              spellCheck={false}
              aria-label={`Type ${username} to confirm`}
            />
          </label>
          {error && <ErrorNote message={error} />}
          <button className="btn-danger" disabled={busy || !matches}>
            {busy ? "Deleting…" : "Delete my account"}
          </button>
        </form>
      </Sheet>
    </section>
  );
}
