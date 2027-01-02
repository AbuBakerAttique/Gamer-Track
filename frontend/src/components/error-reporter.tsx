"use client";

import { DataError, onUnexpectedDataError } from "@/lib/data";
import { describe, isNoise } from "@/lib/report";
import { reportClientError } from "@/lib/report-client";

/**
 * Reports what goes wrong in the browser: database errors people see as "Something went
 * wrong", crashes, and promises that failed with nobody to catch them. Set up as soon as this
 * file loads, before the page hydrates, so hydration errors (React reports those to window)
 * are caught too.
 */
function install() {
  onUnexpectedDataError(({ message, code }) => reportClientError({ source: "data", message, code }));
  window.addEventListener("error", (e: ErrorEvent) => {
    if (isNoise(e.message, e.filename)) return;
    const { message, detail } = describe(e.error ?? e.message);
    reportClientError({ source: "page", message: message || e.message, detail });
  });
  window.addEventListener("unhandledrejection", (e: PromiseRejectionEvent) => {
    // A DataError was already reported if it was unexpected; the rest (not found, not allowed) are normal.
    if (e.reason instanceof DataError) return;
    const { message, detail } = describe(e.reason);
    reportClientError({ source: "page", message, detail });
  });
}

if (typeof window !== "undefined") install();

/** In the root layout, so the listeners above are loaded on every page. */
export function ErrorReporter() {
  return null;
}
