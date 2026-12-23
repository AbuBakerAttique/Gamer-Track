import type { Metadata } from "next";
import { Suspense } from "react";
import { Spinner } from "@/components/ui";
import TvScreen from "./tv-screen";

export const metadata: Metadata = { title: "TV mode" };

export default function Page() {
  return (
    <Suspense fallback={<Spinner />}>
      <TvScreen />
    </Suspense>
  );
}
