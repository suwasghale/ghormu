import { exportLedger, itemText, paise, receipt } from "./exports.js"

// The encrypted archive lives outside the recorder's small, frequently written queue.
export async function archive(operation, key, snapshot, slot = "history", salt) {
  const enc = new TextEncoder()
  const options = { name: "AES-GCM", additionalData: enc.encode("ghormu-" + slot + "-v1") }
  let record
  if (operation === "save") {
    const iv = crypto.getRandomValues(new Uint8Array(12))
    const data = await crypto.subtle.encrypt({ ...options, iv }, key, enc.encode(JSON.stringify(snapshot)))
    record = { iv, data, salt }
  }
  const db = await new Promise((resolve, reject) => {
    const req = indexedDB.open("ghormu-register", 1)
    req.onupgradeneeded = () => req.result.createObjectStore("archives")
    req.onerror = () => reject(req.error)
    req.onsuccess = () => resolve(req.result)
  })
  try {
    const saved = await new Promise((resolve, reject) => {
      const tx = db.transaction("archives", operation === "load" || operation === "salt" ? "readonly" : "readwrite")
      const store = tx.objectStore("archives")
      const req = operation === "save" ? store.put(record, slot) :
        operation === "remove" ? store.delete(slot) : store.get(slot)
      tx.oncomplete = () => resolve(req.result)
      tx.onabort = () => reject(tx.error)
    })
    if (operation === "salt") return saved?.salt
    if (operation === "load" && saved) {
      const data = await crypto.subtle.decrypt({ ...options, iv: saved.iv }, key, saved.data)
      return JSON.parse(new TextDecoder().decode(data))
    }
  } finally { db.close() }
}

const el = id => document.getElementById(id)
function add(parent, tag, text, style = "") {
  const child = document.createElement(tag)
  child.className = style
  child.textContent = text
  parent.append(child)
  return child
}

export function displayHistory(snapshot, pack, t) {
  const area = el("history")
  area.hidden = !snapshot
  if (!snapshot) return
  const locale = t("ne-NP", "en-IN")
  const formats = new Intl.NumberFormat(locale)
  const cents = new Intl.NumberFormat(locale, { minimumIntegerDigits: 2 })
  const money = n => t("रु. ", "NPR ") + formats.format(n / 100n) + "." + cents.format(n % 100n)
  const kinds = { marriage: t("विवाह","Marriage"), chhewar: t("छेवर","Chhewar"), gufa_basne: t("गुफा बस्ने","Gufa Basne"), other: t("अन्य","Other") }
  const families = new Map(snapshot.families.map(f => [f.id, f]))
  const name = id => {
    const f = families.get(id)
    return f ? f.code + " · " + f.representative : t("परिवार", "Family") + " #" + id
  }
  const find = el("find"), house = el("house"), year = el("year"), other = el("other")
  const report = el("report")
  el("historyTitle").textContent = t("परिवारको सहयोग इतिहास", "Family contribution history") + " · " + snapshot.community
  el("asOf").textContent = t("पछिल्लो विवरण", "Snapshot") + " · " + new Date(snapshot.as_of).toLocaleString(locale, { timeZone: "Asia/Kathmandu" }) + " NPT"
  el("findLabel").textContent = t("कोड वा प्रतिनिधिको नाम खोज्नुहोस्", "Find by code, branch or member")
  el("houseLabel").textContent = t("परिवार", "Household")
  el("yearLabel").textContent = t("वर्ष (ई.सं.)", "Year (AD)")
  el("otherLabel").textContent = t("अर्को परिवार", "Other household")
  el("printHistory").textContent = t("छाप्नुहोस् वा PDF राख्नुहोस्", "Print or save PDF")
  el("printHistory").onclick = () => window.print()

  function options(select, rows, placeholder, value = select.value) {
    select.replaceChildren(new Option(placeholder, ""))
    for (const [id, text] of rows) select.add(new Option(text, String(id)))
    select.value = String(value)
    if (select.selectedIndex < 0) select.selectedIndex = 0
  }
  const years = [...new Set(snapshot.ceremonies.map(c => c.date.slice(0, 4)))].sort().reverse()
  options(year, years.map(y => [y, y]), t("सबै वर्ष", "All years"))
  const roster = snapshot.families.map(f => [f.id, name(f.id)])
  options(other, roster, t("सबै परिवार", "All households"))

  // Merge receipts by ceremony and household, never by amount or person's name.
  const rows = new Map()
  const put = row => {
    const key = row.ceremony + "/" + row.family
    if ((row.revision ?? 0) >= (rows.get(key)?.revision ?? 0)) rows.set(key, row)
  }
  snapshot.contributions.forEach(put)
  const active = Number(pack?.eventId)
  if (active) {
    for (const entry of pack.received) put({ ...entry, ceremony: active })
  }
  const byEvent = new Map()
  for (const row of rows.values()) {
    if (!byEvent.has(row.ceremony)) byEvent.set(row.ceremony, [])
    byEvent.get(row.ceremony).push(row)
  }

  function show() {
    report.replaceChildren()
    const id = Number(house.value), peer = Number(other.value)
    const family = families.get(id)
    el("printHistory").hidden = !family
    el("excelHistory").hidden = true
    el("excelHistory").onclick = null
    const records = []
    if (!family) {
      add(report, "p", house.options.length < 2 ? t("परिवार भेटिएन।", "No matching household.") :
        t("इतिहास हेर्न परिवार छान्नुहोस्।", "Choose a household to see its history."))
      return
    }
    const filter = [name(id), year.selectedOptions[0].text, peer ? name(peer) : ""].filter(Boolean).join(" · ")
    add(report, "h3", filter)
    el("watermark").textContent = t("गोप्य", "CONFIDENTIAL") + " · " + snapshot.community + " · " + family.code
    if (family.parent) add(report, "p", t("मूल परिवार", "Parent household") + " · " + name(family.parent))
    const summary = add(report, "p", "", "sum")
    let given = 0n, received = 0n, count = 0
    for (const c of snapshot.ceremonies) {
      if (year.value && !c.date.startsWith(year.value)) continue
      const host = c.host === id
      const matches = row => (host && (!peer || row.family === peer)) || (row.family === id && (!peer || c.host === peer))
      const all = byEvent.get(c.id) ?? []
      const entries = all.filter(matches)
      const waiting = c.id === active ? pack.entries.filter(e => e.state !== "synced" && matches(e)) : []
      if (!entries.length && !waiting.length && !(host && !peer)) continue
      records.push({ ceremony: c, rows: entries })
      const item = add(report, "article", "")
      add(item, "strong", [c.date, kinds[c.kind], c.recipient].join(" · "))
      add(item, "p", t("आयोजक", "Host") + " · " + name(c.host))
      for (const row of entries) {
        const value = paise(row.amount)
        if (row.family === id) given += value
        if (host) received += value
        count++
        add(item, "p", [host ? t("प्राप्त", "Received") : t("दिएको", "Given"), name(row.family), row.contributor, money(value),itemText(row.items)].filter(Boolean).join(" · "))
        const button = add(item, "button", t("रसिद", "Receipt"))
        button.onclick = () => receipt(t, snapshot.community, c, row, snapshot.families)
      }
      for (const row of waiting) {
        add(item, "p", [row.state === "review" ? t("जाँच आवश्यक", "Needs review") : t("सिङ्क बाँकी", "Pending sync"),
          name(row.family), row.contributor, money(paise(row.amount)),itemText(row.items), t("जम्मामा समावेश छैन", "Excluded from totals")].join(" · "), "waiting")
      }
      if (host && !peer) {
        const total = all.reduce((sum, row) => sum + paise(row.amount), 0n)
        if (all.length) add(item, "p", t("जम्मा सङ्कलन", "Collected") + " · " + money(total))
        if (c.gift_cost === null) add(item, "p", t("हस्तान्तरण बाँकी", "Handover open"))
        else {
          const cost = paise(c.gift_cost)
          add(item, "p", [t("उपहार खर्च", "Gift cost"), money(cost), t("खुद हस्तान्तरण", "Net handover"), money(total - cost)].join(" · "))
        }
      }
    }
    if (count) {
      const excel = el("excelHistory")
      excel.hidden = false
      excel.textContent = t("एक्सेलमा राख्नुहोस् (सिङ्क भएको मात्र)", "Download Excel (synced only)")
      excel.onclick = () => exportLedger(t, snapshot.community, snapshot.families, records,
        { id, peer, filter, asOf: snapshot.as_of })
    }
    summary.textContent = count ? [t("दिएको", "Given"), given ? money(given) : "—", t("प्राप्त (खर्चअघि)", "Received before costs"), received ? money(received) : "—"].join(" · ") :
      t("सिङ्क भएको सहयोगको विवरण छैन।", "No synced contributions recorded.")
    add(report, "p", t("सहयोग स्वेच्छिक हो। विवरण नहुनु बाँकी रकम होइन।", "Contributions are voluntary. Missing entries do not indicate a debt."))
  }
  function search() {
    const query = find.value.trim().toLowerCase().replace(/[०-९]/g, n => String(n.charCodeAt(0) - 2406))
    const choices = roster.filter(([id, label]) => {
      const f = families.get(id)
      return [label,f.legacy_code,f.clan,f.branch_name,...(f.members ?? [])].join(" ").toLowerCase().includes(query)
    })
    const selected = choices.length === 1 ? choices[0][0] : house.value || location.hash.slice(1)
    options(house, choices, t("परिवार छान्नुहोस्", "Select household"), selected)
    show()
  }
  find.oninput = search
  house.onchange = year.onchange = other.onchange = show
  search()
}
