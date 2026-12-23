// Push notifications and installing the app, in the browser. The server side is
// src/lib/server/push.ts; the queue is in the database.
import { supabase } from "./supabase";

const VAPID_PUBLIC = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "";

export const pushConfigured = Boolean(VAPID_PUBLIC);

export const pushSupported = () =>
  typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

/** Opened from the home screen, not in a browser tab. */
export const isInstalled = () =>
  typeof window !== "undefined" &&
  (window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true);

/** iPhone or iPad, where installing is "Share → Add to Home Screen" and push needs it. */
export const isIos = () =>
  typeof navigator !== "undefined" && (/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));

export function registerServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) return Promise.resolve(null);
  return navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch(() => null);
}

export async function currentSubscription(): Promise<PushSubscription | null> {
  if (!pushSupported()) return null;
  const registration = await navigator.serviceWorker.getRegistration("/");
  return (await registration?.pushManager.getSubscription()) ?? null;
}

function keyBytes(base64: string): Uint8Array<ArrayBuffer> {
  const padded = (base64 + "=".repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(padded);
  const bytes = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

async function save(subscription: PushSubscription) {
  const json = subscription.toJSON();
  const { error } = await supabase().rpc("save_push_subscription", {
    endpoint: subscription.endpoint,
    p256dh: json.keys?.p256dh ?? "",
    auth: json.keys?.auth ?? "",
  });
  if (error) throw new Error(error.message);
}

/** Asks for permission and turns notifications on for this phone. */
export async function enablePush(): Promise<"on" | "denied"> {
  if (!pushSupported() || !pushConfigured) throw new Error("This browser can't show notifications.");
  const permission = await Notification.requestPermission();
  if (permission !== "granted") return "denied";
  const registration = (await registerServiceWorker()) ?? (await navigator.serviceWorker.ready);
  await navigator.serviceWorker.ready;
  const subscription =
    (await registration.pushManager.getSubscription()) ??
    (await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(VAPID_PUBLIC) }));
  await save(subscription);
  return "on";
}

/** Turns notifications off for this phone. */
export async function disablePush(): Promise<void> {
  const subscription = await currentSubscription();
  if (!subscription) return;
  await supabase().rpc("remove_push_subscription", { endpoint: subscription.endpoint });
  await subscription.unsubscribe().catch(() => {});
}

/** On sign-in, keeps this phone's subscription with whoever is signed in now. */
export async function resyncPush(): Promise<void> {
  if (typeof Notification === "undefined" || Notification.permission !== "granted") return;
  const subscription = await currentSubscription();
  if (subscription) await save(subscription).catch(() => {});
}

/** Sends whatever the last action queued. Fire and forget: a failure only delays nothing. */
export function sendQueuedPush(): void {
  if (!pushConfigured) return;
  void (async () => {
    const { data } = await supabase().auth.getSession();
    if (!data.session) return;
    await fetch("/api/push", { method: "POST", headers: { Authorization: `Bearer ${data.session.access_token}` } }).catch(() => {});
  })();
}
