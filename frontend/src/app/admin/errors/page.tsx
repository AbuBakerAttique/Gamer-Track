import type { Metadata } from "next";
import { Suspense } from "react";
import { Spinner } from "@/components/ui";
import Problems from "./problems";

export const metadata: Metadata = { title: "Problems", robots: { index: false } };

export default function Page() {
  return (
    <Suspense fallback={<Spinner />}>
      <Problems />
    </Suspense>
  );
}
