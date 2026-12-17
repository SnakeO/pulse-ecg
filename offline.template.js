// Static assets only. Never handle provider calls, imported files, or arbitrary URLs.
const prefix = "pulse-static-" + self.registration.scope + "-";
const cacheId = prefix + "BUILD_HASH";
const files = STATIC_ASSETS.map(
  (p) => new URL(p, self.registration.scope).href,
);
self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(cacheId)
      .then((cache) => cache.addAll(files))
      .then(() => self.skipWaiting()),
  );
});
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith(prefix) && k !== cacheId)
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});
self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET" || !files.includes(event.request.url))
    return;
  event.respondWith(
    caches
      .open(cacheId)
      .then(
        async (cache) =>
          (await cache.match(event.request, { ignoreVary: true })) ||
          fetch(event.request),
      ),
  );
});
