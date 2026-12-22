import { Suspense } from "react";
import { Spinner } from "@/components/ui";
import Home from "./home";
import { PublicGlobalTable } from "./public-global";
import { PublicGroupList } from "./public-groups";

export default function Page() {
  return (
    <Suspense fallback={<Spinner />}>
      <Home
        publicGroups={
          <>
            <Suspense fallback={null}>
              <PublicGlobalTable />
            </Suspense>
            <Suspense fallback={null}>
              <PublicGroupList />
            </Suspense>
          </>
        }
      />
    </Suspense>
  );
}
