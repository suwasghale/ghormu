// Only public assets are saved. Authenticated traffic bypasses this worker.
const cacheName = "ceremony-recorder-shell-v61"
const assets = ["/recorder/names.js", "/recorder/tree.html", "/recorder/tree.js", "/recorder/profiles.js", "/recorder/relationships.js", "/recorder/launch.js", "/recorder/verification.js", "/recorder/onboarding.js", "/recorder/dashboard.js", "/recorder/dashboard.css", "/recorder/contacts.js", "/recorder/sagun.js", "/recorder/attendance.js", "/recorder/bs-months.js", "/recorder/welfare.html", "/recorder/welfare.js", "/recorder/treasury.html", "/recorder/treasury.js", "/recorder/meetings.html", "/recorder/meetings.js", "/recorder/issues.html", "/recorder/issues.js", "/recorder/family.html", "/recorder/family.js", "/recorder/device.js", "/recorder/family.webmanifest", "/recorder/index.html", "/recorder/household-search.js", "/recorder/recorder.js", "/recorder/cash.js", "/recorder/field.js", "/recorder/rehearsal.js", "/recorder/readiness.js", "/recorder/participation.js", "/recorder/history.js", "/recorder/annual.js", "/recorder/exchange.js", "/recorder/exports.js", "/recorder/corrections.js", "/recorder/workbook.js", "/recorder/manifest.webmanifest", "/icons/web-app-manifest-192x192.png", "/icons/web-app-manifest-512x512.png"]
self.addEventListener("install", event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(assets)).then(() => self.skipWaiting()))
})
self.addEventListener("activate", event => {
  event.waitUntil(Promise.all([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 41, 42, 43, 44, 45, 46, 47, 48, 49, 50, 51, 52, 53, 54, 55, 56, 57, 58, 59, 60].map(v => caches.delete("ceremony-recorder-shell-v" + v))).then(() => self.clients.claim()))
})
self.addEventListener("fetch", event => {
  const url = new URL(event.request.url)
  if (event.request.method === "GET" && url.origin === self.location.origin && assets.includes(url.pathname)) {
    event.respondWith(caches.open(cacheName).then(async cache => (await cache.match(url.pathname)) || fetch(event.request)))
  }
})


// Report only the public shell's availability, never register contents.
self.addEventListener("message", event => {
  const port = event.ports[0]
  if (event.data !== "check-offline-files" || !port) return
  event.waitUntil((async () => {
    try {
      const cache = await caches.open(cacheName)
      const paths = new Set((await cache.keys()).map(request => request.url))
      port.postMessage(assets.every(path => paths.has(new URL(path, self.location.origin).href)))
    } catch {
      port.postMessage(false)
    }
  })())
})
