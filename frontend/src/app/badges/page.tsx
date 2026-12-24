import type { Metadata } from "next";
import Link from "next/link";
import { BadgeCard } from "@/components/badge-card";
import { Screen, TopBar } from "@/components/ui";
import { BADGES, TITLES } from "@/lib/game/badge-info";

export const metadata: Metadata = { title: "Badges", description: "Every GameNight badge and title, and how to earn each one." };

/** Every badge and title, for anyone. Who in a group has each one is on that group's Badges tab. */
export default function Badges() {
  return (
    <Screen wide>
      <TopBar back="/?all=1" title="Badges" />
      <h1 className="display text-4xl">Badges</h1>
      <p className="-mt-3 text-muted">
        {BADGES.length} badges and {TITLES.length} titles. The app gives them out by itself after every match, in each group, guests included. They give no
        rating points. To see who has each one, open a group&apos;s Badges tab.
      </p>

      <nav className="flex flex-wrap gap-2" aria-label="On this page">
        <a href="#badges" className="tag min-h-9 px-3">
          Badges · {BADGES.length}
        </a>
        <a href="#titles" className="tag min-h-9 px-3">
          Titles · {TITLES.length}
        </a>
        <Link href="/rules#streaks" className="tag min-h-9 px-3">
          How points work
        </Link>
      </nav>

      <section id="badges" className="flex scroll-mt-4 flex-col gap-4">
        <h2 className="display text-3xl">Every badge</h2>
        <p className="-mt-2 text-sm text-muted">Once earned, a badge is kept for good. Football matches only, 1v1 and 2v2.</p>
        <ul className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          {BADGES.map((b) => (
            <BadgeCard key={b.name} {...b} earned />
          ))}
        </ul>
      </section>

      <section id="titles" className="flex scroll-mt-4 flex-col gap-4">
        <h2 className="display mt-4 text-3xl">Titles</h2>
        <p className="-mt-2 text-sm text-muted">
          A title has one holder at a time (1v1 and 2v2 separately) and changes hands during the month. Nobody gives titles out by hand, not even an admin.
        </p>
        <ul className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          {TITLES.map((t) => (
            <BadgeCard key={t.name} {...t} earned />
          ))}
        </ul>
      </section>
    </Screen>
  );
}
