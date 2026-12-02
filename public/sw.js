const CACHE = "b2b-plan-v5";

self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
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
  if (url.pathname.startsWith("/api/")) return;
  event.respondWith(networkFirst(event.request));
});
