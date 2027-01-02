"use client";

import { reporter, type ErrorReport } from "./report";
import { supabase, supabaseConfigured } from "./supabase";

let send: ReturnType<typeof reporter> | null = null;

/** Reports an error from the browser, in the background; does nothing without Supabase. */
export function reportClientError(report: Omit<ErrorReport, "path"> & { path?: string }) {
  if (!supabaseConfigured || typeof window === "undefined") return;
  send ??= reporter(async (args) => (await supabase().rpc("report_error", args)).error);
  send({ ...report, path: report.path ?? location.pathname });
}
