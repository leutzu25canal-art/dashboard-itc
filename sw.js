/* Service worker: funcționare offline + notificări cu Da/Nu */
const CACHE = "itc-v0.6.0";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) =>
  e.waitUntil(
    (async () => {
      for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
      await self.clients.claim();
    })()
  )
);

// Rețea întâi (ca să fie mereu ultima versiune), cache doar când nu e internet.
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(e.request, copy));
        return res;
      })
      .catch(() => caches.match(e.request).then((r) => r || caches.match("./")))
  );
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const id = e.notification.data && e.notification.data.id;
  const action = e.action || "open";
  e.waitUntil(
    (async () => {
      const scope = self.registration.scope;
      const list = await clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const c of list) {
        if (c.url.startsWith(scope)) {
          await c.focus();
          c.postMessage({ type: "notif-action", action, id });
          return;
        }
      }
      await clients.openWindow(`${scope}?do=${encodeURIComponent(action)}&id=${encodeURIComponent(id || "")}`);
    })()
  );
});
