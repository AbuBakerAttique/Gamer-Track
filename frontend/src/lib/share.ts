"use client";

import type { ShareRequest } from "./server/share";
import { supabase } from "./supabase";

export type { ShareRequest };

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
