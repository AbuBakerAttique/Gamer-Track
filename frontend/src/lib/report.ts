// Error reports (supabase/migrations/20270102100000_error_reports.sql): the app logs its own
// failures, so an outage shows up without anyone sending a screenshot. Reporting never gets in
// the way: it is sent in the background, a failure to report is ignored, and when the database
// doesn't have report_error yet it switches itself off.

export type ErrorSource = "data" | "page" | "server";

export type ErrorReport = {
  source: ErrorSource;
  message: string;
  code?: string;
  /** The page's address; saved as a route, see routeOf. */
  path?: string;
  /** A stack trace or the server route. */
  detail?: string;
};

/** The report as report_error takes it. */
export type ReportArgs = { source: ErrorSource; message: string; code: string; path: string; detail: string; version: string };

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

/**
 * An address as a route, so the same page counts as one place and nothing private is saved:
 * "/groups/<id>/year?year=2026" is "/groups/:id/year", and invite and share codes are blanked.
 */
export function routeOf(path: string): string {
  const bare = (path.split(/[?#]/)[0] || "/").replace(UUID, ":id");
  return bare
    .replace(/^\/(join|s)\/[^/]+/, "/$1/:code")
    .replace(/^\/u\/[^/]+/, "/u/:name")
    .slice(0, 200);
}

/**
 * Errors that say nothing about the app: a browser extension's own scripts, the browser's
 * harmless ResizeObserver warning, cross-site scripts it won't describe, a cancelled request.
 */
export function isNoise(message: string, file = ""): boolean {
  if (/^(chrome|moz|safari|safari-web)-extension:/.test(file)) return true;
  return /ResizeObserver loop|^Script error\.?$|AbortError|The user aborted a request|The operation was aborted/i.test(message);
}

/** The version that sent it: the commit on Vercel, otherwise nothing. */
export const APP_VERSION = (process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA ?? "").slice(0, 7);

/** The most one page sends, however badly it is failing. */
export const MAX_PER_PAGE = 20;

/**
 * Decides what is sent: each error once per page load, at most MAX_PER_PAGE of them, and
 * nothing more after the database said it has no report_error.
 */
export function reporter(send: (args: ReportArgs) => Promise<{ code?: string } | null>) {
  const seen = new Set<string>();
  let off = false;
  return (report: ErrorReport): boolean => {
    if (off || isNoise(report.message)) return false;
    const args: ReportArgs = {
      source: report.source,
      message: report.message.slice(0, 300),
      code: (report.code ?? "").slice(0, 20),
      path: routeOf(report.path ?? ""),
      detail: (report.detail ?? "").slice(0, 2000),
      version: APP_VERSION,
    };
    const key = `${args.source}|${args.code}|${args.message}|${args.path}`;
    if (seen.has(key) || seen.size >= MAX_PER_PAGE) return false;
    seen.add(key);
    send(args).then(
      (error) => {
        // PGRST202: the function isn't there (the database change isn't pushed yet).
        if (error?.code === "PGRST202") off = true;
      },
      () => {},
    );
    return true;
  };
}

/** A thrown value's message and stack, whatever was thrown. */
export function describe(error: unknown): { message: string; detail: string; digest: string } {
  if (error instanceof Error) {
    const digest = "digest" in error && typeof error.digest === "string" ? error.digest : "";
    return { message: error.message || error.name, detail: error.stack ?? "", digest };
  }
  return { message: typeof error === "string" ? error : JSON.stringify(error) ?? String(error), detail: "", digest: "" };
}
