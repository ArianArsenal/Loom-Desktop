// @ts-nocheck (a service worker template, filled in by the build)
// Loom's service worker (the web app): keeps this version's files on the phone so Loom opens instantly and
// offline. scripts/build-web.mjs fills in the version and the file list. A new version is saved in the background
// and waits until Loom says to switch (src/lib/web/pwa.ts). The user's data is in IndexedDB, not here.
const VERSION = "__VERSION__";
const FILES = __FILES__;
const CACHE = `loom-${VERSION}`;

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("loom-") && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});
self.addEventListener("message", (e) => {
  if (e.data === "activate") self.skipWaiting();
});
self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== location.origin) return;
  e.respondWith(
    caches.open(CACHE).then(async (c) => {
      const hit = await c.match(req, { ignoreSearch: req.mode === "navigate" });
      if (hit) return hit;
      // Any page address opens the app (it finds its page itself)
      if (req.mode === "navigate") {
        const app = await c.match("./");
        if (app) return app;
      }
      return fetch(req);
    }),
  );
});
