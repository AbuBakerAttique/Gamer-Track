"use client";

import { useState } from "react";
import { useAuth } from "@/lib/auth";
import { useInstalledApp, useInstalledOnIos } from "@/lib/installed";
import { emailSignIn, googleSignIn, supabaseConfigured } from "@/lib/supabase";
import { ErrorNote, Icon, useAction } from "./ui";

/**
 * Email and password sign-in. "Continue with Google" shows only when NEXT_PUBLIC_GOOGLE_SIGN_IN is 1,
 * and the email code form only when local testing has it switched on.
 */
export function SignInButtons({ next = "/" }: { next?: string }) {
  const { signInWithGoogle } = useAuth();
  const { busy, error, run } = useAction();
  const installed = useInstalledApp();

  if (!supabaseConfigured) return <ErrorNote message="Sign-in is not set up yet: the Supabase keys are missing." />;

  return (
    <div className="flex w-full flex-col gap-3">
      {installed && (
        <p className="rounded-2xl bg-accent/10 p-3 text-sm" role="note">
          GameNight on your Home Screen keeps its own sign-in, separate from your browser. Sign in here once with your email and password.
        </p>
      )}
      <PasswordForm next={next} installed={installed} />
      {googleSignIn && (
        <>
          <button className="btn w-full" disabled={busy} onClick={() => run(() => signInWithGoogle(next))}>
            <Icon name="google" />
            Continue with Google
          </button>
          {installed && <p className="text-center text-xs text-muted">If Google opens your browser and doesn&apos;t come back here, use your email and password instead.</p>}
        </>
      )}
      {emailSignIn && <EmailCodeForm next={next} />}
      {error && <ErrorNote message={error} />}
    </div>
  );
}

function PasswordForm({ next, installed }: { next: string; installed: boolean }) {
  const { signInWithPassword, signUpWithPassword } = useAuth();
  const { busy, error, run } = useAction();
  // Until they pick: someone who installed the app usually has an account already. Worked out on
  // each render, because "installed" is only known after the page has loaded.
  const [picked, setMode] = useState<"in" | "up" | null>(null);
  const mode = picked ?? (installed ? "in" : "up");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmEmail, setConfirmEmail] = useState(false);

  const [forgot, setForgot] = useState(false);

  if (confirmEmail) return <CheckEmail email={email.trim()} onBack={() => setConfirmEmail(false)} />;
  if (forgot) return <ForgotPassword initialEmail={email.trim()} onBack={() => setForgot(false)} />;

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
      {mode === "in" && (
        <button type="button" className="btn-quiet self-center text-sm" onClick={() => setForgot(true)}>
          Forgot password?
        </button>
      )}
      {error && <ErrorNote message={error} />}
    </form>
  );
}

/** Forgot password: emails a link that opens /auth/reset to choose a new one. */
function ForgotPassword({ initialEmail, onBack }: { initialEmail: string; onBack: () => void }) {
  const { sendPasswordReset } = useAuth();
  const { busy, error, run } = useAction();
  const [email, setEmail] = useState(initialEmail);
  const [sent, setSent] = useState(false);
  const iosApp = useInstalledOnIos();
  if (sent) {
    return (
      <div className="flex flex-col gap-3" role="status">
        <span className="text-lg font-bold">Check your email</span>
        <span className="text-sm text-muted">
          If <b className="text-foreground">{email}</b> has an account, we sent it a link to choose a new password. Open it on this phone. Check spam if it is not there in a minute.
          {iosApp && " The link opens in Safari: choose the new password there, then come back here and sign in with it."}
        </span>
        <button type="button" className="btn w-full" onClick={onBack}>
          Back to sign in
        </button>
      </div>
    );
  }
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        run(async () => {
          await sendPasswordReset(email.trim());
          setSent(true);
        });
      }}
    >
      <div className="flex flex-col gap-1">
        <span className="text-lg font-bold">Forgot your password?</span>
        <span className="text-sm text-muted">Enter your email and we will send you a link to choose a new one.</span>
      </div>
      {iosApp && (
        <p className="rounded-2xl bg-accent/10 p-3 text-sm" role="note">
          On iPhone, the link opens in Safari, which can&apos;t finish a reset asked for here. Open GameNight in Safari, use Forgot password there, then sign in here with your new password.
        </p>
      )}
      <input className="field" type="email" required placeholder="Email address" aria-label="Email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" autoFocus />
      <button className="btn-primary w-full" disabled={busy}>
        Send reset link
        <Icon name="arrow" />
      </button>
      {error && <ErrorNote message={error} />}
      <button type="button" className="btn-quiet self-center text-sm" onClick={onBack}>
        Back to sign in
      </button>
    </form>
  );
}

/** After Create account, when Supabase wants the email confirmed first. */
function CheckEmail({ email, onBack }: { email: string; onBack: () => void }) {
  const { resendConfirmation } = useAuth();
  const { busy, error, run } = useAction();
  const [resent, setResent] = useState(false);
  return (
    <div className="flex flex-col gap-3" role="status">
      <span className="grid size-12 place-items-center rounded-2xl bg-accent/10 text-accent">
        <Icon name="check" />
      </span>
      <span className="text-lg font-bold">Check your email</span>
      <span className="text-sm text-muted">
        We sent a link to <b className="text-foreground">{email}</b>. Tap it to confirm your email, then come back here and sign in. Check spam if it is not there in a minute.
      </span>
      <button className="btn w-full" disabled={busy || resent} onClick={() => run(async () => (await resendConfirmation(email), setResent(true)))}>
        {resent ? "Email sent again" : "Send the email again"}
      </button>
      {error && <ErrorNote message={error} />}
      <button type="button" className="btn-quiet self-center text-sm" onClick={onBack}>
        Back to sign in
      </button>
    </div>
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
