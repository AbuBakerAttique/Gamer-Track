import { Suspense } from "react";
import { Spinner } from "@/components/ui";
import Home from "./home";

export default function Page() {
  return (
    <Suspense fallback={<Spinner />}>
      <Home />
    </Suspense>
  );
}
