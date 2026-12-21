import type { Metadata } from "next";
import { Suspense } from "react";
import { Spinner } from "@/components/ui";
import GlobalScreen from "./global-screen";

export const metadata: Metadata = { title: "Global" };

export default function Page() {
  return (
    <Suspense fallback={<Spinner />}>
      <GlobalScreen />
    </Suspense>
  );
}
