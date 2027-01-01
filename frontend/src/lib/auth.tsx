"use client";

import type { Session } from "@supabase/supabase-js";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { Profile } from "./game/types";
import { clearOffline, loadOffline, offline, saveOffline } from "./offline-store";
import { db, supabase, supabaseConfigured } from "./supabase";

/**
 * The profile, saved on this phone each time it loads. With no connection, the saved one stands
 * in, so the app opens on the last data instead of "could not be loaded".
 */
async function profileOrSaved(userId: string): Promise<Profile | null> {
  // Known to be offline: don't wait for Supabase's retries to fail first.
  const early = offline() ? loadOffline<Profile>(userId, "profile") : null;
  if (early) return early.value;
  try {
    const found = await db().myProfile(userId);
    if (found) saveOffline(userId, "profile", found);
    return found;
  } catch (e) {
    const saved = offline() ? loadOffline<Profile>(userId, "profile") : null;
    if (saved) return saved.value;
    throw e;
  }
}

type Auth = {
  /** false until the stored session has been read. */
  ready: boolean;
  session: Session | null;
  userId: string | null;
  /** null when signed in without a username yet. */
  profile: Profile | null;
  /** The profile could not be loaded (a network error), so it is not known whether there is a username. */
  profileError: boolean;
  refreshProfile: () => Promise<void>;
  signInWithGoogle: (next?: string) => Promise<void>;
  /** Resolves to false when the account was made but Supabase wants the email confirmed first. */
  signUpWithPassword: (email: string, password: string, next?: string) => Promise<boolean>;
  signInWithPassword: (email: string, password: string, next?: string) => Promise<void>;
  sendEmailCode: (email: string, next?: string) => Promise<void>;
  /** Emails a link to choose a new password. */
  sendPasswordReset: (email: string) => Promise<void>;
  /** Sets a new password for the signed-in user (after opening the reset link). */
  setNewPassword: (password: string) => Promise<void>;
  /** Sends the confirm-your-email message again. */
  resendConfirmation: (email: string) => Promise<void>;
  verifyEmailCode: (email: string, code: string) => Promise<void>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<Auth | null>(null);

const NEXT_KEY = "gamenight-next";

/** Remembers where to go after sign-in, so /join/<code> comes back to the same link. */
export function rememberNext(path: string) {
  localStorage.setItem(NEXT_KEY, path);
}
/** Supabase's email limits, in words a player understands. */
function emailError(message: string): string {
  // The whole site can only send a few emails an hour on the free email service.
  if (/email rate limit/i.test(message)) return "Too many emails were sent in the last hour. Try again in an hour.";
  // One address asking again too quickly.
  if (/seconds/i.test(message)) return "Wait a minute before asking for another email.";
  return message;
}

export function takeNext(): string {
  const next = localStorage.getItem(NEXT_KEY);
  localStorage.removeItem(NEXT_KEY);
  // Only paths inside the app.
  return next && next.startsWith("/") && !next.startsWith("//") ? next : "/";
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(!supabaseConfigured);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [profileError, setProfileError] = useState(false);
  /** Each load's number, so an older, slower load never overwrites a newer one. */
  const loads = useRef(0);

  /** The user whose profile is loaded, so a new sign-in waits for its own profile. */
  const loadedFor = useRef<string | null>(null);

  /** Loads the profile; false when a newer load started meanwhile (that one decides). */
  const loadProfile = useCallback(async (s: Session | null): Promise<boolean> => {
    const load = ++loads.current;
    let found: Profile | null = null;
    let failed = false;
    if (s) {
      // A failed request is not "no username": try again a few times before giving up, so a slow
      // or dropped connection never sends someone to pick a username they already have.
      for (let attempt = 0; ; attempt++) {
        try {
          found = await profileOrSaved(s.user.id);
          failed = false;
          break;
        } catch {
          failed = true;
          // Offline (a saved page opened with no connection): say so now instead of after the retries.
          if (attempt === 3 || !navigator.onLine) break;
          await new Promise((r) => setTimeout(r, 400 * 2 ** attempt));
        }
      }
    }
    if (load !== loads.current) return false;
    setProfile(found);
    setProfileError(failed);
    loadedFor.current = s?.user.id ?? null;
    return true;
  }, []);

  useEffect(() => {
    if (!supabaseConfigured) return;
    const auth = supabase().auth;
    auth.getSession().then(async ({ data }) => {
      setSession(data.session);
      // Ready only once the newest load is done: Supabase can announce the same sign-in while
      // this load is running, and an older load finishing first must not report "no username".
      if (await loadProfile(data.session)) setReady(true);
    });
    const { data } = auth.onAuthStateChange((event, s) => {
      setSession(s);
      if (event === "SIGNED_IN" || event === "SIGNED_OUT" || event === "USER_UPDATED") {
        // A different user signed in: not ready until their profile is loaded, otherwise
        // pages see "no username yet" for a moment and send them to pick one again.
        if ((s?.user.id ?? null) !== loadedFor.current) setReady(false);
        // Not awaited inside the callback, as Supabase advises.
        setTimeout(() => loadProfile(s).then((newest) => newest && setReady(true)), 0);
      }
    });
    return () => data.subscription.unsubscribe();
  }, [loadProfile]);

  const value = useMemo<Auth>(
    () => ({
      ready,
      session,
      userId: session?.user.id ?? null,
      profile,
      profileError,
      refreshProfile: async () => {
        await loadProfile(session);
      },
      async signInWithGoogle(next = "/") {
        rememberNext(next);
        const { error } = await supabase().auth.signInWithOAuth({
          provider: "google",
          options: { redirectTo: `${location.origin}/auth/callback` },
        });
        if (error) throw new Error(error.message);
      },
      async signUpWithPassword(email, password, next = "/") {
        rememberNext(next);
        // If Supabase asks for email confirmation, the link comes back to this site.
        const { data, error } = await supabase().auth.signUp({
          email,
          password,
          options: { emailRedirectTo: `${location.origin}/auth/callback` },
        });
        if (error) throw new Error(emailError(error.message));
        return data.session !== null;
      },
      async signInWithPassword(email, password, next = "/") {
        rememberNext(next);
        const { error } = await supabase().auth.signInWithPassword({ email, password });
        if (error) {
          if (error.message === "Invalid login credentials") throw new Error("Wrong email or password.");
          if (/not confirmed/i.test(error.message)) throw new Error("Confirm your email first: open the link we emailed you.");
          throw new Error(error.message);
        }
      },
      async sendEmailCode(email, next = "/") {
        rememberNext(next);
        const { error } = await supabase().auth.signInWithOtp({ email, options: { shouldCreateUser: true } });
        if (error) throw new Error(error.message);
      },
      async sendPasswordReset(email) {
        const { error } = await supabase().auth.resetPasswordForEmail(email, { redirectTo: `${location.origin}/auth/reset` });
        if (error) throw new Error(emailError(error.message));
      },
      async setNewPassword(password) {
        const { error } = await supabase().auth.updateUser({ password });
        if (error) throw new Error(/different from the old/i.test(error.message) ? "Pick a password different from your old one." : error.message);
      },
      async resendConfirmation(email) {
        const { error } = await supabase().auth.resend({ type: "signup", email, options: { emailRedirectTo: `${location.origin}/auth/callback` } });
        if (error) throw new Error(emailError(error.message));
      },
      async verifyEmailCode(email, code) {
        const { error } = await supabase().auth.verifyOtp({ email, token: code, type: "email" });
        if (error) throw new Error(error.message);
      },
      async signOut() {
        // This phone stops getting the signed-out user's notifications.
        await import("./push").then((m) => m.disablePush()).catch(() => {});
        // Nothing of theirs stays on the phone for offline use.
        clearOffline();
        await supabase().auth.signOut();
      },
    }),
    [ready, session, profile, profileError, loadProfile],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

const noSubscribe = () => () => {};

/**
 * True while React is matching a part of the page to the HTML the server sent. React uses the
 * server value (true) then, and the client value (false) for everything drawn afterwards.
 */
const useHydrating = () => useSyncExternalStore(noSubscribe, () => false, () => true);

export function useAuth(): Auth {
  const auth = useContext(AuthContext);
  const hydrating = useHydrating();
  if (!auth) throw new Error("useAuth outside AuthProvider");
  // The server never knows who is signed in (the session is in the browser), so it draws every
  // page signed out. Parts of a page that stream in late (the rail, the tab bar) can hydrate
  // after the sign-in has loaded here: seeing it then would draw what the server didn't and
  // break hydration (React error 418). While hydrating, answer as the server did; the real
  // answer follows straight after.
  return hydrating ? { ...auth, ready: !supabaseConfigured, session: null, userId: null, profile: null, profileError: false } : auth;
}
