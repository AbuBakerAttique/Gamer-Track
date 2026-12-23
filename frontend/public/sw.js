// GameNight service worker: shows push notifications, opens the app when one is tapped, and shows
// an "offline" page instead of the browser's error page when a page can't load.
// Pages themselves are not saved, so a new version of the site is always used.

// Raise the number when offline.html changes, so phones fetch the new one.
const OFFLINE_CACHE = "gamenight-offline-v1";
const OFFLINE_URL = "/offline.html";

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(OFFLINE_CACHE);
      // "reload" skips the browser's HTTP cache, so the saved copy is the current one.
      await cache.addAll([new Request(OFFLINE_URL, { cache: "reload" }), new Request("/icon.svg", { cache: "reload" })]);
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      // Remove what older versions of this file saved.
      for (const name of await caches.keys()) if (name.startsWith("gamenight-") && name !== OFFLINE_CACHE) await caches.delete(name);
      await self.clients.claim();
    })(),
  );
});

// Page loads only: when the network fails, show the saved offline page. Everything else goes
// to the network as if there were no service worker.
self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.mode !== "navigate" || request.method !== "GET") return;
  event.respondWith(
    (async () => {
      try {
        return await fetch(request);
      } catch {
        const cache = await caches.open(OFFLINE_CACHE);
        return (await cache.match(OFFLINE_URL)) ?? Response.error();
      }
    })(),
  );
});

// The offline page's icon, when there is no network.
self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || url.origin !== self.location.origin || url.pathname !== "/icon.svg") return;
  event.respondWith(fetch(event.request).catch(async () => (await caches.match("/icon.svg")) ?? Response.error()));
});

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data ? event.data.text() : "" };
  }
  const title = data.title || "GameNight";
  event.waitUntil(
    self.registration.showNotification(title, {
      body: data.body || "",
      icon: "/icon-192.png",
      badge: "/badge-96.png",
      tag: data.tag || undefined,
      renotify: Boolean(data.tag),
      data: { url: data.url || "/" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || "/", self.location.origin).href;
  event.waitUntil(
    (async () => {
      const open = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const client of open) {
        if (new URL(client.url).origin === self.location.origin && "focus" in client) {
          await client.focus();
          if ("navigate" in client) await client.navigate(url).catch(() => {});
          return;
        }
      }
      await self.clients.openWindow(url);
    })(),
  );
});
