import Image from "next/image";
import Link from "next/link";
import { SignInButtons } from "@/components/sign-in";
import { Icon, type IconName } from "@/components/ui";
import { APP_NAME } from "@/lib/brand";

/** For visitors who are not signed in: what GameNight is, a way in, and who is playing. */
export function Landing({ publicGroups }: { publicGroups?: React.ReactNode }) {
  return (
    <main className="relative flex flex-1 flex-col overflow-hidden">
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
        <div className="hero-bg" />
      </div>

      {/* Phones: one column. Wide screens: the pitch and sign-in on the left, a game night on the right. */}
      <section className="relative mx-auto grid w-full max-w-md gap-12 px-5 pt-10 pb-16 lg:min-h-[min(calc(100svh-2rem),52rem)] lg:max-w-6xl lg:grid-cols-[1fr_1.05fr] lg:items-center lg:gap-16">
        <div className="flex w-full max-w-md flex-col gap-7" id="start">
          <div className="flex items-center gap-2 text-sm font-bold">
            <Image src="/icon.svg" alt="" width={28} height={28} />
            {APP_NAME}
          </div>
          <div className="flex flex-col gap-4">
            <h1 className="display text-[clamp(2.75rem,14vw,4rem)]">
              Bragging <span className="italic">rights,</span>
              <br />
              <span className="glow text-accent">settled.</span>
            </h1>
            <p className="text-lg text-muted">
              Run your FC game night from one phone: whose turn it is, every score, a live table and ratings, badges and streaks. No more arguing about who&apos;s
              really the best.
            </p>
          </div>
          <ul className="flex flex-wrap gap-2 text-xs font-bold" aria-label="Good to know">
            {["Free", "No app store", "Any phone", "1v1 and 2v2"].map((t) => (
              <li key={t} className="flex items-center gap-1 rounded-full bg-surface/80 px-3 py-1.5 shadow-sm">
                <Icon name="check" size={14} className="text-gain" />
                {t}
              </li>
            ))}
          </ul>
          <SignInButtons />
        </div>

        <Preview />
      </section>

      <div className="relative mx-auto flex w-full max-w-md flex-col gap-20 px-5 pb-16 lg:max-w-6xl">
        <section className="flex flex-col gap-6" aria-labelledby="features">
          <Heading id="features" kicker="What you get" title="Everything a game night needs" />
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((f) => (
              <li key={f.title} className="card flex flex-col gap-3 !p-5">
                <span className="grid size-11 place-items-center rounded-2xl bg-accent/10 text-accent">
                  <Icon name={f.icon} />
                </span>
                <h3 className="font-bold">{f.title}</h3>
                <p className="text-sm text-muted">{f.text}</p>
              </li>
            ))}
          </ul>
        </section>

        <section className="flex flex-col gap-6" aria-labelledby="how">
          <Heading id="how" kicker="How it works" title="Ready in a minute" />
          <ol className="grid gap-3 lg:grid-cols-3">
            {STEPS.map((s, i) => (
              <li key={s.title} className="card flex items-start gap-4 !p-5">
                <span className="display glow shrink-0 text-5xl">{i + 1}</span>
                <span className="flex flex-col gap-1">
                  <span className="font-bold">{s.title}</span>
                  <span className="text-sm text-muted">{s.text}</span>
                </span>
              </li>
            ))}
          </ol>
        </section>

        {publicGroups && (
          <section className="flex flex-col gap-6" aria-labelledby="playing">
            <Heading id="playing" kicker="Right now" title="Who's playing" />
            <div className="grid gap-8 empty:hidden lg:grid-cols-2 lg:items-start">{publicGroups}</div>
          </section>
        )}

        <section className="relative overflow-hidden rounded-[32px] bg-[#1c1612] p-8 text-white sm:p-10">
          <div className="pointer-events-none absolute -top-24 -right-24 size-72 rounded-full bg-accent/40 blur-3xl" aria-hidden />
          <div className="relative flex flex-col items-start gap-5 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-col gap-2">
              <h2 className="display text-[clamp(2rem,8vw,3rem)]">
                Your next game night, <span className="text-orange-400">sorted.</span>
              </h2>
              <p className="text-white/70">Make a group, send the link, and let the table do the talking.</p>
            </div>
            <a href="#start" className="btn-primary shrink-0">
              Create a free account
              <Icon name="arrow" size={18} />
            </a>
          </div>
        </section>

        <footer className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-sm text-muted">
          <span className="font-bold">{APP_NAME}</span>
          <Link href="/rules" className="underline">
            How points work
          </Link>
          <Link href="/global" className="underline">
            Global table
          </Link>
        </footer>
      </div>
    </main>
  );
}

const FEATURES: { icon: IconName; title: string; text: string }[] = [
  { icon: "swap", title: "Turns, sorted", text: "Winner stays on, fair rotation or round robin. The app says who's up next, so nobody skips the queue." },
  { icon: "table", title: "A live table", text: "Ratings that reward beating stronger players, Goal Points, and a fresh season every month." },
  { icon: "flame", title: "Badges and streaks", text: "36 badges, win streaks and monthly titles to brag about, from Hat-trick to Golden Boot." },
  { icon: "tv", title: "TV mode", text: "Put the table on the big screen. A new result fills it for a few seconds: full time!" },
  { icon: "globe", title: "Challenge anyone", text: "A global table and online 1v1 challenges against players anywhere. Only if you turn it on." },
  { icon: "users", title: "Friends and card games", text: "Add friends by username, get told about requests, and keep a table for Uno and card nights too." },
];

const STEPS = [
  { title: "Make a group", text: "Name it and add your friends, even ones without an account yet." },
  { title: "Share the link", text: "Friends join with a link or QR code and pick their name from the list." },
  { title: "Play and enter scores", text: "Tap the score after each game. The turns, table and badges update for everyone." },
];

function Heading({ id, kicker, title }: { id: string; kicker: string; title: string }) {
  return (
    <div className="flex flex-col gap-2">
      <span className="label text-accent">{kicker}</span>
      <h2 id={id} className="display text-[clamp(1.875rem,7vw,2.75rem)]">
        {title}
      </h2>
    </div>
  );
}

/** A made-up game night, to show what the app looks like. */
function Preview() {
  const table = [
    { name: "Hamza", record: "6-1-2", rating: 1086, change: "+20" },
    { name: "Ali", record: "5-2-2", rating: 1042, change: "−20" },
    { name: "Bilal", record: "3-1-5", rating: 968, change: "" },
  ];
  return (
    <div className="relative mx-auto w-full max-w-md lg:max-w-none" aria-label="Example: a game night in GameNight" role="img">
      <div className="relative flex flex-col gap-5 rounded-[32px] bg-[#15100c] p-6 text-white shadow-2xl shadow-[#7c4a1e]/30 sm:p-8 lg:rotate-[1.5deg]">
        <div className="flex items-center gap-2 text-sm">
          <span className="font-black uppercase">Hostel 4B</span>
          <span className="tag border-accent text-orange-400">Live</span>
          <span className="ml-auto text-white/50">Winner stays on · 1v1</span>
        </div>

        <div className="flex flex-col gap-2 rounded-3xl bg-white/[0.06] p-5">
          <span className="label text-white/50">Now playing</span>
          <span className="display text-[clamp(2rem,8vw,3rem)]">
            Hamza <span className="mx-[0.12em] text-white/40 italic">v</span> <span className="text-orange-400">Bilal</span>
          </span>
          <span className="text-sm text-white/60">4 minute halves · Hamza is on 3 wins in a row 🔥</span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="label mr-1 text-white/50">Next up</span>
          {["Ali", "Usman", "Saad"].map((n, i) => (
            <span key={n} className="flex items-center gap-2 rounded-full bg-white/10 py-1 pr-3 pl-1 text-sm font-bold">
              <span className="grid size-6 place-items-center rounded-full bg-white/15 text-xs">{i + 1}</span>
              {n}
            </span>
          ))}
        </div>

        <ol className="flex flex-col divide-y divide-white/10 rounded-3xl bg-white/[0.06] px-4">
          {table.map((r, i) => (
            <li key={r.name} className="flex items-center gap-3 py-3 text-sm">
              <span className={`w-4 font-black ${i === 0 ? "text-amber-400" : "text-white/50"}`}>{i + 1}</span>
              <span className="flex-1 font-bold">{r.name}</span>
              {r.change && <span className={`font-bold ${r.change.startsWith("+") ? "text-green-400" : "text-red-400"}`}>{r.change}</span>}
              <span className="text-white/50 tabular-nums">{r.record}</span>
              <span className="w-12 text-right font-black tabular-nums">{r.rating}</span>
            </li>
          ))}
        </ol>
      </div>

      {/* Floating cards: a result coming in and a badge. */}
      <div className="absolute -top-5 right-3 flex items-center gap-2 rounded-2xl bg-surface px-4 py-2.5 text-sm text-foreground shadow-xl sm:-right-4 lg:-top-7 lg:rotate-[-3deg]">
        <span className="label text-accent">Full time</span>
        <span className="font-black tabular-nums">Hamza 3–1 Ali</span>
      </div>
      <div className="absolute -bottom-6 left-3 flex items-center gap-3 rounded-2xl bg-surface px-4 py-3 text-foreground shadow-xl sm:-left-6 lg:rotate-[-2deg]">
        <span className="grid size-9 place-items-center rounded-full bg-gold/15 text-gold">
          <Icon name="medal" size={18} />
        </span>
        <span className="flex flex-col leading-tight">
          <span className="text-xs text-muted">New badge</span>
          <span className="font-bold">Hat-trick</span>
        </span>
      </div>
    </div>
  );
}
