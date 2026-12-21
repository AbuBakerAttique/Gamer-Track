import type { Metadata } from "next";
import { Suspense } from "react";
import { Spinner } from "@/components/ui";
import ProfileScreen from "./profile-screen";

export const metadata: Metadata = { title: "Player", robots: { index: false } };

export default function Page() {
  return (
    <Suspense fallback={<Spinner />}>
      <ProfileScreen />
    </Suspense>
  );
}
