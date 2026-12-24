import type { Metadata } from "next";
import Link from "next/link";
import { Screen, TopBar } from "@/components/ui";
import { BADGES, TITLES } from "@/lib/game/badge-info";
import { BadgeLists } from "./badge-lists";

export const metadata: Metadata = { title: "Badges", description: "Every GameNight badge and title, and how to earn each one." };

/** Every badge and title, for anyone. Who in a group has each one is on that group's Badges tab. */
export default function Badges() {
  return (
    <Screen wide>
      <TopBar back="/?all=1" title="Badges" />
      <h1 className="display text-4xl">Badges</h1>
      <p className="-mt-3 text-muted">
        {BADGES.length} badges and {TITLES.length} titles. The app gives them out by itself after every match, in each group, guests included. They give no
        rating points. Signed in, the ones you have won are lit and the rest are blurred. To see who else has each one, open a group&apos;s Badges tab.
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

      <BadgeLists />
    </Screen>
  );
}
