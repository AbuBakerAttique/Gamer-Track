"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { DataError } from "./data";
import type { GroupData, GroupView, Profile } from "./game/types";
import { groupView, withFirstNames } from "./game/views";
import { loadOffline, offline, saveOffline } from "./offline-store";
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
  /** When the shown data was saved, while showing saved data offline; null when it is live. */
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const shown = useRef(false);
  const loading = useRef(false);
  const again = useRef(false);

  /** Puts the last saved copy on screen; false when there is none. */
  const showSaved = useCallback(() => {
    if (!userId) return false;
    const saved = loadOffline<{ data: GroupData; profiles: [string, Profile][] }>(userId, `group:${groupId}`);
    if (!saved) return false;
    const map = new Map(saved.value.profiles);
    const named = withFirstNames(saved.value.data, map);
    setData(named);
    setProfiles(map);
    setView(groupView(named, userId, map, new Date().toISOString()));
    setSavedAt(saved.savedAt);
    shown.current = true;
    return true;
  }, [groupId, userId]);

  const reload = useCallback(async () => {
    if (!userId) return;
    // One load at a time; a change during a load triggers one more.
    if (loading.current) {
      again.current = true;
      return;
    }
    loading.current = true;
    try {
      // Known to be offline: show the saved copy now rather than after Supabase's retries fail.
      if (offline() && !shown.current && showSaved()) return;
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
        const named = withFirstNames(d, profiles);
        setData(named);
        setProfiles(profiles);
        setView(groupView(named, userId, profiles, new Date().toISOString()));
        setMissing(false);
        setError(null);
        setSavedAt(null);
        shown.current = true;
        saveOffline(userId, `group:${groupId}`, { data: d, profiles: [...profiles] });
      } while (again.current);
    } catch (e) {
      // No connection and nothing on screen yet: the last saved copy, marked as such.
      if (!(offline() && !shown.current && showSaved())) setError(e instanceof DataError ? e : new DataError((e as Error).message, 500));
    } finally {
      loading.current = false;
    }
  }, [groupId, userId, showSaved]);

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
    // Back online: live data again.
    window.addEventListener("online", reload);
    return () => {
      document.removeEventListener("visibilitychange", onFocus);
      window.removeEventListener("online", reload);
      supabase().removeChannel(channel);
    };
  }, [groupId, userId, reload]);

  return { view, data, profiles, error, missing, savedAt, reload };
}
