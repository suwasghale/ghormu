import { countNotes, notes, rupees } from "./cash.js"
import { paise, reference, receipt, itemText, itemTotals } from "./exports.js"
import { reconcile } from "./readiness.js"

const areas = ["ghormu", "bramrang", "arukharka", "other", "unknown"]
const digits = text => text.trim().toLowerCase().replace(/[०-९]/g, d => String(d.charCodeAt(0)-2406))

export function fieldReport(ceremony, received, entries) {
  const { waiting, missing } = reconcile(ceremony, received, entries)
  const synced = new Map(received.map(row => [row.family, row]))
  const local = entries.flatMap(row => {
    if (row.state === "synced" && synced.has(row.family)) return [synced.get(row.family)]
    if (waiting.includes(row)) return [row]
    return []
  })
  const sum = rows => rows.reduce((total, row) => total + paise(row.amount), 0n)
  const groups = new Map()
  const outstanding = new Set(missing)
  for (const id of ceremony?.readiness?.expected ?? []) {
    const area = ceremony.readiness.areas?.[id]
    const key = areas.includes(area) ? area : "unknown"
    if (!groups.has(key)) groups.set(key, { total: 0, remaining: [] })
    const group = groups.get(key)
    group.total++
    if (outstanding.has(id)) group.remaining.push(id)
  }
  return { groups, missing, phone: sum(local), register: sum(received) + sum(waiting),
    recent: local.reverse(), slips: [...received, ...waiting] }
}

const areaLabels = t => [t("घोर्मु","Ghormu"), t("ब्रमराङ","Bramrang"), t("आरुखर्क","Arukharka"), t("अन्य","Others"), t("ठेगाना खुलेन","Unknown residence")]

export function collectionOverview(report, t) {
  const labels = areaLabels(t)
  const groups = areas.flatMap((key, index) => {
    const group = report.groups.get(key)
    if (!group) return []
    const remaining = group.remaining.length
    return [{key, label: labels[index], remaining, total: group.total}]
  })
  return {groups, goods: itemText(itemTotals(report.slips)), remaining: report.missing?.length}
}

export function syncTime(value, t) {
  if (!value) return t("पुष्टि भएको छैन", "Not confirmed")
  return new Date(value).toLocaleString(t("ne-NP","en-GB"), {
    timeZone:"Asia/Kathmandu", dateStyle:"medium", timeStyle:"short",
  }) + " NPT"
}

export function cashDifference(input, expected) {
  const value = digits(input)
  if (!/^\d{1,16}(?:\.\d{1,2})?$/.test(value)) return null
  return paise(value) - expected
}

function money(amount) {
  const value = amount < 0n ? -amount : amount
  return "NPR " + (value / 100n) + "." + String(value % 100n).padStart(2, "0")
}

export function queueCounts(pack){
  const rows=[...pack.entries,...(pack.corrections??[])]
  return {
    pending:rows.filter(r=>r.state==="pending").length,
    review:rows.filter(r=>r.state==="review").length,
  }
}

function daySummary(root, report, pack, t, add) {
  const day = document.getElementById("daySummary")
  day.hidden = false
  const overview = collectionOverview(report, t)
  const number = new Intl.NumberFormat(t("ne-NP","en-NP"))
  const total = new Intl.NumberFormat(t("ne-NP","en-NP"), {minimumFractionDigits:2})
  const {pending: waiting, review} = queueCounts(pack)
  day.querySelector("summary").textContent = (waiting || review ? t("अस्थायी जम्मा","Provisional") : t("सङ्कलन","Collection")) + " · NPR " +
    total.format(Number(report.register)/100) + (overview.remaining == null ? "" :
      " · " + number.format(overview.remaining) + t(" घर बाँकी"," homes left"))
  const body = day.querySelector("div")
  body.replaceChildren()
  add(body,"small",t("पछिल्लो सिङ्क र यस फोनका नयाँ योगदान। विवादित रकम र बाँकी सुधार समावेश छैनन्।",
    "Last sync plus new entries on this phone. Disputed entries and pending corrections are excluded."))
  add(body,"p",t("जिन्सी","Goods") + " · " + (overview.goods || t("छैन","None recorded")))
  if (overview.remaining == null) add(body,"p",t("निमन्त्रणा सूची उपलब्ध छैन।","Invitation list unavailable."))
  for (const group of overview.groups) {
    const line = add(body, group.remaining ? "button" : "p", group.label)
    add(line,"strong",number.format(group.remaining) + " / " + number.format(group.total) + t(" बाँकी"," remaining"))
    if (group.remaining) line.onclick = () => {
      const area = root.querySelector("#area-" + group.key)
      area.parentElement.open = area.open = true
      area.querySelector("summary").focus()
      area.scrollIntoView({block:"start"})
    }
  }
  add(body,"p",t("यस फोनमा सिङ्क बाँकी","Pending on this phone") + " · " + number.format(waiting) +
    " · " + t("जाँच्नुपर्ने","Review") + " " + number.format(review))
  add(body,"small",t("अन्तिम सिङ्क","Last sync") + " · " + syncTime(pack.device?.synced_at,t))
}

export function fieldDesk(root, ceremony, pack, t, pick, saveDraft) {
  const opened = new Set(Array.from(root.querySelectorAll("details[open]"), el => el.id))
  const counted = root.querySelector("#counted")?.value ?? ""
  const scope = root.querySelector("#cashScope")?.value ?? "phone"
  const query = root.querySelector("#lookup")?.value ?? ""
  const working = Object.fromEntries(Array.from(root.querySelectorAll("[data-note]"), el => [el.dataset.note, el.value]))
  root.replaceChildren()
  if (!ceremony) { document.getElementById("daySummary").hidden = true; return }
  function add(parent, tag, text = "") {
    const el = document.createElement(tag)
    el.textContent = text
    parent.append(el)
    return el
  }
  function panel(id, title) {
    const box = add(root, "details")
    box.id = id
    box.open = opened.has(id)
    add(box, "summary", title)
    return box
  }
  const homes = new Map(pack.families.map(f => [f.id, f]))
  const report = fieldReport(ceremony, pack.received, pack.entries)
  daySummary(root, report, pack, t, add)
  if (report.missing) {
    const locations = panel("areas", t("बाँकी घर", "Households remaining") + " · " + report.missing.length)
    const labels = areaLabels(t)
    areas.forEach((key, i) => {
      const group = report.groups.get(key)
      if (!group) return
      const { total, remaining } = group
      const details = add(locations, "details")
      details.id = "area-" + key
      details.open = opened.has(details.id)
      add(details, "summary", labels[i] + " · " + (total - remaining.length) + " / " + total + t(" दर्ता", " recorded"))
      for (const id of remaining) {
        const home = homes.get(id)
        const title = home ? home.code + " · " + home.representative : "#" + id
        if (home && pick && !pack.entries.some(row => row.family === id)) {
          add(details, "button", title).onclick = () => pick(id)
        } else add(details, "p", title)
      }
    })
  }
  const pending = [...pack.entries, ...(pack.corrections ?? [])].filter(row => row.state !== "synced")
  if (pending.length) {
    const note = add(root, "div")
    note.className = "waiting"
    const conflicts = pending.filter(row => row.state === "review").length
    add(note, "p", t("सिङ्क बाँकी", "Waiting to sync") + " · " + (pending.length - conflicts) +
      " · " + t("जाँच बाँकी", "Review needed") + " · " + conflicts)
    const link = add(note, "a", t("फोनका विवरण हेर्नुहोस्", "Review this phone’s entries"))
    link.href = pack.corrections?.length && !document.getElementById("corrections").hidden ? "#corrections" : "#entries"
    add(note, "p", t("फोनको प्रति राख्नुहोस्। इन्टरनेट आएपछि सिङ्क गरी दुवै विवरण जाँच्नुहोस्।",
      "Keep this device copy. Reconnect and sync, then compare conflicting records before discarding anything."))
  }
  const receipts = panel("recent", t("पछिल्ला घर र रसिद खोजी", "Recent households and receipt lookup"))
  const search = add(add(receipts, "label", t("नाम, घर कोड वा रसिद नम्बर", "Name, household code or receipt number")), "input")
  search.id = "lookup"
  search.type = "search"
  search.autocomplete = "off"
  search.value = query
  const results = add(receipts, "div")
  function draw() {
    results.replaceChildren()
    const q = digits(search.value)
    const rows = q ? report.slips : report.recent.slice(0, 5)
    for (const row of rows) {
      const f = homes.get(row.family)
      const ref = row.state === "pending" ? row.id : reference(pack.community, ceremony, row)
      if (q && ![ref, row.contributor, f?.code, f?.legacy_code, f?.representative, ...(f?.aliases ?? []), ...(f?.members ?? [])]
        .some(value => value && digits(value).includes(q))) continue
      const text = [f?.code, row.contributor, "NPR " + row.amount, itemText(row.items),
        row.state === "pending" ? t("अस्थायी","Provisional") : ref].filter(Boolean).join(" · ")
      add(results, "button", text).onclick = () => receipt(t, pack.community, ceremony, row, pack.families)
    }
    if (!results.childElementCount) add(results, "p", q ? t("रसिद भेटिएन।","No matching slips.") :
      t("यो फोनमा विवरण छैन। सबै रसिद खोज्न माथि लेख्नुहोस्।","No entries on this phone. Search above for all receipts."))
  }
  search.oninput = draw
  draw()

  const cash = panel("cashCheck", t("नगद मिलान", "End-of-day cash check"))
  const select = add(add(cash, "label", t("नगदको स्रोत","Cash to compare")), "select")
  select.id = "cashScope"
  select.add(new Option(t("यो फोन","This phone"), "phone"))
  select.add(new Option(t("सम्पूर्ण समारोह","Whole ceremony"), "register"))
  select.value = scope
  add(cash, "p", t("समारोह सुरु भएदेखिको नगद हो। जिन्सी र विवादित स्थानीय रकम जोडिँदैन। सबै फोन सिङ्क गरेपछि फेरि जाँच्नुहोस्।",
    "Cumulative cash since the ceremony began. Excludes goods and disputed local entries. Check again after syncing all phones."))
  const target = add(cash, "strong")
  const input = add(add(cash, "label", t("गनेको नगद रु","Cash counted (NPR)")), "input")
  input.id = "counted"
  input.inputMode = "decimal"
  input.autocomplete = "off"
  input.value = counted
  const result = add(cash, "p")
  result.setAttribute("aria-live", "polite")
  function check() {
    const amount = report[select.value]
    target.textContent = t("अपेक्षित नगद","Expected cash") + " · " + money(amount)
    const diff = cashDifference(input.value, amount)
    result.textContent = !input.value ? "" : diff === null ? t("रकम जाँच्नुहोस्।","Check the amount.") :
      diff === 0n ? t("नगद मिल्यो।","Cash matches.") :
      (diff < 0n ? t("कम","Short") : t("बढी","Over")) + " · " + money(diff)
  }
  const breakdown = add(cash, "details")
  breakdown.id = "notes"
  add(breakdown, "summary", t("नोट र सिक्का गन्नुहोस्", "Count notes and coins"))
  add(breakdown, "p", t("यो फोनमा अभ्यास गणना मात्र हो। सबै फोन सिङ्क गरेपछि पोर्टलमा खाताअनुसार गन्नुहोस्।",
    "Private worksheet on this phone. After syncing, settle each account in the portal."))
  const grid = add(breakdown, "div")
  grid.style.cssText = "display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:.5rem"
  const fields = {}
  for (const note of [...notes, "other"]) {
    const field = add(add(grid, "label", note === "other" ? t("अन्य रु","Other NPR") : "NPR " + note), "input")
    fields[note] = field
    field.dataset.note = note
    field.autocomplete = "off"
    field.inputMode = note === "other" ? "decimal" : "numeric"
    field.oninput = calculate
  }
  const summary = add(breakdown, "p")
  const save = add(breakdown, "button", t("फोनमा गणना सुरक्षित गर्नुहोस्","Save worksheet on phone"))
  function values() {
    return Object.fromEntries(Object.entries(fields).map(([k, field]) => [k, field.value]))
  }
  function calculate() {
    const current = values()
    const counted = countNotes(current, current.other)
    input.value = counted ? rupees(counted.total) : ""
    summary.textContent = counted ? t("जम्मा","Total") + " · NPR " + input.value : t("सङ्ख्या जाँच्नुहोस्।","Check quantities.")
    check()
  }
  function restore(draft) {
    for (const [key, field] of Object.entries(fields)) field.value = draft?.[key] ?? ""
    summary.textContent = ""
    if (Object.values(fields).some(field => field.value)) calculate()
  }
  save.onclick = () => {
    const current = values()
    calculate()
    if (input.value) saveDraft(select.value, current)
  }
  restore(Object.keys(working).length ? working : pack.cashDrafts?.[scope])
  select.onchange = () => { input.value = ""; restore(pack.cashDrafts?.[select.value]); check() }
  input.oninput = () => { restore({}); check() }
  check()
}
