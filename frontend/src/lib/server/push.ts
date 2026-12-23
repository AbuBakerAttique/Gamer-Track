// Sends queued push notifications (supabase/migrations/20261223220000_push_notifications.sql).
//
// The database queues a notification when something happens to a user. Any signed-in user's
// app calls /api/push after such an action; this takes the queue with the secret key and
// sends each notification to every phone the user turned notifications on for.
import { createClient } from "@supabase/supabase-js";
import webpush from "web-push";
import { siteUrl } from "../site";

export type PushConfig = { url: string; publishableKey: string; secretKey: string; vapidPublic: string; vapidPrivate: string };

export function pushConfig(): PushConfig | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const secretKey = process.env.SUPABASE_SECRET_KEY;
  const vapidPublic = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const vapidPrivate = process.env.VAPID_PRIVATE_KEY;
  return url && publishableKey && secretKey && vapidPublic && vapidPrivate ? { url, publishableKey, secretKey, vapidPublic, vapidPrivate } : null;
}

/** Who sends: the site's https address (push services refuse http, so local testing uses a stand-in). */
const vapidSubject = () => (siteUrl().startsWith("https://") ? siteUrl() : "https://example.com");

type Queued = {
  title: string;
  body: string;
  url: string;
  tag: string;
  subscriptions: { endpoint: string; p256dh: string; auth: string }[];
};

export type Sender = (subscription: webpush.PushSubscription, payload: string) => Promise<unknown>;

/** Checks the caller is signed in, then sends everything queued. Returns how many were sent. */
export async function flushPush(config: PushConfig, accessToken: string, send?: Sender): Promise<{ sent: number; gone: number }> {
  const options = { auth: { persistSession: false, autoRefreshToken: false } };
  const asUser = createClient(config.url, config.publishableKey, options);
  const { data: who, error } = await asUser.auth.getUser(accessToken);
  if (error || !who.user) throw new Error("unauthorized");

  const server = createClient(config.url, config.secretKey, options);
  const taken = await server.rpc("push_take");
  if (taken.error) throw taken.error;
  const queue = (taken.data ?? []) as Queued[];
  if (!queue.length) return { sent: 0, gone: 0 };

  const deliver: Sender =
    send ??
    ((subscription, payload) =>
      webpush.sendNotification(subscription, payload, {
        TTL: 60 * 60,
        urgency: "high",
        vapidDetails: { subject: vapidSubject(), publicKey: config.vapidPublic, privateKey: config.vapidPrivate },
      }));

  const gone: string[] = [];
  let sent = 0;
  await Promise.all(
    queue.flatMap((n) =>
      n.subscriptions.map(async (s) => {
        const payload = JSON.stringify({ title: n.title, body: n.body, url: n.url, tag: n.tag });
        try {
          await deliver({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload);
          sent++;
        } catch (e) {
          const status = (e as { statusCode?: number }).statusCode;
          // 404/410: the phone turned notifications off or the browser dropped them.
          if (status === 404 || status === 410) gone.push(s.endpoint);
          else console.error("push failed", status ?? e);
        }
      }),
    ),
  );
  if (gone.length) await server.rpc("push_forget", { endpoints: gone });
  return { sent, gone: gone.length };
}
