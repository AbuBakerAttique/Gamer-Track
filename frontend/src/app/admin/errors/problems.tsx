"use client";

import { useEffect, useState } from "react";
import { SignedIn } from "@/components/signed-in";
import { Empty, ErrorNote, Screen, Segmented, Spinner, TopBar } from "@/components/ui";
import type { DataError, ErrorSummary } from "@/lib/data";
import { ago, plural } from "@/lib/format";
import { db } from "@/lib/supabase";

export default function Problems() {
  return <SignedIn>{() => <ProblemsScreen />}</SignedIn>;
}

const SOURCE: Record<ErrorSummary["source"], string> = { data: "Database", page: "Browser", server: "Server" };

type Loaded = { days: number; rows: ErrorSummary[] } | { days: number; error: string; off?: boolean };

/** App admins only: what went wrong lately, the most recent first. */
function ProblemsScreen() {
  const [days, setDays] = useState(7);
  const [state, setState] = useState<Loaded | null>(null);
  const [tries, setTries] = useState(0);

  useEffect(() => {
    let live = true;
    const data = db();
    // Asked first, so someone who isn't an admin never gets a refusal from the database.
    data
      .isAppAdmin()
      .then((admin): Loaded | Promise<Loaded> => (admin ? data.errorSummary(days).then((rows) => ({ days, rows })) : { days, error: "Only app admins can see this", off: true }))
      .then(
        (next) => {
          if (live) setState(next);
        },
        (e: DataError) => {
          if (live) setState({ days, error: e.message });
        },
      );
    return () => {
      live = false;
    };
  }, [days, tries]);

  return (
    <Screen wide>
      <TopBar back="/account" title="Problems" />
      <header className="flex flex-col gap-2">
        <h1 className="display text-4xl">Problems</h1>
        <p className="text-muted">What went wrong for anyone using the app: database errors, crashes in the browser, and server failures. The same error on the same page is counted, not repeated.</p>
      </header>
      <Segmented
        label="How far back"
        value={days}
        onChange={setDays}
        options={[
          { value: 1, label: "Today" },
          { value: 7, label: "7 days" },
          { value: 30, label: "30 days" },
        ]}
      />
      {!state || state.days !== days ? (
        <Spinner />
      ) : "error" in state ? (
        state.off ? (
          <Empty title={state.error} />
        ) : (
          <ErrorNote message={state.error} onRetry={() => setTries((t) => t + 1)} />
        )
      ) : state.rows.length === 0 ? (
        <Empty title="Nothing went wrong">No errors were reported {days === 1 ? "today" : `in the last ${days} days`}.</Empty>
      ) : (
        <ul className="flex flex-col gap-3" aria-label="Errors">
          {state.rows.map((r) => (
            <li key={r.fingerprint} className="card flex flex-col gap-2 p-4">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="tag">{SOURCE[r.source]}</span>
                {r.code && <span className="tag">{r.code}</span>}
                <span className="font-mono text-muted">{r.path || "/"}</span>
              </div>
              <p className="font-bold break-words">{r.message}</p>
              <p className="text-sm text-muted">
                {r.today ? `${plural(r.today, "time")} today · ` : ""}
                {plural(r.count, "time")} in {plural(r.days, "day")} · last {ago(r.last_seen)}
              </p>
              {(r.detail || r.version) && (
                <details className="text-xs text-muted">
                  <summary className="cursor-pointer">Details</summary>
                  {r.version && <p className="mt-2">Version {r.version}</p>}
                  <pre className="mt-2 overflow-x-auto whitespace-pre-wrap break-words">{r.detail}</pre>
                </details>
              )}
            </li>
          ))}
        </ul>
      )}
    </Screen>
  );
}
