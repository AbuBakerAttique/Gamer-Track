import { Suspense } from "react";
import { Spinner } from "@/components/ui";
import YearScreen from "./year-screen";

export default function Page() {
  return (
    <Suspense fallback={<Spinner />}>
      <YearScreen />
    </Suspense>
  );
}
