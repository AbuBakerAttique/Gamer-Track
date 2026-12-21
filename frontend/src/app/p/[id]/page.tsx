import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { Screen, Spinner } from "@/components/ui";
import { APP_NAME } from "@/lib/brand";
import { monthName, shortDate } from "@/lib/format";
import { publicGroupData } from "@/lib/game/cards";
import { sizeOf } from "@/lib/game/rankings";
import { Stats } from "@/lib/game/views";
import { publicGroup } from "@/lib/public-data";
import { PublicTables } from "./public-tables";

export async function generateMetadata({ params }: PageProps<"/p/[id]">): Promise<Metadata> {
  const { id } = await params;
  const pub = await publicGroup(id);
  if (!pub) return { title: "Not a public group", robots: { index: false } };
  const title = `${pub.name}: table and results`;
  const description = `${pub.name} on ${APP_NAME}. Ratings, Goal Points and every result.`;
  return { title, description, openGraph: { title, description, type: "website" } };
}

export default function Page({ params }: PageProps<"/p/[id]">) {
  return (
    <Suspense fallback={<Spinner />}>
      <PublicGroup params={params} />
    </Suspense>
  );
}

/**
 * A group's public page. Read on every request, so a member withdrawing their agreement
 * hides it at once. Shows usernames and results only; guests are numbered, never named.
 */
async function PublicGroup({ params }: { params: PageProps<"/p/[id]">["params"] }) {
  await connection();
  const { id } = await params;
  const pub = await publicGroup(id);
  if (!pub) {
    return (
      <Screen className="justify-center">
        <h1 className="display text-4xl">Not a public group</h1>
        <p className="text-muted">This group has no public page, or it has been switched off.</p>
        <Link href="/" className="btn">
          {APP_NAME}
        </Link>
      </Screen>
    );
  }
  const data = publicGroupData(pub);
  const stats = new Stats(data, new Date().toISOString());
  const names = Object.fromEntries(data.players.map((p) => [p.id, p.name]));
  const side = (ids: string[]) => ids.map((pid) => names[pid] ?? "Someone").join(" & ");
  const recent = [...data.matches].reverse().slice(0, 20);

  return (
    <Screen>
      <header className="flex items-center gap-2 pt-2 text-sm font-bold">
        <Image src="/icon.svg" alt="" width={24} height={24} />
        <Link href="/">{APP_NAME}</Link>
        <span className="tag ml-auto">Public page</span>
      </header>
      <div className="flex flex-col gap-1">
        <h1 className="display text-5xl">{pub.name}</h1>
        <p className="text-sm text-muted">
          {stats.active.length} players · {data.matches.length} matches · usernames and results only
        </p>
      </div>

      <PublicTables
        tables={{ season: stats.tables(stats.season), allTime: stats.tables(null) }}
        names={names}
        seasonLabel={`${monthName(stats.season)} season`}
      />

      <section className="flex flex-col gap-2">
        <h2 className="label">Recent results</h2>
        {recent.length === 0 && <p className="text-sm text-muted">No matches yet.</p>}
        <ul className="flex flex-col gap-1">
          {recent.map((m) => (
            <li key={m.id} className="flex min-h-11 items-center gap-2 rounded-2xl bg-surface px-4 text-sm">
              <span className="w-12 shrink-0 text-xs text-muted">{shortDate(m.playedAt)}</span>
              <span className={`flex-1 truncate ${m.goalsA > m.goalsB ? "font-semibold" : "text-muted"}`}>{side(m.sideA)}</span>
              <span className="font-black tabular-nums">
                {m.goalsA}-{m.goalsB}
              </span>
              <span className={`flex-1 truncate text-right ${m.goalsB > m.goalsA ? "font-semibold" : "text-muted"}`}>{side(m.sideB)}</span>
              <span className="w-8 shrink-0 text-right text-xs text-muted">{sizeOf(m) === 2 ? "2v2" : "1v1"}</span>
            </li>
          ))}
        </ul>
      </section>

      <p className="text-center text-xs text-muted">
        Every member with an account agreed to this page. Guests are not named.{" "}
        <Link href="/" className="underline">
          Run your own game night
        </Link>
      </p>
    </Screen>
  );
}
