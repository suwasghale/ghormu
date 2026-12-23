/*
 * Ghormu's service worker: the public site on a weak or missing signal.
 *
 * - Public pages (/ne/…, /en/…) are fetched from the network first. With a
 *   saved copy, the network gets WEAK_SIGNAL_MS; after that the saved copy
 *   is shown and the fetch carries on to refresh it. With no network at
 *   all, the saved copy or the offline page.
 * - Build files, fonts, icons and the site's photos never change under the
 *   same address, so they are served from the cache once saved.
 * - Resized photos (/_next/image) are shown from the cache and refreshed
 *   behind the scenes.
 * - Everything else passes straight through untouched: the admin, sign-in,
 *   the API, uploads, and Next's in-page navigation data (a failed one
 *   falls back to a full page load, which this worker can then answer).
 *
 * Registered by components/site/service-worker.tsx, in production only.
 * Change VERSION when the caching rules change, to drop the old caches.
 */

const VERSION = "v2"
const PAGES = `ghormu-pages-${VERSION}`
const ASSETS = `ghormu-assets-${VERSION}`
const IMAGES = `ghormu-images-${VERSION}`

const WEAK_SIGNAL_MS = 4000
const LIMITS = { [PAGES]: 40, [IMAGES]: 150 }
const OFFLINE_PAGES = { ne: "/ne/offline", en: "/en/offline" }

// Keep the existing cache so previously saved village pages survive this update.
const EMERGENCY_PAGES = ["/ne/contact/emergency", "/en/contact/emergency"]
const PINNED = new Set([...Object.values(OFFLINE_PAGES), ...EMERGENCY_PAGES])

const PUBLIC_PAGE = /^\/(ne|en)(\/|$)/
const IMMUTABLE = /^\/(_next\/static|icons|images)\//

self.addEventListener("install", (event) => {
  event.waitUntil(saveOfflinePages().then(() => self.skipWaiting()))
})

/**
 * The offline pages, and the build files they load, so their "try again"
 * button and list of saved pages work with no network at all.
 */
async function saveOfflinePages() {
  const pages = await caches.open(PAGES)
  const assets = await caches.open(ASSETS)
  const saved = new Set()

  for (const path of PINNED) {
    const response = await fetch(path, { cache: "no-store" }).catch(() => null)
    if (!response?.ok || response.redirected) {
      if (EMERGENCY_PAGES.includes(path)) continue
      throw new Error("Offline page unavailable")
    }

    await pages.put(path, response.clone())
    const html = await response.text()
    const files = [...html.matchAll(/(?:src|href)="(\/_next\/static\/[^"]+)"/g)].map(match => match[1])
    await Promise.all([...files, "/icons/logo-512.png"].map(async path => {
      const file = path.replaceAll("&amp;", "&")
      if (saved.has(file)) return
      saved.add(file)
      await assets.add(file).catch(() => saved.delete(file))
    }))
  }
}

self.addEventListener("activate", (event) => {
  const current = new Set([PAGES, ASSETS, IMAGES])
  event.waitUntil(
    caches
      .keys()
      .then((names) => Promise.all(names.filter((name) => name.startsWith("ghormu-") && !current.has(name)).map((name) => caches.delete(name))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener("fetch", (event) => {
  const { request } = event
  if (request.method !== "GET") return

  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return

  // Next's in-page navigation data: left alone (see above).
  if (request.headers.get("RSC") || url.searchParams.has("_rsc")) return

  if (request.mode === "navigate") {
    if (url.pathname === "/portal") {
      event.respondWith(fetch(request).catch(() => Response.redirect(
        new URL("/recorder/index.html?lang=" + (url.searchParams.get("lang") === "en" ? "en" : "ne"), self.location.origin)
      )))
    } else if (PUBLIC_PAGE.test(url.pathname)) event.respondWith(page(event))
    else if (url.pathname === "/") event.respondWith(root(event))
    return
  }

  if (IMMUTABLE.test(url.pathname)) event.respondWith(cacheFirst(request))
  else if (url.pathname === "/_next/image") event.respondWith(staleWhileRevalidate(event, IMAGES))
})

/** Network first; a saved copy after WEAK_SIGNAL_MS, or when offline. */
async function page(event) {
  const cache = await caches.open(PAGES)
  const network = fetch(event.request).then((response) => {
    if (savable(response)) {
      event.waitUntil(cache.put(event.request, response.clone()).then(() => trim(PAGES)))
    }
    return response
  })
  // Keep the worker alive while a slow fetch finishes refreshing the copy.
  event.waitUntil(network.catch(() => {}))

  const saved = await cache.match(event.request, { ignoreSearch: true })

  if (saved) {
    return Promise.race([network.catch(() => saved), delay(WEAK_SIGNAL_MS).then(() => saved)])
  }

  try {
    return await network
  } catch {
    const locale = new URL(event.request.url).pathname.startsWith("/en") ? "en" : "ne"
    return (await cache.match(OFFLINE_PAGES[locale])) ?? Response.error()
  }
}

/** `/` redirects by language; offline, open the saved Nepali home instead. */
async function root(event) {
  try {
    return await fetch(event.request)
  } catch {
    const cache = await caches.open(PAGES)
    return (await cache.match("/ne")) ?? (await cache.match("/en")) ?? (await cache.match(OFFLINE_PAGES.ne)) ?? Response.error()
  }
}

async function cacheFirst(request) {
  const cache = await caches.open(ASSETS)
  const saved = await cache.match(request)
  if (saved) return saved

  const response = await fetch(request)
  if (savable(response)) await cache.put(request, response.clone())
  return response
}

async function staleWhileRevalidate(event, name) {
  const cache = await caches.open(name)
  const saved = await cache.match(event.request)
  const network = fetch(event.request).then((response) => {
    if (savable(response)) {
      event.waitUntil(cache.put(event.request, response.clone()).then(() => trim(name)))
    }
    return response
  })

  if (saved) {
    event.waitUntil(network.catch(() => {}))
    return saved
  }
  return network
}

function savable(response) {
  return response.ok && response.type === "basic"
}

/** Oldest first: keep each growing cache to its limit. */
async function trim(name) {
  const cache = await caches.open(name)
  const keys = await cache.keys()
  const extra = keys.length - LIMITS[name]
  const removable = name === PAGES ? keys.filter(key => {
    const url = new URL(key.url)
    return !PINNED.has(url.pathname + url.search)
  }) : keys
  for (const key of removable.slice(0, Math.max(0, extra))) await cache.delete(key)
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}


// Only published village updates are sent to the root worker.
self.addEventListener("push", event => {
  if (!event.data) return
  const message = event.data.json()
  const ne = message.locale !== "en"
  const labels = ne
    ? { road: "सडक र गोरेटो", transport: "बस र जीप", water: "खानेपानी", power: "बिजुली", network: "मोबाइल सञ्जाल" }
    : { road: "Road and trail", transport: "Bus and jeep", water: "Drinking water", power: "Electricity", network: "Mobile signal" }
  if (!Object.hasOwn(labels, message.topic)) return
  const current = Date.parse(message.expires) > Date.now()
  event.waitUntil(self.registration.showNotification((ne ? "घोर्मु" : "Ghormu") + " · " + labels[message.topic], {
    body: current ? message.note : ne ? "पछिल्लो अवस्था जाँच्नुहोस्।" : "Check the latest conditions.",
    lang: ne ? "ne" : "en", icon: "/icons/web-app-manifest-192x192.png",
    tag: "ghormu-" + message.topic, data: { locale: ne ? "ne" : "en" },
  }))
})

self.addEventListener("notificationclick", event => {
  event.notification.close()
  const path = event.notification.data?.locale === "en" ? "/en/today" : "/ne/today"
  event.waitUntil(self.clients.openWindow(path))
})
