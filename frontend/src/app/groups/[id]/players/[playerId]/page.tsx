import { Suspense } from "react";
import { Spinner } from "@/components/ui";
import PlayerScreen from "./player-page";

export default function Page() {
  return (
    <Suspense fallback={<Spinner />}>
      <PlayerScreen />
    </Suspense>
  );
}
