"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { Icon, useAction } from "@/components/ui";
import {
  currentSubscription,
  disablePush,
  enablePush,
  isInstalled,
  isIos,
  pushConfigured,
  pushSupported,
  registerServiceWorker,
  resyncPush,
} from "@/lib/push";

type InstallPrompt = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

// Chrome and Edge offer installing through an event that fires once, early, on any page:
// kept here so the button on the home page can use it later.
let installPrompt: InstallPrompt | null = null;
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/** In the layout: registers the service worker and keeps the install offer for later. */
export function PwaBoot() {
  useEffect(() => {
    void registerServiceWorker();
    const offer = (e: Event) => {
      e.preventDefault();
      installPrompt = e as InstallPrompt;
      changed();
    };
    const installed = () => {
      installPrompt = null;
      changed();
    };
    window.addEventListener("beforeinstallprompt", offer);
    window.addEventListener("appinstalled", installed);
    return () => {
      window.removeEventListener("beforeinstallprompt", offer);
      window.removeEventListener("appinstalled", installed);
    };
  }, []);
  return null;
}

const DISMISSED = "gamenight-setup-dismissed";
type Push = "loading" | "unsupported" | "needsInstall" | "off" | "on" | "blocked";

/** Home page card: install the app, and turn on notifications for this phone. */
export function AppSetup() {
  const prompt = useSyncExternalStore(subscribe, () => installPrompt, () => null);
  const [installed, setInstalled] = useState(true);
  const [ios, setIos] = useState(false);
  const [push, setPush] = useState<Push>("loading");
  const [dismissed, setDismissed] = useState(true);
  const action = useAction();

  useEffect(() => {
    const standalone = isInstalled();
    const apple = isIos();
    // Browser-only facts, read after the first render so server and browser markup match.
    /* eslint-disable react-hooks/set-state-in-effect */
    setInstalled(standalone);
    setIos(apple);
    setDismissed(localStorage.getItem(DISMISSED) === "1");
    /* eslint-enable react-hooks/set-state-in-effect */
    void (async () => {
      if (!pushConfigured || !pushSupported()) return setPush(apple && !standalone ? "needsInstall" : "unsupported");
      if (Notification.permission === "denied") return setPush("blocked");
      const subscription = Notification.permission === "granted" ? await currentSubscription() : null;
      if (subscription) void resyncPush();
      setPush(subscription ? "on" : "off");
    })();
  }, []);

  const showInstall = !installed && (prompt !== null || ios);
  const showPush = push === "off" || push === "needsInstall" || push === "blocked";
  if (push === "loading" || (!showInstall && !showPush) || dismissed) return <PushOn on={push === "on"} onOff={() => setPush("off")} />;

  const turnOn = () =>
    action.run(async () => {
      setPush((await enablePush()) === "on" ? "on" : "blocked");
    });

  return (
    <section className="card flex flex-col gap-4" aria-label="Get the app">
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-accent/10 text-accent">
          <Icon name="bell" />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h2 className="font-bold">Get GameNight on your phone</h2>
          <p className="text-sm text-muted">Open it like an app, and get told about friend requests, challenges and scores to confirm, even when it is closed.</p>
        </div>
      </div>

      {showInstall &&
        (prompt ? (
          <button
            className="btn-primary"
            onClick={() =>
              action.run(async () => {
                await prompt.prompt();
                const { outcome } = await prompt.userChoice;
                if (outcome === "accepted") setInstalled(true);
                installPrompt = null;
                changed();
              })
            }
          >
            <Icon name="plus" />
            Install the app
          </button>
        ) : (
          <ol className="flex flex-col gap-2 rounded-2xl bg-raised p-3 text-sm">
            <li>
              <b>1.</b> Tap the <b>Share</b> button <ShareGlyph /> in Safari
            </li>
            <li>
              <b>2.</b> Choose <b>Add to Home Screen</b>
            </li>
            <li>
              <b>3.</b> Open GameNight from your home screen{push === "needsInstall" ? " and turn on notifications there" : ""}
            </li>
          </ol>
        ))}

      {push === "off" && (
        <button className={showInstall && prompt ? "btn" : "btn-primary"} disabled={action.busy} onClick={turnOn}>
          <Icon name="bell" size={18} />
          Turn on notifications
        </button>
      )}
      {push === "blocked" && <p className="text-sm text-muted">Notifications are blocked for this site. Allow them in your browser&apos;s site settings, then come back.</p>}
      {action.error && <p className="text-sm text-danger">{action.error}</p>}

      <button
        className="btn-quiet self-center text-sm"
        onClick={() => {
          localStorage.setItem(DISMISSED, "1");
          setDismissed(true);
        }}
      >
        Not now
      </button>
    </section>
  );
}

/** Once on: a quiet line to turn notifications off on this phone. */
function PushOn({ on, onOff }: { on: boolean; onOff: () => void }) {
  const action = useAction();
  if (!on) return null;
  return (
    <p className="flex flex-wrap items-center justify-center gap-x-2 text-center text-sm text-muted">
      <Icon name="bell" size={14} />
      Notifications are on for this phone.
      <button className="font-bold text-accent underline" disabled={action.busy} onClick={() => action.run(async () => (await disablePush(), onOff()))}>
        Turn off
      </button>
    </p>
  );
}

function ShareGlyph() {
  return (
    <svg width="14" height="16" viewBox="0 0 14 18" fill="none" stroke="currentColor" strokeWidth="1.6" className="inline align-[-2px]" aria-label="Share">
      <path d="M7 1v11M3.5 4.5 7 1l3.5 3.5M4 8H2v9h10V8h-2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
