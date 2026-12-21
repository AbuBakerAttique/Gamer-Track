"use client";

import { useState } from "react";
import { useAuth } from "@/lib/auth";
import { emailSignIn, supabaseConfigured } from "@/lib/supabase";
import { ErrorNote, Icon, useAction } from "./ui";

/** "Continue with Google", plus an email code form when local testing has it switched on. */
export function SignInButtons({ next = "/", label = "Continue with Google" }: { next?: string; label?: string }) {
  const { signInWithGoogle, sendEmailCode, verifyEmailCode } = useAuth();
  const { busy, error, run } = useAction();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);

  if (!supabaseConfigured) return <ErrorNote message="Sign-in is not set up yet: the Supabase keys are missing." />;

  return (
    <div className="flex w-full flex-col gap-3">
      <button className="btn-primary w-full" disabled={busy} onClick={() => run(() => signInWithGoogle(next))}>
        <Icon name="google" />
        {label}
        <Icon name="arrow" />
      </button>

      {emailSignIn && (
        <form
          className="flex flex-col gap-2 rounded-[20px] border border-dashed border-foreground/20 p-3"
          onSubmit={(e) => {
            e.preventDefault();
            run(async () => {
              if (!sent) {
                await sendEmailCode(email.trim(), next);
                setSent(true);
              } else {
                await verifyEmailCode(email.trim(), code.trim());
              }
            });
          }}
        >
          <span className="label">Local testing: sign in with an email code</span>
          <input className="field" type="email" required placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} disabled={sent} autoComplete="email" />
          {sent && (
            <input className="field tracking-[0.4em]" inputMode="numeric" required placeholder="6-digit code" value={code} onChange={(e) => setCode(e.target.value)} autoComplete="one-time-code" />
          )}
          <button className="btn" disabled={busy}>
            {sent ? "Sign in" : "Send code"}
          </button>
        </form>
      )}
      {error && <ErrorNote message={error} />}
    </div>
  );
}
