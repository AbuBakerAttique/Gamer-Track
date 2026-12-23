"use client";

import { useSyncExternalStore } from "react";
import type { ShareRequest } from "./server/share";
import { supabase } from "./supabase";

export type { ShareRequest };

let configured: boolean | null = null;
let checking = false;
const listeners = new Set<() => void>();

function checkConfigured() {
  if (configured !== null || checking) return;
  checking = true;
  fetch("/api/share")
    .then((r) => (r.ok ? (r.json() as Promise<{ configured?: boolean }>) : null))
    .then((body) => {
      if (body) configured = body.configured !== false;
    })
    .catch(() => {})
    .finally(() => {
      checking = false;
      listeners.forEach((l) => l());
    });
}

/**
 * False only once the server has said it can't make cards (no SUPABASE_SECRET_KEY). Until then,
 * and when the question fails, Share buttons stay, so a working server never loses them.
 */
export function useSharingConfigured(): boolean {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      checkConfigured();
      return () => listeners.delete(listener);
    },
    () => configured !== false,
    () => true,
  );
}

/** Asks the server to build and save a card; returns its code for the link /s/<code>. */
export async function requestShare(request: ShareRequest): Promise<string> {
  const { data } = await supabase().auth.getSession();
  if (!data.session) throw new Error("Sign in to continue");
  const response = await fetch("/api/share", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session.access_token}` },
    body: JSON.stringify(request),
  });
  const body = (await response.json().catch(() => ({}))) as { code?: string; error?: string };
  if (!response.ok || !body.code) throw new Error(body.error ?? "The card could not be made. Try again.");
  return body.code;
}
