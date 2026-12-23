import { archive } from "./history.js"
import { derive, session } from "./device.js"

const en = new URLSearchParams(location.search).get("lang") === "en"
const t = (ne, english) => en ? english : ne
const el = id => document.getElementById(id)
const status = text => { el("status").textContent = text }
const { identity, api } = session(t)
const path = "content/issues"
const slot = "village-issues"
const topics = {
  road: t("सडक र गोरेटो", "Road and trail"), transport: t("बस र जीप", "Bus and jeep"),
  water: t("खानेपानी", "Drinking water"), power: t("बिजुली", "Electricity"), network: t("मोबाइल सञ्जाल", "Mobile signal"),
}
const states = {
  queued: t("फोनमा सुरक्षित", "Waiting to send"), pending: t("जाँच गर्न बाँकी", "Awaiting review"),
  verified: t("पुष्टि भयो", "Verified"), dismissed: t("पुष्टि भएन", "Dismissed"), resolved: t("समाधान भयो", "Resolved"),
}
const labels = {
  heading: t("गाउँको समस्या", "Village issues"), back: t("आजको घोर्मु", "Ghormu Today"), lang: t("English", "नेपाली"),
  intro: t("अहिले देखिएको समस्या प्रशासकलाई निजी रूपमा पठाउनुहोस्। व्यक्तिगत विवरण नलेख्नुहोस्।", "Tell village staff what you see now. Reports are private. Leave out personal details."),
  emergency: t("आपत्कालीन अवस्थामा सीधै फोन गर्नुहोस्", "For urgent help, call an emergency contact"),
  login: t("खातामा प्रवेश गर्नुहोस्", "Sign in to Ghormu"),
  guide: t("इन्टरनेट हुँदा आफ्नै फोनमा अफलाइन सेवा तयार गर्नुहोस्। यो पृष्ठ बुकमार्क गर्नुहोस्।", "For offline use, set up on a private phone while signed in and bookmark this page. Keep your passphrase. It cannot be reset."),
  online: t("अनलाइन मात्र", "Continue online only"), password: t("गोप्य वाक्यांश (कम्तीमा १० अक्षर)", "Device passphrase (10 characters minimum)"),
  sync: t("सिङ्क गर्नुहोस्", "Sync now"), lock: t("बन्द गर्नुहोस्", "Lock"), remove: t("फोनबाट हटाउनुहोस्", "Remove saved copy"),
  category: t("विषय", "Topic"), place: t("ठाउँ वा नजिकको चिनारी", "Location or landmark"), description: t("के देख्नुभयो?", "What did you see?"),
  history: t("मेरा पछिल्ला रिपोर्ट", "My recent reports"),
}
for (const [id, text] of Object.entries(labels)) el(id).textContent = text
for (const [topic, text] of Object.entries(topics)) el("topic").add(new Option(text,topic))
document.documentElement.lang = t("ne","en")
el("back").href = "/" + document.documentElement.lang + "/today"
el("emergency").href = "/" + document.documentElement.lang + "/contact/emergency"
el("lang").href = "?lang=" + t("en","ne")
el("login").href = "/login?next=" + encodeURIComponent(location.pathname + location.search)

let data, salt, key, busy
function render() {
  el("gate").hidden = true
  el("desk").hidden = false
  el("remove").hidden = !key
  el("remove").disabled = !!data.queue.length
  el("sendIssue").textContent = key ? t("सुरक्षित गरी पठाउनुहोस्","Save and send") : t("पठाउनुहोस्","Send report")
  const list = el("reports")
  list.replaceChildren()
  for (const row of [...data.queue,...data.rows]) {
    const article = document.createElement("article")
    const heading = document.createElement("strong")
    heading.textContent = topics[row.topic] + " · " + states[row.review ?? "queued"]
    const note = document.createElement("p")
    note.textContent = row.location + " · " + row.details
    const time = document.createElement("small")
    time.textContent = new Date(row.observed_at).toLocaleString(en ? "en-GB":"ne-NP",{timeZone:"Asia/Kathmandu"}) + " NPT"
    article.append(heading,note,time)
    list.append(article)
  }
}
async function save(next) {
  if (key) await archive("save",key,next,slot,salt)
  data = next
  render()
}
async function sync() {
  if (await identity() !== data.owner) throw Error()
  for (const item of data.queue) {
    const sent = await api(path, item)
    await save({ ...data, queue: data.queue.slice(1), rows: [sent,...data.rows] })
  }
  const rows = await api(path)
  if (await identity() !== data.owner) throw Error()
  await save({ ...data, rows })
  status(t("सिङ्क भयो।","Up to date."))
}
async function run(task) {
  if (busy) return
  busy = true
  el("report").inert = true
  el("gate").inert = true
  el("sync").disabled = true
  try { await task() }
  catch {
    status(data?.queue.length ? t("फोनमा सुरक्षित छ। उही खाताबाट फेरि सिङ्क गर्नुहोस्।","Waiting on this device. Check your original sign-in and connection, then sync again.") :
      t("खाता, इन्टरनेट वा फोनको भण्डारण जाँच्नुहोस्।","Check your sign-in, connection and device storage."))
  } finally {
    busy = false
    el("report").inert = el("gate").inert = false
    el("sync").disabled = false
  }
}
el("online").onclick = () => run(async () => {
  data = { owner:await identity(),queue:[],rows:[] }
  key = undefined
  await sync()
})
el("unlock").onsubmit = event => {
  event.preventDefault()
  run(async () => {
    const nextSalt = salt ?? crypto.getRandomValues(new Uint8Array(16))
    const candidate = await derive(el("pass").value,nextSalt)
    el("pass").value = ""
    let next
    if (salt) {
      try {
        next = await archive("load",candidate,null,slot)
        if (!next) throw Error()
      } catch { return status(t("गोप्य वाक्यांश जाँच्नुहोस्।","Check the passphrase.")) }
    } else {
      next = { owner:await identity(),queue:[],rows:[] }
      await archive("save",candidate,next,slot,nextSalt)
    }
    salt = nextSalt
    key = candidate
    data = next
    render()
    status(t("फोनमा सुरक्षित प्रति","Saved device copy"))
    if (navigator.onLine) await sync()
  })
}
el("report").onsubmit = event => {
  event.preventDefault()
  run(async () => {
    const details = el("details").value.trim(), location = el("location").value.trim()
    if (!location || !details) return status(t("ठाउँ र विवरण भर्नुहोस्।","Enter a location and details."))
    const item = { owner:data.owner, topic:el("topic").value, location, details, observed_at:new Date().toISOString(), submission_id:crypto.randomUUID() }
    if (key) {
      await save({ ...data, queue:[...data.queue,item] })
      status(t("फोनमा सुरक्षित भयो।","Saved on this device."))
    } else {
      const sent = await api(path,item)
      await save({ ...data,rows:[sent,...data.rows] })
      status(t("पठाइयो।","Submitted."))
    }
    el("report").reset()
    if (key && navigator.onLine) await sync()
  })
}
el("sync").onclick = () => run(sync)
el("lock").onclick = () => location.reload()
el("remove").onclick = () => run(async () => {
  if (data.queue.length || !confirm(t("फोनबाट हटाउने?","Remove saved reports from this phone?"))) return
  await archive("remove",key,null,slot)
  location.reload()
})
function retry() {
  if (data && navigator.onLine && !document.hidden) run(sync)
}
window.addEventListener("online",retry)
setInterval(() => { if (data?.queue.length) retry() },30000)
window.addEventListener("pageshow",event => { if (event.persisted) location.reload() })
let hiddenAt
document.addEventListener("visibilitychange",() => {
  if (document.hidden) hiddenAt = Date.now()
  else if (data && Date.now()-hiddenAt > 60000) location.reload()
})

async function start() {
  try {
    salt = await archive("salt",null,null,slot)
    if (!salt && !(await caches.match("/recorder/issues.html"))) {
      const registration = await navigator.serviceWorker.register("./worker.js")
      const worker = registration.installing ?? registration.waiting
      if (worker) await new Promise(resolve => {
        const check = () => {
          if (["activated","redundant"].includes(worker.state)) resolve()
        }
        worker.addEventListener("statechange",check)
        check()
      })
      if (!(await caches.match("/recorder/issues.html"))) throw Error()
    }
    el("open").textContent = salt ? t("खोल्नुहोस्","Unlock reports") : t("अफलाइन तयार गर्नुहोस्","Enable offline reporting")
    if (!salt) el("pass").autocomplete = "new-password"
    el("online").hidden = !!salt
  } catch { el("unlock").hidden = true }
  el("gate").hidden = false
  await new Promise(resolve => window.addEventListener("pagehide",resolve,{once:true}))
}
if (navigator.locks) navigator.locks.request(slot,{ifAvailable:true},lock =>
  lock ? start() : status(t("अर्को ट्याब बन्द गर्नुहोस्।","Close the other reporting tab and reload.")))
else start()
