const params = new URLSearchParams(location.search)
const english = params.get("lang") === "en"
const t = (ne, en) => english ? en : ne
const byId = id => document.getElementById(id)
const label = (id, ne, en) => { byId(id).textContent = t(ne, en) }
const status = message => { byId("status").textContent = message }
const storageKey = "ghormu.ceremony-recorder.v1"
const enc = new TextEncoder()
let key, salt, pack, busy = false

document.documentElement.lang = english ? "en" : "ne"
label("title", "अफलाइन योगदान दर्ता", "Offline contribution register")
label("back", "पोर्टल", "Portal")
byId("back").href = "/portal?lang=" + (english ? "en" : "ne")
const alternate = new URL(location.href)
alternate.searchParams.set("lang", english ? "ne" : "en")
byId("language").href = alternate.href
label("language", "English", "नेपाली")
label("passLabel", "यस फोनको दर्ता खोल्ने पासफ्रेज", "Device register passphrase")
label("familyLabel", "योगदान दिने परिवार", "Contributing family")
label("nameLabel", "रकम बुझाउने व्यक्ति", "Person handing over the money")
label("amountLabel", "प्राप्त रकम (रु.)", "Amount received (NPR)")
label("save", "यस फोनमा सुरक्षित गर्नुहोस्", "Save on this device")
label("entriesTitle", "यस फोनका प्रविष्टिहरू", "Entries on this device")
label("sync", "अहिले सिङ्क गर्नुहोस्", "Sync now")
label("lock", "दर्ता बन्द गर्नुहोस्", "Lock register")
label("remove", "यस फोनबाट दर्ता हटाउनुहोस्", "Remove register from device")

function bytesToText(bytes) {
  // Chunk before spreading. Family registers can exceed the argument limit.
  let text = ""
  for (let start = 0; start < bytes.length; start += 8192) {
    text += String.fromCharCode(...bytes.subarray(start, start + 8192))
  }
  return btoa(text)
}
function bytes(text) { return Uint8Array.from(atob(text), char => char.charCodeAt(0)) }
async function derive(pass, saltBytes) {
  const material = await crypto.subtle.importKey("raw", enc.encode(pass), "PBKDF2", false, ["deriveKey"])
  return crypto.subtle.deriveKey({ name: "PBKDF2", salt: saltBytes, iterations: 600000, hash: "SHA-256" },
    material, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"])
}
async function persist(next) {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, enc.encode(JSON.stringify(next)))
  try {
    const pendingFor = next.entries.some(e => e.state !== "synced") ? next.path : null
    localStorage.setItem(storageKey, JSON.stringify({ pendingFor, salt: bytesToText(salt), iv: bytesToText(iv), data: bytesToText(new Uint8Array(ciphertext)) }))
  } catch {
    throw Error(t("फोनमा सुरक्षित गर्न सकिएन। भण्डारण जाँच गर्नुहोस्।", "Device save failed. Check available browser storage."))
  }
  pack = next
}

async function api(path, body) {
  const res = await fetch("/api/proxy/" + path, {
    method: body ? "POST" : "GET", cache: "no-store", signal: AbortSignal.timeout(12000),
    headers: body ? { "Content-Type": "application/json" } : {}, body: body ? JSON.stringify(body) : undefined,
  })
  if (!res.ok) {
    const error = Error(res.status === 401 ? t("पोर्टलमा उही खाताबाट फेरि प्रवेश गर्नुहोस्।", "Sign in again through the portal with the original account.") :
      t("सर्भरमा अनुरोध पूरा भएन।", "The server could not complete the request.") + " (" + res.status + ")")
    error.status = res.status
    throw error
  }
  return res.json()
}
async function identity() {
  // Renew only once for the whole sync, before sending entries.
  try { return (await api("auth/me")).data.id }
  catch (error) {
    if (error.status !== 401) throw error
    const renewed = await fetch("/api/auth/refresh", { method: "POST", signal: AbortSignal.timeout(12000) })
    if (!renewed.ok) throw error
    return (await api("auth/me")).data.id
  }
}

function render() {
  if (!pack) return
  byId("gate").hidden = true
  byId("desk").hidden = false
  byId("eventTitle").textContent = pack.community + " · " + pack.title
  const used = new Set([...pack.received.map(e => e.family), ...pack.entries.map(e => e.family)])
  const select = byId("family")
  const selected = select.value
  select.replaceChildren(new Option("—", ""))
  for (const family of pack.families.filter(f => !used.has(f.id))) {
    select.add(new Option(family.code + " · " + family.representative, String(family.id)))
  }
  if ([...select.options].some(o => o.value === selected)) select.value = selected
  byId("record").hidden = pack.closed || select.options.length < 2
  const list = byId("entries")
  list.replaceChildren()
  for (const row of pack.entries) {
    const item = document.createElement("li")
    const family = pack.families.find(f => f.id === row.family)
    const state = row.state === "synced" ? t("सिङ्क भयो", "Synced") : row.state === "review" ?
      t("जाँच आवश्यक", "Needs review") : t("फोनमा सुरक्षित", "Saved on device")
    item.textContent = [family?.code, row.contributor, "NPR " + row.amount, state].join(" · ")
    if (row.state === "review") {
      const reason = document.createElement("p")
      reason.textContent = row.server ? t("सर्भरमा", "Server record") + " · " + row.server.contributor + " · NPR " + row.server.amount :
        t("प्रविष्टि अस्वीकृत भयो। पोर्टलको दर्तासँग जाँच गर्नुहोस्।", "Entry rejected. Check the ceremony register in the portal.")
      const button = document.createElement("button")
      button.textContent = t("जाँचपछि स्थानीय प्रविष्टि हटाउनुहोस्", "Discard reviewed local entry")
      button.onclick = () => run(async () => {
        if (!confirm(t("यस फोनबाट यो प्रविष्टि हटाउने?", "Discard this local entry? The server record will be kept."))) return
        await persist({ ...pack, entries: pack.entries.filter(e => e.id !== row.id) })
      })
      item.append(reason, button)
    }
    list.append(item)
  }
  byId("remove").disabled = pack.entries.some(e => e.state !== "synced")
}

async function run(operation) {
  if (busy) return
  busy = true
  for (const button of document.querySelectorAll("button")) button.disabled = true
  try { await operation() }
  catch (error) {
    status(error instanceof TypeError || error.name === "TimeoutError" ?
      t("सर्भरसँग सम्पर्क भएन। फोनमा सुरक्षित प्रविष्टि पछि सिङ्क हुन्छ।", "Server unreachable. Saved entries stay on this device for retry.") : error.message)
  } finally {
    busy = false
    for (const button of document.querySelectorAll("button")) button.disabled = false
    render()
  }
}

function prepareGate() {
  const existing = localStorage.getItem(storageKey)
  byId("gate").hidden = false
  byId("pass").minLength = existing ? 1 : 10
  byId("pass").autocomplete = existing ? "current-password" : "new-password"
  label("open", existing ? "खोल्नुहोस्" : "समारोह सुरक्षित गर्नुहोस्", existing ? "Unlock register" : "Download ceremony")
  byId("guide").textContent = existing ?
    t("यस फोनको समारोह खोल्न पासफ्रेज हाल्नुहोस्।", "Unlock the ceremony already saved on this device.") :
    t("इन्टरनेट हुँदा समारोह डाउनलोड गर्नुहोस्। कम्तीमा १० अक्षरको पासफ्रेज सम्झनुहोस्।", "Download the ceremony while online. Remember your passphrase of at least 10 characters. It cannot be reset for this local copy.")
}

byId("unlock").onsubmit = event => {
  event.preventDefault()
  run(async () => {
    const existing = localStorage.getItem(storageKey)
    const envelope = existing && JSON.parse(existing)
    salt = envelope ? bytes(envelope.salt) : crypto.getRandomValues(new Uint8Array(16))
    key = await derive(byId("pass").value, salt)
    if (envelope) {
      try {
        const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: bytes(envelope.iv) }, key, bytes(envelope.data))
        pack = JSON.parse(new TextDecoder().decode(plain))
      } catch { throw Error(t("पासफ्रेज मिलेन वा प्रतिलिपि खोल्न सकिएन।", "Incorrect passphrase or unreadable device copy.")) }
    } else {
      const community = params.get("community"), eventId = params.get("event")
      if (!/^[\w-]+$/.test(community ?? "") || !/^\d+$/.test(eventId ?? "")) {
        throw Error(t("पहिले पोर्टलमा समारोह छान्नुहोस्।", "Choose a ceremony in the online portal first."))
      }
      const owner = await identity()
      const base = "communities/" + community
      const events = base + "/ceremonies"
      const path = events + "/" + eventId + "/contributions"
      const [families, ceremonies, received] = await Promise.all([api(base + "/families"), api(events), api(path)])
      const ceremony = ceremonies.find(c => String(c.id) === eventId)
      if (!ceremony || ceremony.gift_cost !== null) throw Error(t("यो समारोह बन्द छ।", "This ceremony is closed."))
      await persist({ owner, community, title: ceremony.date + " · " + ceremony.recipient, eventId, path, families, received, entries: [], closed: false })
      await navigator.storage?.persist?.().catch(() => {})
    }
    byId("pass").value = ""
    status(t("अफलाइन दर्ता तयार छ।", "Ready for offline recording."))
    if (navigator.onLine && pack.entries.some(e => e.state === "pending")) await sync()
    if ((params.has("event") && params.get("event") !== pack.eventId) ||
        (params.has("community") && params.get("community") !== pack.community)) {
      status(t("यस फोनमा अर्को समारोह छ। नयाँ समारोह डाउनलोड गर्न पहिले यसलाई सिङ्क गरी हटाउनुहोस्।", "This device holds a different ceremony. Sync and remove this register before downloading the selected ceremony."))
    }
  })
}

byId("record").onsubmit = event => {
  event.preventDefault()
  run(async () => {
    const family = Number(byId("family").value), contributor = byId("name").value.trim()
    if (!contributor || !pack.families.some(f => f.id === family) || pack.entries.some(e => e.family === family) || pack.received.some(e => e.family === family)) {
      throw Error(t("परिवार र नाम जाँच गर्नुहोस्।", "Check the family and contributor name."))
    }
    const entry = { id: crypto.randomUUID(), family, contributor, amount: Number(byId("amount").value).toFixed(2), state: "pending" }
    await persist({ ...pack, entries: [...pack.entries, entry] })
    byId("record").reset()
    status(t("फोनमा सुरक्षित भयो।", "Saved on this device."))
    if (navigator.onLine) await sync()
  })
}

async function sync() {
  if (!pack) return
  if (await identity() !== pack.owner) throw Error(t("तयार गर्ने खाताबाट प्रवेश गर्नुहोस्।", "Sign in with the account that downloaded this register."))
  const received = await api(pack.path)
  const events = await api("communities/" + pack.community + "/ceremonies")
  const ceremony = events.find(e => String(e.id) === pack.eventId)
  await persist({ ...pack, received, closed: !ceremony || ceremony.gift_cost !== null })
  for (const row of pack.entries.filter(e => e.state === "pending")) {
    let update, server
    try {
      server = await api(pack.path, { family: row.family, contributor: row.contributor, amount: row.amount, submission_id: row.id, offline_owner: pack.owner })
      update = { ...row, state: "synced" }
    } catch (error) {
      if (error.status !== 400) throw error
      const latest = await api(pack.path)
      server = latest.find(e => e.family === row.family)
      update = { ...row, state: "review", server }
    }
    const receivedRows = server ? [...pack.received.filter(e => e.family !== server.family), server] : pack.received
    await persist({ ...pack, received: receivedRows, entries: pack.entries.map(e => e.id === row.id ? update : e) })
  }
  status(pack.entries.some(e => e.state === "review") ?
    t("फरक परेका प्रविष्टि जाँच गर्नुहोस्।", "Review conflicting entries before handover.") : t("सिङ्क पूरा भयो।", "Sync complete."))
}
byId("sync").onclick = () => run(sync)
byId("lock").onclick = () => location.reload()
byId("remove").onclick = () => run(async () => {
  if (pack.entries.every(e => e.state === "synced") && confirm(t("फोनको प्रतिलिपि हटाउने?", "Remove this device copy? Synced records stay in the portal."))) {
    localStorage.removeItem(storageKey)
    location.href = byId("back").href
  }
})
function retry() {
  if (!document.hidden && pack?.entries.some(e => e.state === "pending") && navigator.onLine) run(sync)
}
window.addEventListener("online", retry)
document.addEventListener("visibilitychange", retry)
setInterval(retry, 30000)
window.addEventListener("pageshow", event => { if (event.persisted) location.reload() })

async function start() {
  if (!navigator.locks || !navigator.serviceWorker || !crypto.subtle) throw Error(t("HTTPS र आधुनिक ब्राउजर चाहिन्छ।", "Open this page over HTTPS in a browser with offline storage support."))
  // An installed worker is usable even when an update check cannot reach the server.
  let registration = await navigator.serviceWorker.getRegistration(location.href)
  if (!registration || new URL(registration.scope).pathname !== "/recorder/") registration = await navigator.serviceWorker.register("./worker.js")
  if (!registration.active) {
    const worker = registration.installing ?? registration.waiting
    await new Promise((resolve, reject) => {
      function changed() {
        if (worker?.state === "activated") resolve()
        if (!worker || worker.state === "redundant") reject(Error(t("अफलाइन पृष्ठ सुरक्षित भएन। फेरि खोल्नुहोस्।", "Offline shell installation failed. Reopen while online.")))
      }
      worker?.addEventListener("statechange", changed)
      changed()
    })
  }
  await navigator.locks.request(storageKey, { ifAvailable: true }, async lock => {
    if (!lock) return status(t("अर्को ट्याबमा दर्ता खुला छ।", "This register is open in another tab. Close it and reload."))
    prepareGate()
    await new Promise(resolve => window.addEventListener("pagehide", resolve, { once: true }))
  })
}
start().catch(error => status(error.message))

