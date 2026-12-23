import Image from "next/image";
import Link from "next/link";
import { SignInButtons } from "@/components/sign-in";
import { Icon } from "@/components/ui";
import { APP_NAME } from "@/lib/brand";

/** For visitors who are not signed in: what GameNight is, a way in, and who is playing. */
export function Landing({ publicGroups }: { publicGroups?: React.ReactNode }) {
  return (
    <main className="relative flex flex-1 flex-col overflow-hidden">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[48rem] overflow-hidden opacity-50" aria-hidden>
        <div className="hero-bg" />
      </div>

      <header className="relative mx-auto flex w-full max-w-md items-center justify-between px-5 pt-6 lg:max-w-6xl">
        <span className="flex items-center gap-2 text-sm font-bold tracking-tight">
          <Image src="/icon.svg" alt="" width={26} height={26} />
          {APP_NAME}
        </span>
        <nav className="flex items-center gap-5 text-sm font-semibold text-muted">
          <Link href="/rules" className="hidden transition hover:text-foreground sm:inline">
            How points work
          </Link>
          <Link href="/global" className="hidden transition hover:text-foreground sm:inline">
            Global table
          </Link>
          <a href="#start" className="text-foreground underline decoration-accent decoration-2 underline-offset-4">
            Sign in
          </a>
        </nav>
      </header>

      {/* Phones: one column. Wide screens: the pitch on the left, the sign-in card on the right. */}
      <section className="relative mx-auto grid w-full max-w-md gap-12 px-5 pt-12 pb-16 lg:max-w-6xl lg:grid-cols-[1.1fr_0.9fr] lg:items-center lg:gap-20 lg:pt-20 lg:pb-24">
        <div className="flex flex-col gap-7">
          <span className="flex items-center gap-2 text-sm font-semibold text-muted">
            <span className="size-2 rounded-full bg-accent" aria-hidden />
            For FIFA and EA FC nights with friends
          </span>
          <h1 className="text-[clamp(3rem,11vw,5.25rem)] leading-[0.92] font-black tracking-[-0.045em]">
            Settle it
            <br />
            on the <span className="glow">pitch.</span>
          </h1>
          <p className="max-w-[38ch] text-lg leading-relaxed text-muted lg:text-xl">
            GameNight keeps the turns, the scores and a live table for your group. Everyone follows on their own phone, and the numbers decide who&apos;s best.
          </p>
          <dl className="grid max-w-md grid-cols-3 gap-4 border-t border-foreground/10 pt-6">
            {[
              ["Free", "no ads, no trial"],
              ["1 minute", "to set up a group"],
              ["Any phone", "no app store"],
            ].map(([big, small]) => (
              <div key={big} className="flex flex-col gap-0.5">
                <dt className="font-black tracking-tight">{big}</dt>
                <dd className="text-sm text-muted">{small}</dd>
              </div>
            ))}
          </dl>
        </div>

        <div id="start" className="card flex w-full flex-col gap-5 !p-6 shadow-xl shadow-[#7c4a1e]/10 sm:!p-8 lg:justify-self-end lg:max-w-md">
          <div className="flex flex-col gap-1">
            <h2 className="text-2xl font-black tracking-tight">Start your group</h2>
            <p className="text-sm text-muted">Make an account with your email. Friends join later with your invite link.</p>
          </div>
          <SignInButtons />
        </div>
      </section>

      <section className="relative mx-auto w-full max-w-md px-5 pb-24 lg:max-w-6xl">
        <Overview />
      </section>

      <div className="relative mx-auto flex w-full max-w-md flex-col gap-24 px-5 pb-16 lg:max-w-6xl">
        <section className="flex flex-col gap-10" aria-labelledby="how">
          <Heading id="how" kicker="How it works" title="Ready in a minute" />
          <ol className="grid gap-10 lg:grid-cols-3 lg:gap-12">
            {STEPS.map((s, i) => (
              <li key={s.title} className="flex flex-col gap-3 border-t border-foreground/15 pt-5">
                <span className="text-sm font-bold text-accent tabular-nums">0{i + 1}</span>
                <span className="text-xl font-bold tracking-tight">{s.title}</span>
                <span className="leading-relaxed text-muted">{s.text}</span>
              </li>
            ))}
          </ol>
        </section>

        {publicGroups && (
          <section className="flex flex-col gap-10" aria-labelledby="playing">
            <Heading id="playing" kicker="Right now" title="Who's playing" />
            <div className="grid gap-10 empty:hidden lg:grid-cols-2 lg:items-start">{publicGroups}</div>
          </section>
        )}

        <section className="flex flex-col items-start gap-6 border-t border-foreground/15 pt-12 lg:flex-row lg:items-end lg:justify-between">
          <h2 className="max-w-[16ch] text-[clamp(2.25rem,7vw,3.75rem)] leading-[0.95] font-black tracking-[-0.045em]">
            Your next game night, <span className="glow text-accent">sorted.</span>
          </h2>
          <a href="#start" className="btn-primary shrink-0">
            Create a free account
            <Icon name="arrow" size={18} />
          </a>
        </section>

        <footer className="flex flex-col gap-3 border-t border-foreground/10 pt-6 text-sm text-muted sm:flex-row sm:items-center sm:justify-between">
          <span className="flex items-center gap-2 font-semibold text-foreground">
            <Image src="/icon.svg" alt="" width={20} height={20} />
            {APP_NAME}
          </span>
          <span className="flex gap-5">
            <Link href="/rules" className="transition hover:text-foreground">
              How points work
            </Link>
            <Link href="/global" className="transition hover:text-foreground">
              Global table
            </Link>
          </span>
        </footer>
      </div>
    </main>
  );
}

const STEPS = [
  { title: "Make a group", text: "Name it and add your friends. They don't need an account to be in it." },
  { title: "Share the link", text: "Friends join from a link or QR code and pick their own name." },
  { title: "Play, then tap the score", text: "Turns, table, ratings and badges update on everyone's phone." },
];

const OVERVIEW = [
  { title: "Turns", text: "Winner stays on, fair rotation or round robin. Everyone sees who's next." },
  { title: "Ratings", text: "Beat a stronger player, gain more. A new season starts every month." },
  { title: "Records", text: "Streaks, badges and monthly titles that outlast the night." },
  { title: "Big screen", text: "TV mode shows the match, the queue and the table for the room." },
];

/** What the app does, in four parts: a quiet dark band under the sign-in. */
function Overview() {
  return (
    <div className="relative overflow-hidden rounded-[28px] bg-[#1c1612] p-7 text-white sm:p-10">
      <div className="pointer-events-none absolute -top-32 -right-32 size-80 rounded-full bg-accent/25 blur-3xl" aria-hidden />
      <div className="relative flex flex-col gap-8">
        <p className="text-sm font-semibold text-white/60">One app for the whole night</p>
        <dl className="grid gap-x-10 gap-y-7 sm:grid-cols-2 lg:grid-cols-4">
          {OVERVIEW.map((o, i) => (
            <div key={o.title} className="flex flex-col gap-2 border-t border-white/10 pt-5">
              <dt className="flex items-baseline gap-3">
                <span className="text-sm font-bold text-orange-400 tabular-nums">0{i + 1}</span>
                <span className="font-bold tracking-tight">{o.title}</span>
              </dt>
              <dd className="text-sm leading-relaxed text-white/60">{o.text}</dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}

function Heading({ id, kicker, title }: { id: string; kicker: string; title: string }) {
  return (
    <div className="flex flex-col gap-3">
      <span className="label text-accent">{kicker}</span>
      <h2 id={id} className="text-[clamp(2rem,7vw,3rem)] leading-[1] font-black tracking-[-0.04em]">
        {title}
      </h2>
    </div>
  );
}
