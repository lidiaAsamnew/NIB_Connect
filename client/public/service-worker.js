const CACHE_NAME = "nib-beneficiary-shell-v1";
const OFFLINE_URL = "/offline.html";
const STATIC_URLS = [OFFLINE_URL, "/manifest.json", "/favicon.svg", "/nib-icon.svg", "/nib-icon-192.png", "/nib-icon-512.png", "/icons.svg"];

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await cache.addAll(STATIC_URLS);
    const shell = await fetch("/", { cache: "no-cache" });
    if (shell.ok) {
      await cache.put("/", shell.clone());
      const html = await shell.text();
      const assets = [...html.matchAll(/(?:src|href)=["']([^"']+\.(?:js|css))["']/g)].map((match) => new URL(match[1], self.location.origin).href);
      await Promise.all(assets.map(async (url) => {
        try { const response = await fetch(url); if (response.ok) await cache.put(url, response); } catch { /* Keep the shell installable if one optional asset is unavailable. */ }
      }));
    }
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter((name) => name.startsWith("nib-beneficiary-shell-") && name !== CACHE_NAME).map((name) => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;
  if (request.mode === "navigate") {
    event.respondWith(fetch(request).then((response) => {
      const copy = response.clone();
      caches.open(CACHE_NAME).then((cache) => cache.put("/", copy));
      return response;
    }).catch(async () => (await caches.match(OFFLINE_URL)) || (await caches.match(request)) || (await caches.match("/"))));
    return;
  }
  event.respondWith(caches.match(request).then((cached) => {
    if (cached) return cached;
    return fetch(request).then((response) => {
      if (response.ok && /\.(?:js|css|svg|png|webp|woff2?)$/i.test(url.pathname)) {
        const copy = response.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
      }
      return response;
    });
  }));
});
