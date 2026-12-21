import type { Metadata } from "next";
import { Suspense } from "react";
import { Spinner } from "@/components/ui";
import Welcome from "./welcome";

export const metadata: Metadata = { title: "Pick your name" };

export default function Page() {
  return (
    <Suspense fallback={<Spinner />}>
      <Welcome />
    </Suspense>
  );
}
