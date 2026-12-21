import type { Metadata } from "next";
import { Suspense } from "react";
import { Spinner } from "@/components/ui";
import InviteScreen from "./invite-page";

export const metadata: Metadata = { title: "Invite players" };

export default function Page() {
  return (
    <Suspense fallback={<Spinner />}>
      <InviteScreen />
    </Suspense>
  );
}
