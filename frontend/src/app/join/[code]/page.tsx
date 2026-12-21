import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { Spinner } from "@/components/ui";
import { APP_NAME } from "@/lib/brand";
import { publicClient, supabaseConfigured } from "@/lib/supabase";
import JoinFlow from "./join-flow";

/** Rendered on the server, so a shared link shows the group's name in WhatsApp. */
export async function generateMetadata({ params }: PageProps<"/join/[code]">): Promise<Metadata> {
  const { code } = await params;
  const fallback: Metadata = { title: "Invite", description: `Join a group on ${APP_NAME}.`, robots: { index: false } };
  if (!supabaseConfigured) return fallback;
  const { data } = await publicClient().rpc("invite_preview", { code });
  if (!data) return { ...fallback, title: "This invite link no longer works" };
  const title = `Join ${data.name} on ${APP_NAME}`;
  const description = `${data.members} players · who plays next, the scores and the table.`;
  return { title: { absolute: title }, description, openGraph: { title, description, type: "website" }, robots: { index: false } };
}

/** Marks the route as rendered per request, so the metadata is read for each link. */
async function PerRequest() {
  await connection();
  return null;
}

export default function Page() {
  return (
    <Suspense fallback={<Spinner />}>
      <PerRequest />
      <JoinFlow />
    </Suspense>
  );
}
