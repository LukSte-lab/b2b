const CACHE = "b2b-plan-v10";

// Meal snapshots and the unsynced outbox live in localStorage, not Cache Storage.
// This worker must never clear localStorage, IndexedDB, or any cache it did not create.
self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      // Only drop previous b2b-plan Cache Storage versions. Never delete other origins'
      // caches, and never touch client-held unsynced meal data.
      await Promise.all(
        keys.filter((key) => key.startsWith("b2b-plan-") && key !== CACHE).map((key) => caches.delete(key)),
      );
      await self.clients.claim();
    })(),
  );
});

async function networkFirst(request) {
  const cache = await caches.open(CACHE);
  try {
    const response = await fetch(request);
    if (response.ok) cache.put(request, response.clone());
    return response;
  } catch {
    const cached = await cache.match(request);
    if (cached) return cached;
    throw new Error("offline");
  }
}

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || url.origin !== self.location.origin) return;
  const planApi =
    url.pathname.startsWith("/api/v1/plan") ||
    url.pathname.startsWith("/api/v1/today") ||
    url.pathname.startsWith("/api/v1/benchmarks") ||
    url.pathname.startsWith("/api/v1/profile");
  if (planApi) {
    event.respondWith(networkFirst(event.request));
    return;
  }
  // Food and other writes go straight to the network so a cache upgrade cannot drop a meal.
  if (url.pathname.startsWith("/api/")) return;
  event.respondWith(networkFirst(event.request));
});
