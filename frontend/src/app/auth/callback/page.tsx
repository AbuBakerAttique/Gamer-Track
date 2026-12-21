import { Suspense } from "react";
import { Spinner } from "@/components/ui";
import Callback from "./callback";

export default function Page() {
  return (
    <Suspense fallback={<Spinner label="Signing you in" />}>
      <Callback />
    </Suspense>
  );
}
