"use client";

import { useCallback, useEffect, useState } from "react";
import { useAuth } from "./auth";
import type { Challenge, GlobalData, MyGlobal } from "./game/global";
import { loadOffline, offline, saveOffline } from "./offline-store";
import { db } from "./supabase";

type GlobalSaved = { me: MyGlobal; data: GlobalData; challenges: Challenge[]; blocks: string[] };

/** The caller's global profile, challenges and blocks, and the global table's data. Reloads when the tab comes back into view. */
export function useGlobal(enabled: boolean) {
  const [me, setMe] = useState<MyGlobal | null>(null);
  const [data, setData] = useState<GlobalData | null>(null);
  const [challenges, setChallenges] = useState<Challenge[]>([]);
  const [blocks, setBlocks] = useState<string[]>([]);
  const [error, setError] = useState("");
  /** When the shown data was saved, while showing saved data offline; null when it is live. */
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const { userId } = useAuth();

  const reload = useCallback(async () => {
    const showSaved = () => {
      const saved = userId ? loadOffline<GlobalSaved>(userId, "global") : null;
      if (!saved) return false;
      setMe(saved.value.me);
      setData(saved.value.data);
      setChallenges(saved.value.challenges);
      setBlocks(saved.value.blocks);
      setSavedAt(saved.savedAt);
      return true;
    };
    // Known to be offline: the saved copy now, rather than after Supabase's retries fail.
    if (offline() && showSaved()) return;
    try {
      const [m, d, c, b] = await Promise.all([db().myGlobal(), db().globalData(), db().myChallenges(), db().myBlocks()]);
      setMe(m);
      setData(d);
      setChallenges(c);
      setBlocks(b);
      setError("");
      setSavedAt(null);
      if (userId) saveOffline<GlobalSaved>(userId, "global", { me: m, data: d, challenges: c, blocks: b });
    } catch (e) {
      if (!(offline() && showSaved())) setError((e as Error).message);
    }
  }, [userId]);

  useEffect(() => {
    if (!enabled) return;
    // Loading state is set by the fetch callbacks, not here.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    reload();
    const onFocus = () => document.visibilityState === "visible" && reload();
    document.addEventListener("visibilitychange", onFocus);
    window.addEventListener("online", reload);
    return () => {
      document.removeEventListener("visibilitychange", onFocus);
      window.removeEventListener("online", reload);
    };
  }, [enabled, reload]);

  return { me, data, challenges, blocks, error, savedAt, reload };
}
