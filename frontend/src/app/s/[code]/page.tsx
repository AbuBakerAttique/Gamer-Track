import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";
import { Icon, Screen, Spinner } from "@/components/ui";
import { APP_NAME } from "@/lib/brand";
import { cardSummary } from "@/lib/game/cards";
import { sharedCard } from "@/lib/public-data";

const IMAGE = { width: 1200, height: 630 };
const STORY = { width: 1080, height: 1920 };
const sizeOf = (kind: string) => (kind === "player" || kind === "rank" ? STORY : IMAGE);

/** Rendered on the server, so a shared card shows as a picture in WhatsApp. */
export async function generateMetadata({ params }: PageProps<"/s/[code]">): Promise<Metadata> {
  const { code } = await params;
  const shared = await sharedCard(code);
  if (!shared) return { title: "Card not found", robots: { index: false } };
  const title = cardSummary(shared);
  const description = `${shared.groupName} on ${APP_NAME}: who plays next, the scores and the table.`;
  const image = { url: `/s/${code}/image`, ...sizeOf(shared.kind), alt: title };
  return {
    title: { absolute: title },
    description,
    openGraph: { title, description, type: "website", images: [image] },
    twitter: { card: "summary_large_image", title, description, images: [image] },
    robots: { index: false },
  };
}

export default function Page({ params }: PageProps<"/s/[code]">) {
  return (
    <Suspense fallback={<Spinner />}>
      <Shared params={params} />
    </Suspense>
  );
}

/** What a visitor sees: the card and nothing else of the group. */
async function Shared({ params }: { params: PageProps<"/s/[code]">["params"] }) {
  const { code } = await params;
  const shared = await sharedCard(code);
  if (!shared) {
    return (
      <Screen className="justify-center">
        <h1 className="display text-4xl">This card no longer exists</h1>
        <p className="text-muted">The match may have been deleted, or the group was.</p>
        <Link href="/" className="btn">
          {APP_NAME}
        </Link>
      </Screen>
    );
  }
  const summary = cardSummary(shared);
  const card = shared.card;
  const lines = card.kind === "result" || card.kind === "recap" ? card.callouts : [];
  const story = card.kind === "player" || card.kind === "rank";
  return (
    <Screen>
      <header className="flex items-center gap-2 pt-2 text-sm font-bold">
        <Image src="/icon.svg" alt="" width={24} height={24} />
        {APP_NAME}
      </header>
      <h1 className="display text-3xl">{summary}</h1>
      <Image src={`/s/${code}/image`} alt={summary} {...sizeOf(shared.kind)} unoptimized priority className={`h-auto rounded-[20px] ${story ? "mx-auto w-3/4" : "w-full"}`} />
      {lines.length > 0 && (
        <ul className="flex flex-col gap-1 text-sm">
          {lines.map((line, i) => (
            <li key={i} className="flex gap-2">
              <span className="text-accent">•</span>
              {line}
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-col gap-3">
        {shared.groupId ? (
          <Link href={`/groups/${shared.groupId}`} className="btn-primary">
            Open {shared.groupName}
            <Icon name="arrow" />
          </Link>
        ) : (
          card.kind !== "result" &&
          card.kind !== "recap" &&
          card.kind !== "season" &&
          card.kind !== "year" && (
            <Link href={`/u/${card.username}`} className="btn-primary">
              See @{card.username}
              <Icon name="arrow" />
            </Link>
          )
        )}
        {shared.publicPage && (
          <Link href={`/p/${shared.groupId}`} className="btn">
            See the table
          </Link>
        )}
        <a href={`/s/${code}/image`} download={`${APP_NAME}-${code}.png`} className="btn">
          <Icon name="download" size={18} />
          Save image
        </a>
      </div>
      <p className="text-center text-xs text-muted">
        {shared.groupId ? "Opening the group needs an account in it." : "Global profiles are for signed-in players."} <Link href="/" className="underline">Run your own game night</Link>
      </p>
    </Screen>
  );
}
