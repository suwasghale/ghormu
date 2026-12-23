import { archive } from "./history.js"
import { derive, session } from "./device.js"
import { paise, receipt } from "./exports.js"

const english = new URLSearchParams(location.search).get("lang") === "en"
const t = (ne, en) => english ? en : ne
const el = id => document.getElementById(id)
const { api, identity } = session(t)
const base = "communities/my/households"
const slot = "households"
const status = message => { el("status").textContent = message }
const kinds = { marriage: t("विवाह", "Marriage"), chhewar: t("छेवर", "Chhewar"), gufa_basne: t("गुफा बस्ने", "Gufa Basne"), other: t("अन्य", "Other") }
const decisions = { pending: t("समीक्षामा", "Pending review"), approved: t("स्वीकृत", "Approved"), declined: t("अस्वीकृत", "Declined") }
const labels = {
  title: t("मेरो परिवारको योगदान", "My household contributions"),
  back: t("पोर्टल", "Portal"), language: t("English", "नेपाली"),
  view: t("अनलाइन हेर्नुहोस्", "View online"),
  unlockLabel: t("गोप्य वाक्यांश", "Device passphrase"), open: t("सुरक्षित प्रति खोल्नुहोस्", "Unlock saved copy"),
  sync: t("अद्यावधिक गर्नुहोस्", "Refresh"), lock: t("बन्द गर्नुहोस्", "Lock"),
  houseLabel: t("मेरो परिवार", "My household"), findLabel: t("परिवार, कोड वा व्यक्ति", "Family, code or person"),
  peerLabel: t("अर्को परिवार", "Other household"),
  yearLabel: t("वर्ष (ई.सं.)", "Year (AD)"), kindLabel: t("समारोह", "Ceremony"),
  givenLabel: t("दिएको जम्मा", "Total given"), receivedLabel: t("पाएको जम्मा", "Total received"),
  saveLabel: t("अफलाइन हेर्न राख्नुहोस्", "Save for offline use"),
  newLabel: t("नयाँ गोप्य वाक्यांश (कम्तीमा १० अक्षर)", "New passphrase (at least 10 characters)"),
  warning: t("आफ्नै फोनमा मात्र राख्नुहोस्। खातासँग जोडिएका सबै परिवारको विवरण सुरक्षित हुन्छ। पहुँच हटेपछि पनि पुरानो प्रति अफलाइन खुल्न सक्छ।", "Use a private device. This saves all households linked to your account. A saved copy can remain readable offline after access ends."),
  store: t("सुरक्षित गर्नुहोस्", "Save encrypted copy"), remove: t("फोनबाट हटाउनुहोस्", "Remove saved copy"),
}
document.documentElement.lang = t("ne","en")
document.title = labels.title + " · Ghormu"
for (const [id, text] of Object.entries(labels)) el(id).textContent = text
el("back").href = "/portal?lang=" + t("ne","en")
el("language").href = "?lang=" + t("en","ne")

let data, key, salt, busy = false, ready = false
const household = () => data.households.find(h => String(h.id) === el("house").value)
const money = value => "NPR " + (value / 100n).toLocaleString("en-IN") + "." + String(value % 100n).padStart(2, "0")
const name = family => family.code + " · " + family.representative
function add(parent, tag, text) {
  const node = document.createElement(tag)
  node.textContent = text
  parent.append(node)
  return node
}
function options(id, rows) {
  const select = el(id)
  const previous = select.value
  select.replaceChildren(...rows.map(([value, label]) => new Option(label, value)))
  if (rows.some(([value]) => String(value) === previous)) select.value = previous
}
function proposal(article, account, row) {
  const last = account.requests.find(r => r.contribution === row.id)
  if (last) add(article, "p", decisions[last.decision] + " · " + last.contributor + " · NPR " + last.amount + " · " + last.reason)
  if (row.ceremony.closed || last?.decision === "pending") return
  const details = add(article, "details", "")
  add(details, "summary", t("सच्याउन अनुरोध गर्नुहोस्", "Request correction"))
  const form = add(details, "form", "")
  function field(label, value, attrs) {
    const input = add(add(form, "label", label), "input", "")
    return Object.assign(input, { required: true, value, ...attrs })
  }
  const who = field(t("रकम बुझाउने व्यक्ति", "Contributor"), row.contributor, { maxLength: 120 })
  const amount = field(t("सही रकम", "Correct amount (NPR)"), row.amount, { type: "number", step: "0.01", min: "0.01", max: "9999999999.99" })
  const reason = field(t("कारण", "Reason"), "", { maxLength: 500 })
  const feedback = add(form, "p", t("अनुरोध पठाउन इन्टरनेट चाहिन्छ।", "Sending a request requires a connection."))
  feedback.setAttribute("role", "status")
  add(form, "button", t("पठाउनुहोस्", "Send request")).type = "submit"
  form.onsubmit = event => {
    event.preventDefault()
    if (!who.value.trim() || !reason.value.trim() || (who.value.trim() === row.contributor && Number(amount.value) === Number(row.amount))) {
      feedback.textContent = t("नाम वा रकम सच्याएर कारण दिनुहोस्।", "Change the name or amount and give a reason.")
      return
    }
    run(async () => {
      try {
        if (await identity() !== data.owner) throw Error()
        const request = await api(base + "/" + account.id + "/entries/" + row.id + "/requests", {
          contributor: who.value.trim(), amount: amount.value, expected_revision: row.revision, reason: reason.value.trim(),
        })
        account.requests.unshift(request)
        render()
        if (key) await archive("save", key, data, slot, salt)
      } catch {
        feedback.textContent = t("अनुरोध पुष्टि भएन। अनलाइन विवरण जाँच्नुहोस्।", "Request unconfirmed. Refresh online to check the entry.")
      }
    })
  }
}
function render() {
  const account = household()
  const query = el("find").value.trim().toLowerCase()
  const year = el("year").value
  const kind = el("kind").value
  const list = el("entries")
  list.replaceChildren()
  let given = 0n, received = 0n
  for (const row of account.entries) {
    const c = row.ceremony
    const sent = row.family.id === account.family.id
    const peer = sent ? c.host : row.family
    if (el("peer").value && String(peer.id) !== el("peer").value) continue
    const text = [name(peer), c.recipient, row.contributor].join(" ").toLowerCase()
    if (!text.includes(query) || !c.date.startsWith(year) || (kind && kind !== c.kind)) continue
    if (sent) given += paise(row.amount)
    else received += paise(row.amount)
    const article = add(list, "article", "")
    add(article, "strong", c.date + " · " + kinds[c.kind] + " · " + c.recipient)
    add(article, "h2", (sent ? t("दिएको", "Given") : t("पाएको", "Received")) + " · " + money(paise(row.amount)))
    add(article, "p", name(peer) + " · " + row.contributor)
    add(article, "button", t("रसिद", "Receipt")).onclick = () =>
      receipt(t, account.community, { ...c, host: c.host.id }, { ...row, family: row.family.id }, [row.family, c.host])
    proposal(article, account, row)
  }
  if (!list.children.length) add(list, "p", t("कुनै विवरण भेटिएन।", "No matching contributions."))
  el("given").textContent = money(given)
  el("received").textContent = money(received)
}
function filters() {
  const account = household()
  const peers = new Map()
  for (const entry of account.entries) {
    const peer = entry.family.id === account.family.id ? entry.ceremony.host : entry.family
    peers.set(peer.id, name(peer))
  }
  options("peer", [["", t("सबै परिवार", "All households")], ...[...peers].sort((a,b) => a[1].localeCompare(b[1]))])
  const years = [...new Set(household().entries.map(r => r.ceremony.date.slice(0,4)))]
  options("year", [["", t("सबै वर्ष", "All years")], ...years.map(y => [y,y])])
  options("kind", [["", t("सबै समारोह", "All ceremonies")], ...Object.entries(kinds)])
  render()
}
function show() {
  document.getElementById("gh-receipt")?.close()
  el("gate").hidden = !!data?.households.length
  el("desk").hidden = !el("gate").hidden
  el("unlock").hidden = !salt
  if (el("desk").hidden) {
    el("entries").replaceChildren()
    el("house").replaceChildren()
    el("peer").replaceChildren()
    el("find").value = ""
    el("given").textContent = el("received").textContent = ""
    if (data) status(t("परिवारको पहुँचका लागि समुदायका प्रशासकलाई सम्पर्क गर्नुहोस्।", "Ask your community administrator to link your household."))
    return
  }
  el("download").hidden = !ready || !!salt
  el("remove").hidden = !key
  el("stamp").textContent = t("पछिल्लो विवरण", "Last updated") + " · " + new Date(data.as_of).toLocaleString(t("ne-NP","en-GB"), { timeZone:"Asia/Kathmandu" }) + " NPT"
  options("house", data.households.map(h => [h.id, h.community + " · " + name(h.family)]))
  filters()
}
async function refresh() {
  const owner = await identity()
  if (data && data.owner !== owner) throw Error()
  const latest = await api(base)
  if (latest.owner !== owner) throw Error()
  data = latest
  show()
  if (key && !data.households.length) {
    await archive("remove", key, null, slot)
    key = salt = undefined
  } else if (key) await archive("save", key, data, slot, salt)
  if (data.households.length) status("")
  else show()
}
async function run(task) {
  if (busy) return
  busy = true
  document.querySelector("main").inert = true
  try { await task() }
  catch {
    status(t("अद्यावधिक भएन। इन्टरनेट, खाता वा फोनको भण्डारण जाँच्नुहोस्।", "Update failed. Check your connection, account and device storage."))
  } finally {
    busy = false
    document.querySelector("main").inert = false
  }
}
el("house").onchange = () => {
  for (const id of ["find","peer","year","kind"]) el(id).value = ""
  filters()
}
el("find").oninput = el("peer").onchange = el("year").onchange = el("kind").onchange = render
el("view").onclick = el("sync").onclick = () => run(refresh)
el("unlock").onsubmit = event => {
  event.preventDefault()
  run(async () => {
    const candidate = await derive(el("pass").value, salt)
    el("pass").value = ""
    try {
      const saved = await archive("load", candidate, null, slot)
      if (!saved) throw Error()
      data = saved
      key = candidate
    } catch { return status(t("गोप्य वाक्यांश वा प्रति जाँच्नुहोस्।", "Check the passphrase or saved copy.")) }
    status(t("सुरक्षित प्रति", "Saved copy"))
    show()
    if (navigator.onLine) await refresh()
  })
}
el("save").onsubmit = event => {
  event.preventDefault()
  run(async () => {
    const nextSalt = crypto.getRandomValues(new Uint8Array(16))
    const nextKey = await derive(el("newPass").value, nextSalt)
    el("newPass").value = ""
    await archive("save", nextKey, data, slot, nextSalt)
    key = nextKey
    salt = nextSalt
    show()
    status(t("अफलाइन प्रति सुरक्षित भयो।", "Saved for offline use."))
  })
}
el("remove").onclick = () => run(async () => {
  if (!confirm(t("फोनबाट प्रति हटाउने?", "Remove this device copy?"))) return
  await archive("remove", key, null, slot)
  location.reload()
})
el("lock").onclick = () => location.reload()
window.addEventListener("online", () => {
  if (data && !document.querySelector("details[open]")) run(refresh)
})
let hiddenAt
document.addEventListener("visibilitychange", () => {
  if (document.hidden) hiddenAt = Date.now()
  else if (data && Date.now() - hiddenAt > 60000) location.reload()
})
window.addEventListener("pageshow", event => { if (event.persisted) location.reload() })

async function start() {
  try {
    let registration = await navigator.serviceWorker.getRegistration(location.href)
    if (!registration?.active || new URL(registration.scope).pathname !== "/recorder/" || !(await caches.match("/recorder/family.html"))) {
      registration = await navigator.serviceWorker.register("./worker.js")
      // The site-wide worker may already be ready while this shell is installing.
      const worker = registration.installing ?? registration.waiting
      if (worker) await new Promise(resolve => {
        const check = () => {
          if (["activated", "redundant"].includes(worker.state)) resolve()
        }
        worker.addEventListener("statechange", check)
        check()
      })
    }
    ready = !!(await caches.match("/recorder/family.html"))
  } catch { /* Existing encrypted copies remain usable without updates. */ }
  try { salt = await archive("salt", null, null, slot) }
  catch { ready = false }
  show()
}
start()
