import type { Metadata } from "next";
import { Suspense } from "react";
import { Spinner } from "@/components/ui";
import NewGroup from "./new-group";

export const metadata: Metadata = { title: "New group" };

export default function Page() {
  return (
    <Suspense fallback={<Spinner />}>
      <NewGroup />
    </Suspense>
  );
}
