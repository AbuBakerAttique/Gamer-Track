// GameNight service worker:
// - opens instantly and works offline: the app's files are saved once (their names change with
//   every build), and each page is saved when it loads, for when there is no connection;
// - a new version takes over by itself, with no banner. The open page is not reloaded: build files
//   keep their names per build and pages are fetched network first, so nobody is interrupted mid-game;
//   the next page they open is the new version;
// - shows push notifications and opens the app when one is tapped.

// Raise VERSION whenever this file or offline.html changes: the caches of the old version are
// deleted once the new one takes over.
const VERSION = 5;
const STATIC_CACHE = `gamenight-static-v${VERSION}`;
const PAGE_CACHE = `gamenight-pages-v${VERSION}`;
const OFFLINE_URL = "/offline.html";
const PRECACHE = [OFFLINE_URL, "/icon.svg", "/icon-192.png"];
// Saved pages and page data are capped so the cache can't grow without end.
const MAX_PAGES = 80;

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(STATIC_CACHE);
      // "reload" skips the browser's HTTP cache, so the saved copies are the current ones.
      await cache.addAll(PRECACHE.map((url) => new Request(url, { cache: "reload" })));
      // An update takes over at once, without waiting for every open tab to close.
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) {
        if (name.startsWith("gamenight-") && name !== STATIC_CACHE && name !== PAGE_CACHE) await caches.delete(name);
      }
      await self.clients.claim();
    })(),
  );
});

// Pages still running the old banner (before version 3) send this when Reload is tapped.
self.addEventListener("message", (event) => {
  if (event.data?.type === "SKIP_WAITING") self.skipWaiting();
});

/** Hashed build files, fonts, icons and game pictures: they never change under the same name. */
const isStatic = (url) =>
  url.pathname.startsWith("/_next/static/") ||
  url.pathname.startsWith("/games/") ||
  /^\/(icon[\w-]*\.(png|svg)|badge-96\.png|apple-icon\.png)$/.test(url.pathname);

/** Pages that must always come fresh: sign-in links carry one-time codes. */
const neverSaved = (url) => url.pathname.startsWith("/api/") || url.pathname.startsWith("/auth/") || url.pathname === "/sw.js";

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || neverSaved(url)) return;

  if (request.mode === "navigate") {
    event.respondWith(page(event));
  } else if (url.searchParams.has("_rsc")) {
    // Next.js page data. A page opened directly is only a shell that fetches this to finish
    // (partial prerendering), so without it a saved page would load forever offline. It's the
    // same for everyone: the server can't tell who is signed in (the session is in the browser).
    event.respondWith(pageData(event));
  } else if (isStatic(url)) {
    event.respondWith(staticFile(request));
  }
  // Anything else (data from Supabase, the share API) goes to the network as usual.
});

/** Saves a fresh response for later, dropping the oldest entries past MAX_PAGES. */
function save(event, cache, response) {
  if (!response.ok || response.type !== "basic") return;
  event.waitUntil(
    (async () => {
      await cache.put(event.request, response.clone());
      const keys = await cache.keys();
      for (const old of keys.slice(0, Math.max(0, keys.length - MAX_PAGES))) await cache.delete(old);
    })(),
  );
}

/** Network first, so a new version of the site shows at once; the saved copy when offline. */
async function page(event) {
  const { request } = event;
  const cache = await caches.open(PAGE_CACHE);
  try {
    const response = await fetch(request);
    save(event, cache, response);
    return response;
  } catch {
    // The same page saved earlier; a group page saved with another ?tab= is the same app shell.
    const saved = (await cache.match(request)) ?? (await cache.match(request, { ignoreSearch: true }));
    if (saved) return saved;
    return (await caches.match(OFFLINE_URL)) ?? Response.error();
  }
}

/** Next.js page data, network first. Offline, the saved copy for this URL, whatever headers it was asked with. */
async function pageData(event) {
  const { request } = event;
  const cache = await caches.open(PAGE_CACHE);
  try {
    const response = await fetch(request);
    save(event, cache, response);
    return response;
  } catch {
    return (await cache.match(request)) ?? (await cache.match(request, { ignoreVary: true })) ?? Response.error();
  }
}

/** Saved once and served from the cache from then on. */
async function staticFile(request) {
  const cache = await caches.open(STATIC_CACHE);
  const saved = await cache.match(request);
  if (saved) return saved;
  const response = await fetch(request);
  if (response.ok && response.type === "basic") await cache.put(request, response.clone()).catch(() => {});
  return response;
}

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
