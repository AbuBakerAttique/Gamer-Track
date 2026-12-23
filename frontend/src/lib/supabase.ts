import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { gameData } from "./data";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "";

export const supabaseConfigured = Boolean(url && key);

/** Google sign-in. Off until a Google OAuth client is set up in Supabase. */
export const googleSignIn = process.env.NEXT_PUBLIC_GOOGLE_SIGN_IN === "1";

/** Local testing only: email one-time-code sign-in, for when Google is not set up. */
export const emailSignIn = process.env.NEXT_PUBLIC_EMAIL_SIGN_IN === "1";

let client: SupabaseClient | null = null;

/** The browser's Supabase client. Holds the session; signs in with PKCE. */
export function supabase(): SupabaseClient {
  if (!supabaseConfigured) throw new Error("Supabase is not set up: add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY");
  client ??= createClient(url, key, { auth: { flowType: "pkce", persistSession: true, detectSessionInUrl: true } });
  return client;
}

/** After an action that may notify someone, the server sends the queued push notifications. */
const afterNotify = () => void import("./push").then((m) => m.sendQueuedPush());

export const db = () => gameData(supabase(), { afterNotify });

/** A server-side client with no session, for public reads such as the invite preview. */
export const publicClient = () => createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
