"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { SignedIn } from "@/components/signed-in";
import { ErrorNote, Icon, Screen, Sheet, TopBar, useAction } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { tidyFirstName, validFirstName } from "@/lib/first-name";
import { db } from "@/lib/supabase";
import { THEMES, THEME_CHANGED, currentTheme, setTheme, type ThemeId } from "@/lib/theme";

export default function Account() {
  return <SignedIn>{() => <AccountScreen />}</SignedIn>;
}

/**
 * Your account: the look of the app, your first name and username, your global profile, sign out,
 * or delete the account. Computers: the profile on top, then two columns, so it fits on one screen.
 */
function AccountScreen() {
  const { profile, session, signOut } = useAuth();
  const router = useRouter();
  if (!profile) return null;
  return (
    <Screen wide>
      <TopBar back="/?all=1" title="Account" />

      {/* Who you are, with Sign out beside it. */}
      <section className="card flex flex-wrap items-center gap-4 p-5">
        <span className="grid size-16 shrink-0 place-items-center rounded-full bg-accent text-2xl font-black text-on-accent uppercase" aria-hidden>
          {profile.displayName?.[0] ?? profile.username[0]}
        </span>
        <div className="flex min-w-0 flex-1 flex-col">
          <h1 className="display truncate text-2xl sm:text-3xl">{profile.displayName || `@${profile.username}`}</h1>
          <span className="truncate text-sm text-muted">
            @{profile.username}
            {session?.user.email && ` · ${session.user.email}`}
          </span>
          <span className="hidden text-xs text-muted sm:block">Only you see your email.</span>
        </div>
        <button className="btn w-full sm:w-auto sm:shrink-0" onClick={() => signOut().then(() => router.replace("/"))}>
          <Icon name="signout" size={18} />
          Sign out
        </button>
      </section>

      <div className="grid gap-5 lg:grid-cols-2 lg:items-start">
        <div className="flex flex-col gap-5">
          <Appearance />
          <Link href="/global" className="card flex min-h-11 items-center gap-3 transition active:scale-[0.99]">
            <Icon name="globe" size={20} className="text-accent" />
            <span className="flex flex-1 flex-col">
              <span className="font-bold">Global profile and ranking</span>
              <span className="text-sm text-muted">Country, PSN ID and your place on the Global table</span>
            </span>
            <Icon name="arrow" className="text-muted" />
          </Link>
          <ProblemsLink />
        </div>

        <div className="flex flex-col gap-5">
          <section className="card flex flex-col gap-5">
            <h2 className="label">Profile</h2>
            <ChangeFirstName current={profile.displayName} />
            <div className="border-t border-white/10" />
            <ChangeUsername current={profile.username} />
          </section>
          <DeleteAccount username={profile.username} />
        </div>
      </div>
    </Screen>
  );
}

/** App admins only: a way to the error reports. Nothing for everyone else. */
function ProblemsLink() {
  const [admin, setAdmin] = useState(false);
  useEffect(() => {
    let live = true;
    db()
      .isAppAdmin()
      .then((yes) => live && setAdmin(yes), () => {});
    return () => {
      live = false;
    };
  }, []);
  if (!admin) return null;
  return (
    <Link href="/admin/errors" className="card flex min-h-11 items-center gap-3 transition active:scale-[0.99]">
      <Icon name="list" size={20} className="text-accent" />
      <span className="flex flex-1 flex-col">
        <span className="font-bold">Problems</span>
        <span className="text-sm text-muted">Errors anyone hit in the app lately</span>
      </span>
      <Icon name="arrow" className="text-muted" />
    </Link>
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
      <div className="grid grid-cols-3 gap-2">
        {THEMES.map((t) => {
          const on = theme === t.id;
          return (
            <label
              key={t.id}
              title={t.hint}
              className={`relative flex cursor-pointer flex-col gap-2 rounded-2xl bg-raised p-2 ring-2 transition hover:bg-white/16 ${on ? "ring-accent" : "ring-transparent"}`}
            >
              <input type="radio" name="theme" className="sr-only" checked={on} onChange={() => setTheme(t.id)} />
              {/* A tiny preview: the page, a panel on it, a button and the highlight colour. */}
              <span aria-hidden className="relative block h-16 w-full overflow-hidden rounded-xl border border-white/15" style={{ background: t.swatch[0] }}>
                <span className="absolute inset-x-2.5 top-2.5 h-6 rounded-md" style={{ background: t.swatch[1] }} />
                <span className="absolute bottom-2.5 left-2.5 h-2.5 w-1/2 rounded-full" style={{ background: t.swatch[2] }} />
                <span className="absolute right-2.5 bottom-2.5 size-2.5 rounded-full" style={{ background: t.swatch[3] }} />
              </span>
              <span className="flex items-center justify-between gap-1 px-1 pb-0.5">
                <span className="text-sm leading-tight font-semibold">{t.name}</span>
                {on && <Icon name="check" size={16} className="shrink-0 text-accent" />}
              </span>
            </label>
          );
        })}
      </div>
      <p className="text-xs text-muted">{THEMES.find((t) => t.id === theme)?.hint ?? "How the app looks"}. Only on this device.</p>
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
      className="flex flex-col gap-2"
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
      <div className="flex flex-col gap-2">
        <label htmlFor="first-name" className="text-sm font-semibold">
          First name
        </label>
        <span className="flex gap-2">
          <input
            id="first-name"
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
          <button className="btn shrink-0" disabled={busy || !changed || !validFirstName(firstName)}>
            {busy ? "Saving…" : "Save"}
          </button>
        </span>
        <span className="text-xs text-muted">What friends see in group tables</span>
      </div>
      {error && <ErrorNote message={error} />}
      {saved && !changed && (
        <p role="status" className="text-sm font-semibold text-gain">
          Saved.
        </p>
      )}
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
      className="flex flex-col gap-2"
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
      <div className="flex flex-col gap-2">
        <label htmlFor="username-field" className="text-sm font-semibold">
          Username
        </label>
        <span className="flex gap-2">
          <input
            id="username-field"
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
          <button className="btn shrink-0" disabled={busy || !changed || username.length < 3} aria-label="Save username">
            {busy ? "Saving…" : "Save"}
          </button>
        </span>
        <span className="text-xs text-muted">3 to 20 characters: a to z, 0 to 9 and _</span>
      </div>
      {/* Only while a new username is typed: what changing it means. */}
      {changed && (
        <p className="text-xs text-muted">
          Your friends and results stay, and your name inside each group doesn&apos;t change. Old links to your profile and your add-friend QR code stop working.
        </p>
      )}
      {error && <ErrorNote message={error} />}
      {saved && !changed && (
        <p role="status" className="text-sm font-semibold text-gain">
          Saved. You are now @{current}.
        </p>
      )}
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
    <section className="flex flex-wrap items-center gap-3 rounded-3xl border border-danger/30 p-4">
      <div className="flex min-w-0 flex-1 flex-col">
        <h2 className="font-semibold">Delete account</h2>
        <p className="text-sm text-muted">Deletes your account and username. This can&apos;t be undone.</p>
      </div>
      <button className="btn-danger shrink-0" onClick={() => setOpen(true)}>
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
