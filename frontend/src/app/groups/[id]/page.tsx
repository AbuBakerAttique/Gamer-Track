import { Suspense } from "react";
import { Spinner } from "@/components/ui";
import GroupScreen from "./group-screen";

export default function Page() {
  return (
    <Suspense fallback={<Spinner />}>
      <GroupScreen />
    </Suspense>
  );
}
