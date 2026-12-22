import type { Metadata } from "next";
import { Suspense } from "react";
import { Spinner } from "@/components/ui";
import Friends from "./friends";

export const metadata: Metadata = { title: "Friends" };

export default function Page() {
  return (
    <Suspense fallback={<Spinner />}>
      <Friends />
    </Suspense>
  );
}
