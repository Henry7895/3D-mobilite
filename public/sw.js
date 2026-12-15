// Application installable : ouverture hors ligne et clic sur les notifications.
const CACHE = "idf-v6";
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x !== CACHE).map((x) => caches.delete(x)))).then(() => clients.claim())));
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  const fixed = url.pathname.includes("/_next/static/"); // noms uniques : jamais périmés
  e.respondWith(caches.open(CACHE).then(async (cache) => {
    if (fixed) { const hit = await cache.match(e.request); if (hit) return hit; }
    try {
      const res = await fetch(e.request);
      if (res.ok) cache.put(e.request, res.clone()).catch(() => {});
      return res;
    } catch (err) {
      const hit = await cache.match(e.request, { ignoreSearch: true });
      if (hit) return hit;
      throw err;
    }
  }));
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil(clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
    const open = list.find((c) => c.url.startsWith(registration.scope));
    return open ? open.focus() : clients.openWindow(registration.scope);
  }));
});
