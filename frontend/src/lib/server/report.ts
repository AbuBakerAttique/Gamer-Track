// Server errors go to the same error reports as the browser's
// (supabase/migrations/20270102100000_error_reports.sql). Sent with the publishable key, like a
// visitor's report, so it works on a server without SUPABASE_SECRET_KEY too.
import { createClient } from "@supabase/supabase-js";
import { describe, routeOf } from "../report";

/** Logs the error as before, then reports it; never throws. */
export async function reportServerError(error: unknown, where: string, path = ""): Promise<void> {
  console.error(where, error);
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return;
  const { message, detail, digest } = describe(error);
  try {
    const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
    await db.rpc("report_error", {
      source: "server",
      message: message.slice(0, 300),
      code: digest.slice(0, 20),
      path: routeOf(path),
      detail: `${where}\n${detail}`.slice(0, 2000),
      version: (process.env.VERCEL_GIT_COMMIT_SHA ?? "").slice(0, 7),
    });
  } catch {
    // Reporting must never be the thing that fails.
  }
}
