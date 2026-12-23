"use client";

import { useEffect, useState } from "react";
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
  const { resendSignupCode } = useAuth();

  if (confirmEmail) return <CodeStep email={email.trim()} onBack={() => setConfirmEmail(false)} />;

  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        run(async () => {
          if (mode === "in") {
            try {
              await signInWithPassword(email.trim(), password, next);
            } catch (e) {
              // Made an account but never entered the code: send a fresh one.
              if (!/not confirmed/i.test((e as Error).message)) throw e;
              await resendSignupCode(email.trim()).catch(() => {});
              setConfirmEmail(true);
            }
          } else if (!(await signUpWithPassword(email.trim(), password, next))) setConfirmEmail(true);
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

const CODE_SECONDS = 60;

/** After Create account: the 6-digit code from the email, valid for 1 minute. */
function CodeStep({ email, onBack }: { email: string; onBack: () => void }) {
  const { verifySignupCode, resendSignupCode } = useAuth();
  const { busy, error, setError, run } = useAction();
  const [code, setCode] = useState("");
  const [sentAt, setSentAt] = useState(() => Date.now());
  const [now, setNow] = useState(() => Date.now());
  const left = Math.max(0, CODE_SECONDS - Math.floor((now - sentAt) / 1000));

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, []);

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => verifySignupCode(email, code));
      }}
    >
      <div className="flex flex-col gap-1">
        <span className="text-lg font-bold">Check your email</span>
        <span className="text-sm text-muted">
          We sent a 6-digit code to <b className="text-foreground">{email}</b>. Enter it to finish making your account.
        </span>
      </div>
      <input
        className="field text-center text-2xl font-bold tracking-[0.5em] tabular-nums"
        inputMode="numeric"
        pattern="[0-9]{6}"
        maxLength={6}
        required
        placeholder="000000"
        aria-label="6-digit code"
        value={code}
        onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
        autoComplete="one-time-code"
        autoFocus
      />
      <p className={`text-center text-sm font-semibold tabular-nums ${left ? "text-muted" : "text-danger"}`} aria-live="polite">
        {left ? `Code expires in 0:${String(left).padStart(2, "0")}` : "The code has expired."}
      </p>
      <button className="btn-primary w-full" disabled={busy || code.length !== 6 || !left}>
        Confirm
        <Icon name="arrow" />
      </button>
      <button
        type="button"
        className="btn w-full"
        disabled={busy || left > 0}
        onClick={() =>
          run(async () => {
            await resendSignupCode(email);
            setCode("");
            setError("");
            setSentAt(Date.now());
            setNow(Date.now());
          })
        }
      >
        {left ? `Send a new code in ${left}s` : "Send a new code"}
      </button>
      {error && <ErrorNote message={error} />}
      <button type="button" className="btn-quiet self-center text-sm" onClick={onBack}>
        Use a different email
      </button>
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
