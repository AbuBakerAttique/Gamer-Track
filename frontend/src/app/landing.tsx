import Image from "next/image";
import Link from "next/link";
import { SignInButtons } from "@/components/sign-in";
import { APP_NAME } from "@/lib/brand";

/** For visitors who are not signed in: one screen with what GameNight is and a way in. */
export function Landing() {
  return (
    <main className="relative flex min-h-svh flex-1 flex-col overflow-hidden">
      <div className="pointer-events-none absolute inset-0 overflow-hidden opacity-50" aria-hidden>
        <div className="hero-bg" />
      </div>

      <header className="relative mx-auto flex w-full max-w-md items-center justify-between px-5 pt-6 lg:max-w-6xl">
        <span className="flex items-center gap-2 text-sm font-bold tracking-tight">
          <Image src="/icon.svg" alt="" width={26} height={26} />
          {APP_NAME}
        </span>
        <nav className="flex items-center gap-5 text-sm font-semibold text-muted">
          <Link href="/rules" className="transition hover:text-foreground">
            How points work
          </Link>
          <Link href="/global" className="hidden transition hover:text-foreground sm:inline">
            Global table
          </Link>
          <a href="#start" className="hidden text-foreground underline sm:inline decoration-accent decoration-2 underline-offset-4">
            Sign in
          </a>
        </nav>
      </header>

      {/* Phones: one column. Wide screens: the pitch on the left, the sign-in card on the right. */}
      <section className="relative mx-auto grid w-full max-w-md flex-1 content-center gap-7 px-5 py-6 sm:gap-10 sm:py-10 lg:max-w-6xl lg:grid-cols-[1.1fr_0.9fr] lg:items-center lg:gap-20">
        <div className="flex flex-col gap-4 sm:gap-7">
          <span className="flex items-center gap-2 text-sm font-semibold text-muted">
            <span className="size-2 rounded-full bg-accent" aria-hidden />
            For FIFA and EA FC nights with friends
          </span>
          <h1 className="display text-[clamp(4rem,19vw,7.5rem)] leading-[0.86]">
            Bragging
            <br />
            rights,
            <br />
            <span className="glow">settled.</span>
          </h1>
          {/* A full-time scoreboard, like the one on a match broadcast. Decoration only. */}
          <div aria-hidden className="glass-chip flex items-center gap-3 self-start rounded-2xl py-2 pr-4 pl-2 text-sm">
            <span className="rounded-lg bg-accent px-2 py-0.5 font-display font-bold tracking-wider text-on-accent">FT</span>
            <span className="font-display text-lg font-bold tracking-wide uppercase">Ali</span>
            <span className="num rounded-lg bg-black/30 px-2.5 text-xl">3 – 1</span>
            <span className="font-display text-lg font-bold tracking-wide uppercase text-muted">Hamza</span>
            <span className="num text-base text-gain">+14</span>
          </div>
          <p className="max-w-[38ch] leading-relaxed text-muted sm:text-lg lg:text-xl">
            GameNight keeps the turns, the scores and a live table for your group. Everyone follows on their own phone, and the numbers decide who&apos;s best.
          </p>
          <dl className="hidden max-w-md grid-cols-3 gap-4 border-t border-foreground/10 pt-6 sm:grid">
            {[
              ["Free", "no ads, no trial"],
              ["1 minute", "to set up a group"],
              ["Any phone", "no app store"],
            ].map(([big, small]) => (
              <div key={big} className="flex flex-col gap-0.5">
                <dt className="font-bold tracking-tight">{big}</dt>
                <dd className="text-sm text-muted">{small}</dd>
              </div>
            ))}
          </dl>
        </div>

        <div id="start" className="card flex w-full flex-col gap-4 !p-5 sm:!p-8 lg:justify-self-end lg:max-w-md">
          <div className="flex flex-col gap-1">
            <h2 className="text-2xl font-bold tracking-tight">Start your group</h2>
            <p className="text-sm text-muted">Make an account with your email. Friends join later with your invite link.</p>
          </div>
          <SignInButtons />
        </div>
      </section>

      <footer className="relative mx-auto hidden w-full max-w-md items-center justify-between gap-4 px-5 pb-6 text-xs text-muted sm:flex lg:max-w-6xl">
        <span>Free for friends. Works in any phone browser.</span>
      </footer>
    </main>
  );
}
