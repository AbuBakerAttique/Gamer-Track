"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { browserOutbox, flushOutbox, OUTBOX_CHANGED, outboxFor, type Outgoing } from "./outbox";
import { db } from "./supabase";

/**
 * This group's results waiting on the phone. Sends them when the group opens, when one is added,
 * and when the connection comes back; the group reloads once any got through.
 */
export function useOutbox(groupId: string, userId: string, reload: () => Promise<void>) {
  const [items, setItems] = useState<Outgoing[]>([]);
  const sending = useRef(false);

  const refresh = useCallback(async () => setItems(await outboxFor(browserOutbox, userId, groupId).catch(() => [])), [groupId, userId]);

  const send = useCallback(async () => {
    await refresh();
    if (sending.current || navigator.onLine === false) return;
    sending.current = true;
    try {
      const { sent } = await flushOutbox(browserOutbox, db(), userId, groupId);
      if (sent) await reload();
    } catch {
      // Nothing to show here: what is left stays in the list and goes next time.
    } finally {
      sending.current = false;
      await refresh();
    }
  }, [groupId, userId, reload, refresh]);

  useEffect(() => {
    const go = () => void send();
    go();
    window.addEventListener(OUTBOX_CHANGED, go);
    window.addEventListener("online", go);
    return () => {
      window.removeEventListener(OUTBOX_CHANGED, go);
      window.removeEventListener("online", go);
    };
  }, [send]);

  const dismiss = useCallback(
    async (id: string) => {
      await browserOutbox.remove(id);
      await refresh();
    },
    [refresh],
  );

  return { items, dismiss };
}
