"use client";

import Link from "next/link";
import { Icon } from "@/components/ui";
import { offerReview } from "@/lib/game/year";
import { useGroupContext } from "../context";

/** December and January: a way into the group's year in review, once the year had a match. */
export function YearCard() {
  const { view, data } = useGroupContext();
  const year = offerReview(data, new Date().toISOString());
  if (!year) return null;
  return (
    <Link href={`/groups/${view.id}/year?year=${year}`} className="card flex items-center gap-4 p-4 transition active:scale-[0.99]">
      <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-accent text-2xl" aria-hidden>
        🎆
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="font-bold">Your {year} in review</span>
        <span className="text-sm text-muted">Awards, the rivalry of the year and everyone&apos;s year</span>
      </span>
      <Icon name="arrow" className="shrink-0 text-muted" />
    </Link>
  );
}
