"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { DataError } from "./data";
import type { GroupData, GroupView, Profile } from "./game/types";
import { groupView } from "./game/views";
import { db, supabase } from "./supabase";

/**
 * Loads a group and works out its tables and queue in the browser. Reloads when the
 * database says the group changed (a `changed` broadcast on the private channel
 * `group:<id>`, which only the group's members can receive), so a second phone updates
 * without a reload.
 */
export function useGroup(groupId: string, userId: string | null) {
  const [view, setView] = useState<GroupView | null>(null);
  const [data, setData] = useState<GroupData | null>(null);
  const [profiles, setProfiles] = useState<Map<string, Profile>>(new Map());
  const [error, setError] = useState<DataError | null>(null);
  const [missing, setMissing] = useState(false);
  const loading = useRef(false);
  const again = useRef(false);

  const reload = useCallback(async () => {
    if (!userId) return;
    // One load at a time; a change during a load triggers one more.
    if (loading.current) {
      again.current = true;
      return;
    }
    loading.current = true;
    try {
      do {
        again.current = false;
        const d = await db().group(groupId, userId);
        if (!d || !d.players.some((p) => p.userId === userId && !p.removedAt)) {
          setMissing(true);
          setView(null);
          setData(null);
          break;
        }
        const ids = [...new Set([...d.players.flatMap((p) => (p.userId ? [p.userId] : [])), ...d.joinRequests.map((r) => r.userId)])];
        const profiles = await db().profiles(ids);
        setData(d);
        setProfiles(profiles);
        setView(groupView(d, userId, profiles, new Date().toISOString()));
        setMissing(false);
        setError(null);
      } while (again.current);
    } catch (e) {
      setError(e instanceof DataError ? e : new DataError((e as Error).message, 500));
    } finally {
      loading.current = false;
    }
  }, [groupId, userId]);

  useEffect(() => {
    if (!userId) return;
    // Loading state is set by the fetch callbacks, not here.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    reload();
    const channel = supabase()
      .channel(`group:${groupId}`, { config: { private: true } })
      .on("broadcast", { event: "changed" }, () => reload())
      .subscribe((status) => {
        // After a dropped connection comes back, catch up on anything missed.
        if (status === "SUBSCRIBED") reload();
      });
    const onFocus = () => document.visibilityState === "visible" && reload();
    document.addEventListener("visibilitychange", onFocus);
    return () => {
      document.removeEventListener("visibilitychange", onFocus);
      supabase().removeChannel(channel);
    };
  }, [groupId, userId, reload]);

  return { view, data, profiles, error, missing, reload };
}
