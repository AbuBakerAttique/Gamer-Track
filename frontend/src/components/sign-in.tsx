"use client";

import { useState } from "react";
import { useAuth } from "@/lib/auth";
import { emailSignIn, googleSignIn, supabaseConfigured } from "@/lib/supabase";
import { ErrorNote, Icon, useAction } from "./ui";

/**
 * Email and password sign-in. "Continue with Google" shows only when NEXT_PUBLIC_GOOGLE_SIGN_IN is 1,
 * and the email code form only when local testing has it switched on.
 */
export function SignInButtons({ next = "/" }: { next?: string }) {
  const { signInWithGoogle } = useAuth();
  const { busy, error, run } = useAction();

  if (!supabaseConfigured) return <ErrorNote message="Sign-in is not set up yet: the Supabase keys are missing." />;

  return (
    <div className="flex w-full flex-col gap-3">
      <PasswordForm next={next} />
      {googleSignIn && (
        <button className="btn w-full" disabled={busy} onClick={() => run(() => signInWithGoogle(next))}>
          <Icon name="google" />
          Continue with Google
        </button>
      )}
      {emailSignIn && <EmailCodeForm next={next} />}
      {error && <ErrorNote message={error} />}
    </div>
  );
}

function PasswordForm({ next }: { next: string }) {
  const { signInWithPassword, signUpWithPassword } = useAuth();
  const { busy, error, run } = useAction();
  const [mode, setMode] = useState<"in" | "up">("up");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmEmail, setConfirmEmail] = useState(false);

  if (confirmEmail) {
    return <p className="card text-center">Account made. Open the email we sent to {email} to confirm it, then sign in.</p>;
  }

  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        run(async () => {
          if (mode === "in") await signInWithPassword(email.trim(), password, next);
          else if (!(await signUpWithPassword(email.trim(), password, next))) setConfirmEmail(true);
        });
      }}
    >
      <div className="segmented !bg-raised" role="group" aria-label="Account">
        <button type="button" aria-pressed={mode === "up"} onClick={() => setMode("up")}>Create account</button>
        <button type="button" aria-pressed={mode === "in"} onClick={() => setMode("in")}>Sign in</button>
      </div>
      <input className="field" type="email" required placeholder="Email address" aria-label="Email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
      <input
        className="field"
        type="password"
        required
        minLength={6}
        placeholder={mode === "up" ? "Password (at least 6 characters)" : "Password"}
        aria-label="Password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        autoComplete={mode === "up" ? "new-password" : "current-password"}
      />
      <button className="btn-primary w-full" disabled={busy}>
        {mode === "up" ? "Create free account" : "Sign in"}
        <Icon name="arrow" />
      </button>
      {error && <ErrorNote message={error} />}
    </form>
  );
}

function EmailCodeForm({ next }: { next: string }) {
  const { sendEmailCode, verifyEmailCode } = useAuth();
  const { busy, error, run } = useAction();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);

  return (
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
      {error && <ErrorNote message={error} />}
    </form>
  );
}
