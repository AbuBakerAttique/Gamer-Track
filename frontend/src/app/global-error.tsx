"use client";

import { useEffect } from "react";
import { describe } from "@/lib/report";
import { reportClientError } from "@/lib/report-client";

/**
 * The whole app crashed, layout included. Draws its own page (the app's styles aren't loaded
 * here), reports it, and offers to reload.
 */
export default function GlobalError({ error }: { error: unknown }) {
  useEffect(() => {
    const { message, detail, digest } = describe(error);
    reportClientError({ source: "page", message, code: digest, detail: `root layout\n${detail}` });
  }, [error]);
  return (
    <html lang="en">
      <body style={{ margin: 0, minHeight: "100vh", display: "grid", placeItems: "center", background: "#000", color: "#fff", fontFamily: "system-ui, sans-serif" }}>
        <title>GameNight</title>
        <main style={{ maxWidth: 420, padding: 24, display: "flex", flexDirection: "column", gap: 16 }}>
          <h1 style={{ fontSize: 32, margin: 0 }}>GameNight hit a problem</h1>
          <p style={{ color: "#d6d6d6", margin: 0 }}>It has been logged, so it can be fixed. Reloading often works.</p>
          <button
            type="button"
            onClick={() => location.reload()}
            style={{ padding: "14px 20px", borderRadius: 999, border: 0, background: "#fff", color: "#000", fontWeight: 700, fontSize: 16 }}
          >
            Reload
          </button>
        </main>
      </body>
    </html>
  );
}
