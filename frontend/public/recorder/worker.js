// Only these two public assets are saved. Authenticated traffic bypasses this worker.
const cacheName = "ceremony-recorder-shell-v1"
const assets = ["/recorder/index.html", "/recorder/recorder.js"]
self.addEventListener("install", event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(assets)).then(() => self.skipWaiting()))
})
self.addEventListener("activate", event => {
  event.waitUntil(self.clients.claim())
})
self.addEventListener("fetch", event => {
  const url = new URL(event.request.url)
  if (event.request.method === "GET" && url.origin === self.location.origin && assets.includes(url.pathname)) {
    event.respondWith(caches.open(cacheName).then(async cache => (await cache.match(url.pathname)) || fetch(event.request)))
  }
})

