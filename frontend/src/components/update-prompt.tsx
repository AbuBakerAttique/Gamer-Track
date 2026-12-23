"use client";

import { useEffect, useState } from "react";
import { Icon } from "./ui";

/**
 * "A new version of GameNight is ready": shown when an updated service worker (public/sw.js) has
 * installed and is waiting. It only takes over when the player taps Reload, so the app never
 * changes under someone in the middle of entering a result.
 */
export function UpdatePrompt() {
  const [waiting, setWaiting] = useState<ServiceWorker | null>(null);

  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    let registration: ServiceWorkerRegistration | undefined;
    // Only an update counts: the very first install has no page controller yet.
    const offer = (worker: ServiceWorker | null) => worker && navigator.serviceWorker.controller && setWaiting(worker);
    const track = (worker: ServiceWorker | null) =>
      worker?.addEventListener("statechange", () => {
        if (worker.state === "installed") offer(worker);
      });
    const onUpdateFound = () => track(registration?.installing ?? null);
    // Look for a new version when the app comes back to the front.
    const check = () => document.visibilityState === "visible" && registration?.update().catch(() => {});

    // "ready", not getRegistration(): on a first visit the worker is still being registered.
    let live = true;
    void navigator.serviceWorker.ready.then((r) => {
      if (!live) return;
      registration = r;
      offer(r.waiting);
      track(r.installing);
      r.addEventListener("updatefound", onUpdateFound);
    });
    document.addEventListener("visibilitychange", check);
    return () => {
      live = false;
      registration?.removeEventListener("updatefound", onUpdateFound);
      document.removeEventListener("visibilitychange", check);
    };
  }, []);

  if (!waiting) return null;

  const reload = () => {
    // Reload once the new version is in charge.
    navigator.serviceWorker.addEventListener("controllerchange", () => location.reload(), { once: true });
    waiting.postMessage({ type: "SKIP_WAITING" });
  };

  return (
    <div
      role="status"
      className="fixed inset-x-0 top-0 z-50 mx-auto flex w-full max-w-md items-center gap-3 px-3 pt-[max(0.75rem,env(safe-area-inset-top))]"
    >
      <div className="flex w-full items-center gap-3 rounded-full bg-foreground py-2 pr-2 pl-4 text-sm text-white shadow-lg">
        <span className="flex-1 font-semibold">A new version of GameNight is ready</span>
        <button className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-accent px-4 font-bold" onClick={reload}>
          <Icon name="arrow" size={16} />
          Reload
        </button>
      </div>
    </div>
  );
}
