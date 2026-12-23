import type { Metadata } from "next";
import { Suspense } from "react";
import { Spinner } from "@/components/ui";
import Reset from "./reset";

export const metadata: Metadata = { title: "New password", robots: { index: false } };

export default function Page() {
  return (
    <Suspense fallback={<Spinner />}>
      <Reset />
    </Suspense>
  );
}
