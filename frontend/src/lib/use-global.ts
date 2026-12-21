"use client";

import { useCallback, useEffect, useState } from "react";
import type { Challenge, GlobalData, MyGlobal } from "./game/global";
import { db } from "./supabase";

/** The caller's global profile, challenges and blocks, and the global table's data. Reloads when the tab comes back into view. */
export function useGlobal(enabled: boolean) {
  const [me, setMe] = useState<MyGlobal | null>(null);
  const [data, setData] = useState<GlobalData | null>(null);
  const [challenges, setChallenges] = useState<Challenge[]>([]);
  const [blocks, setBlocks] = useState<string[]>([]);
  const [error, setError] = useState("");

  const reload = useCallback(async () => {
    try {
      const [m, d, c, b] = await Promise.all([db().myGlobal(), db().globalData(), db().myChallenges(), db().myBlocks()]);
      setMe(m);
      setData(d);
      setChallenges(c);
      setBlocks(b);
      setError("");
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    if (!enabled) return;
    // Loading state is set by the fetch callbacks, not here.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    reload();
    const onFocus = () => document.visibilityState === "visible" && reload();
    document.addEventListener("visibilitychange", onFocus);
    return () => document.removeEventListener("visibilitychange", onFocus);
  }, [enabled, reload]);

  return { me, data, challenges, blocks, error, reload };
}
