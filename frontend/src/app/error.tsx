"use client";

import Link from "next/link";
import { useEffect } from "react";
import { Screen } from "@/components/ui";
import { describe } from "@/lib/report";
import { reportClientError } from "@/lib/report-client";

/** A page that crashed: says so, reports it, and offers to try again. */
export default function PageError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    const { message, detail, digest } = describe(error);
    reportClientError({ source: "page", message, code: digest, detail });
  }, [error]);
  return (
    <Screen className="justify-center">
      <h1 className="display text-4xl">This page hit a problem</h1>
      <p className="text-muted">It has been logged, so it can be fixed. Trying again often works.</p>
      <button type="button" className="btn-primary" onClick={() => retry()}>
        Try again
      </button>
      <Link href="/" className="btn">
        Go to my groups
      </Link>
    </Screen>
  );
}
