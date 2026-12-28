import { bothNames } from "./names.js"
import { offlineFilesAvailable, rehearse, splitRoster } from "./rehearsal.js"
import { householdHint, householdSearch } from "./household-search.js"
import { display } from "./sagun.js"
import { commonAmounts, parseCash, rupees } from "./cash.js"
import { fieldDesk, queueCounts } from "./field.js"
import { renderReadiness } from "./readiness.js"
import { earlierExchanges, referenceLines } from "./exchange.js"
import { bytes, derive, readRecorder, recorderStorage as storageKey, session } from "./device.js"
import { appendItem, readItems, hasOutstanding, needsUpload, renderCorrections, uploadCorrections } from "./corrections.js"
import { paise, exportLedger, itemText, printHandover, printRegister, receipt } from "./exports.js"
import { archive, displayHistory } from "./history.js"

let offlineUnlock = false
let lockPending = false
const params = new URLSearchParams(location.search)
const english = params.get("lang") === "en"
const t = (ne, en) => english ? en : ne
const { api, identity } = session(t)
const byId = id => document.getElementById(id)
const label = (id, ne, en) => { byId(id).textContent = t(ne, en) }
const status = message => { byId("status").textContent = message }
const enc = new TextEncoder()
let key, salt, pack, snapshot, busy = false
const historyMode = params.get("history") === "1"
const requested = params.get("community")
const validGroup = /^[\w-]+$/.test(requested ?? "")

document.documentElement.lang = english ? "en" : "ne"
label("title", "अफलाइन योगदान दर्ता", "Offline contribution register")
byId("myFamily").href = "./family.html?lang=" + t("ne", "en")
label("myFamily", "मेरो परिवार", "My household")
label("back", "पोर्टल", "Portal")
byId("back").href = "/portal?lang=" + (english ? "en" : "ne")
if(validGroup){
  const back=new URLSearchParams({lang:english?"en":"ne",community:requested})
  if(/^\d+$/.test(params.get("event"))) back.set("event",params.get("event"))
  byId("back").href="/portal?"+back
}
const alternate = new URL(location.href)
alternate.searchParams.set("lang", english ? "ne" : "en")
byId("language").href = alternate.href
label("language", "English", "नेपाली")
label("phoneLabel", "फोनको नाम (ऐच्छिक)", "Phone label (optional)")
label("finish", "सिङ्क गरी दर्ता सक्नुहोस्", "Sync and finish recording")
label("passLabel", "यस फोनको दर्ता खोल्ने पासफ्रेज", "Device register passphrase")
label("familySearchLabel", "सदस्य, क्षेत्र, शाखा वा कोड खोज्नुहोस्", "Search by member, area, branch or code")
label("familyLabel", "योगदान दिने परिवार", "Contributing family")
label("nameLabel", "रकम वा जिन्सी बुझाउने व्यक्ति", "Person handing over the money")
label("amountLabel", "प्राप्त रकम (रु.)", "Amount received (NPR)")
label("amountHint", "उदाहरण ५०० वा ५००.५०। जिन्सी मात्र भए खाली छोड्नुहोस्।", "Enter 500 or 500.50. Leave blank for goods only.")
label("save", "यस फोनमा सुरक्षित गर्नुहोस्", "Save on this device")
label("entriesTitle", "यस फोनका प्रविष्टिहरू", "Entries on this device")
label("sync", "अहिले सिङ्क गर्नुहोस्", "Sync now")
label("lock", "दर्तामा ताला लगाउनुहोस्", "Lock register")
label("remove", "यस फोनबाट दर्ता हटाउनुहोस्", "Remove register from device")

label("installLabel", "फोनमा राखेर अफलाइन कसरी चलाउने?", "How to use this register offline")
label("installText", "इन्टरनेट हुँदा ब्राउजरबाट गृह स्क्रिनमा थप्नुहोस्। यही उपकरणमा इतिहास वा समारोह डाउनलोड गर्नुहोस्। इन्टरनेट बन्द गरेर फेरि खोली जाँच्नुहोस्। इन्टरनेट फर्किएपछि दर्ता खोलेर सिङ्क गर्नुहोस्। सिङ्क हुनुअघि ब्राउजरको डाटा नमेट्नुहोस्।", "Install or add to your home screen from the browser menu. Download history or a ceremony on this device while connected. Test reopening offline. Reconnect and unlock to sync. Do not clear site data before syncing.")
label("install", "फोनमा राख्नुहोस्", "Install register")
window.addEventListener("beforeinstallprompt", event => {
  event.preventDefault()
  byId("install").hidden = false
  byId("install").onclick = async () => {
    byId("install").hidden = true
    await event.prompt()
  }
})
const checkPanel=byId("offline-check")
label("offlineLabel","अफलाइन तयारी","Offline readiness")
label("checkAgain","फेरि जाँच्नुहोस्","Check again")
label("syncCheck","अहिले सिंक गर्नुहोस्","Sync register")
checkPanel.open=location.hash==="#offline-check"
checkPanel.ontoggle=checkReadiness
byId("checkAgain").onclick=checkReadiness
byId("syncCheck").onclick=()=>run(sync)
let checkVersion=0

async function checkReadiness(){
  const version=++checkVersion
  if(!pack || !checkPanel.open) return
  const root=byId("offlineReport")
  root.textContent=t("अफलाइन फाइल जाँचिँदै…","Checking saved files…")
  byId("syncCheck").hidden=!navigator.onLine
  const files=await offlineFilesAvailable()
  let saved=false,historySaved=false
  try{
    const stored=await readRecorder(JSON.parse(localStorage.getItem(storageKey)),key)
    saved=JSON.stringify(stored)===JSON.stringify(pack)
    if(saved && pack.history){
      const copy=await archive("load",key)
      historySaved=copy?.community===pack.community && copy.owner===pack.owner && !!copy.as_of
    }
  }catch{ /* Missing or unreadable storage must never pass the check. */ }
  if(version!==checkVersion || !checkPanel.open) return
  const {pending,review}=queueCounts(pack)
  const ceremony=pack.ceremony
  const date=value=>value?new Date(value).toLocaleString(english?"en-GB":"ne-NP",{
    timeZone:"Asia/Kathmandu",dateStyle:"medium",timeStyle:"short",
  })+" NPT":t("पुष्टि भएको छैन","Not confirmed")
  const issues=[]
  if(!files) issues.push(t("अफलाइन फाइल अपूरा छन्। अनलाइन खोलेर फेरि जाँच्नुहोस्।","Offline files unconfirmed. Reopen online and check again."))
  if(!saved) issues.push(t("सुरक्षित प्रति जाँच्न सकिएन। यो पृष्ठ बन्द नगरी सिंक गर्नुहोस्।","Saved copy unconfirmed. Keep this page open and sync before leaving."))
  if(!pack.eventId) issues.push(t("रेकर्ड गर्न समारोह छान्नुहोस्।","Choose an open ceremony to record contributions."))
  else if(pack.closed || ceremony?.read_only_register || pack.device?.finished_at || pack.device?.released_by)
    issues.push(t("यो फोनमा रेकर्ड बन्द छ।","Recording is closed on this phone."))
  else if(pack.finishing) issues.push(t("रेकर्ड बन्द भएको पुष्टि गर्न सिंक गर्नुहोस्।","Sync to confirm whether recording has finished."))
  else if(!pack.device?.id || !ceremony || !pack.families?.length)
    issues.push(t("अनलाइन सिंक गरी फोन र परिवार सूची जाँच्नुहोस्।","Sync online to confirm phone registration and the household list."))
  const invited=ceremony?.readiness?.expected
  if(invited && !splitRoster(ceremony,pack.families ?? [],1))
    issues.push(t("निमन्त्रणा सूची जाँचेर फेरि सिङ्क गर्नुहोस्।","Check the invitation list and sync this phone again."))
  if(pack.history && !historySaved) issues.push(t("इतिहास फेरि डाउनलोड गर्नुहोस्।","Download the missing history again."))
  if(review) issues.push(t("बाझिएका विवरण जाँच्नुहोस्।","Review conflicting receipts or corrections."))
  if(pending) issues.push(t("इन्टरनेट आएपछि सिंक गर्नुहोस्।","Sync saved changes when connected."))
  root.replaceChildren()
  function add(parent,tag,text=""){
    const node=document.createElement(tag)
    node.textContent=text
    parent.append(node)
    return node
  }
  const heading=add(root,"h3",issues.length?t("जाँच गर्न बाँकी","Needs attention"):
    offlineUnlock?t("अफलाइन रेकर्ड गर्न तयार","Ready for offline recording"):t("फोनमा सुरक्षित भयो","Saved on this phone"))
  heading.toggleAttribute("data-warning",!!issues.length)
  add(root,"p",[pack.community,ceremony?.recipient,ceremony?.date&&display(ceremony.date),pack.device?.label].filter(Boolean).join(" · "))
  for(const issue of issues) add(root,"p",issue)
  if(!issues.length && !offlineUnlock) add(root,"p",t("इन्टरनेट बन्द गरी पृष्ठ फेरि खोलेर पासफ्रेजले खोल्नुहोस्।","Test before travelling. Turn off Wi-Fi and mobile data, reload this page and unlock it again."))
  const list=add(root,"dl")
  function line(name,value){
    const row=add(list,"div")
    add(row,"dt",name)
    add(row,"dd",typeof value==="number"?value.toLocaleString(english?"en-IN":"ne-NP"):value)
  }
  const verified=value=>value?t("ठीक छ","Verified"):t("पुष्टि भएन","Unconfirmed")
  line(t("अफलाइन फाइल","Offline files"),verified(files))
  line(t("इन्क्रिप्ट गरिएको प्रति","Encrypted register"),verified(saved))
  line(t("परिवार","Households"),pack.families?.length??snapshot?.families?.length??0)
  if(pack.eventId){
    if(invited) {
      line(t("निमन्त्रित घर","Invited households"),invited.length)
      const assigned=new Set(pack.device?.assigned_families ?? [])
      line(t("यस फोनमा तोकिएका घर","Assigned to this phone"),invited.filter(id=>assigned.has(id)).length)
    }
    line(t("सिंक भएका रसिद","Synced receipts"),pack.received.length)
    line(t("पछिल्लो सफल सिंक","Last successful sync"),date(pack.device?.synced_at))
  }
  line(t("सिंक गर्न बाँकी","Pending uploads"),pending)
  line(t("जाँच्नुपर्ने","Conflicts"),review)
  if(pack.history) line(t("परिवारको इतिहास","Family history"),historySaved?date(snapshot?.as_of):verified(false))
  if(pack.downloadedAt) line(t("डाउनलोड समय","Downloaded"),date(pack.downloadedAt))
}

function connection() {
  showQueue()
  void checkReadiness()
  byId("connection").textContent = navigator.onLine ? "" :
    t("अफलाइन · यस उपकरणमा सुरक्षित विवरण मात्र देखिन्छ।", "Offline · Only the saved device copy is available.")
}
connection()
window.addEventListener("offline", connection)
window.addEventListener("online", connection)

function bytesToText(bytes) {
  // Chunk before spreading. Family registers can exceed the argument limit.
  let text = ""
  for (let start = 0; start < bytes.length; start += 8192) {
    text += String.fromCharCode(...bytes.subarray(start, start + 8192))
  }
  return btoa(text)
}
async function persist(next) {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, enc.encode(JSON.stringify(next)))
  try {
    const pendingFor = hasOutstanding(next) ? next.path : null
    localStorage.setItem(storageKey, JSON.stringify({ pendingFor, salt: bytesToText(salt), iv: bytesToText(iv), data: bytesToText(new Uint8Array(ciphertext)) }))
  } catch {
    throw Error(t("फोनमा सुरक्षित गर्न सकिएन। भण्डारण जाँच गर्नुहोस्।", "Device save failed. Check available browser storage."))
  }
  pack = next
}

async function fetchHistory(group, owner) {
  const data = await api("communities/" + group + "/history")
  if (data.owner !== owner || data.community !== group) throw Error(t("खाता जाँच्नुहोस्।", "Check the signed-in account."))
  return data
}

async function downloadHistory() {
  const next = await fetchHistory(pack.community, pack.owner)
  await archive("save", key, next)
  if (!pack.history) await persist({ ...pack, history: true })
  snapshot = next
  status(t("इतिहास यो उपकरणमा सुरक्षित भयो।", "History saved for offline use."))
}

let dayMode = params.get("mode") === "day"
label("toEntry","दर्ता","Record")
label("toReceipts","रसिद","Receipts")
label("toCash","नगद","Cash")
byId("toEntry").onclick = () => byId("familySearch").focus()
function reveal(id) {
  const panel = byId(id)
  if (!panel) return
  panel.open = true
  panel.querySelector("summary").focus()
  panel.scrollIntoView({block:"start"})
}
byId("toReceipts").onclick = () => reveal("recent")
byId("toCash").onclick = () => reveal("cashCheck")

function showQueue() {
  if (!pack?.eventId) return
  const {pending,review}=queueCounts(pack)
  const number = n => english ? String(n) : String(n).replace(/\d/g, d => "०१२३४५६७८९"[d])
  byId("network").textContent = navigator.onLine ? t("अनलाइन","Online") : t("अफलाइन","Offline")
  byId("queueBar").classList.toggle("attention", !navigator.onLine || !!(pending + review))
  byId("queueState").textContent = [
    pending ? number(pending) + t(" सिङ्क बाँकी"," pending") : "",
    review ? number(review) + t(" जाँच बाँकी"," to review") : "",
  ].filter(Boolean).join(" · ") || t("सिङ्क गर्न बाँकी छैन","Nothing queued")
}

// The shortcut is local to this phone and ceremony. Never copy a disputed amount.
function latestReceipt() {
  const local = pack.entries.at(-1)
  if (!local || local.state === "review") return null
  return local.state === "synced" ? pack.received.find(row => row.family === local.family) : local
}

function cashLabel(amount) {
  return "NPR " + (english ? amount : String(amount).replace(/\d/g, d => "०१२३४५६७८९"[d]))
}

function updateDraft() {
  const form = byId("record")
  const family = pack.families.find(home => home.id === Number(byId("family").value))
  const name = byId("name").value.trim()
  const amount = byId("amount").value.trim()
  const goods = byId("goods").children.length
  form.classList.toggle("chosen", !!family || !!name || !!amount || !!goods)
  const repeat = byId("repeatCash")
  const last = latestReceipt()
  repeat.hidden = !family || !!amount || !last || !Number(last.amount) || !!pack.corrections?.some(change=>change.family===last.family)
  if (!repeat.hidden) repeat.textContent = t("अघिल्लो रकम राख्नुहोस्","Use last amount") + " · " + cashLabel(last.amount)
  const shortcuts = byId("commonCash")
  shortcuts.hidden = true
  if (family && !amount) {
    const amounts = commonAmounts(pack.received, pack.entries, pack.corrections ?? [])
      .filter(value => !dayMode || repeat.hidden || Number(value) !== Number(last.amount)).slice(0,3)
    shortcuts.replaceChildren()
    shortcuts.hidden = !amounts.length
    const caption = document.createElement("small")
    caption.textContent = t("यस समारोहमा प्रचलित रकम (ऐच्छिक)", "Common amounts at this ceremony (optional)")
    shortcuts.append(caption)
    for (const value of amounts) {
      const button = document.createElement("button")
      button.type = "button"
      button.textContent = cashLabel(value)
      button.onclick = () => {
        const field = byId("amount")
        if (field.value.trim()) return
        field.value = value
        updateDraft()
        field.focus()
        field.select()
      }
      shortcuts.append(button)
    }
  }
  const preview = byId("checkEntry")
  preview.hidden = !family || (!amount && !goods)
  if (preview.hidden) return
  const value = parseCash(amount || "0")
  const money = value === null || paise(value) > 999999999999n ? t("रकम जाँच्नुहोस्","Check amount") : cashLabel(rupees(paise(value)))
  preview.textContent = [family.code, name || t("दिनेको नाम लेख्नुहोस्","Enter giver’s name"), money,
    goods ? t("सामान","Items") + " · " + goods : ""].filter(Boolean).join(" · ")
}

byId("record").addEventListener("input", updateDraft)
new MutationObserver(() => { if (pack?.eventId) updateDraft() }).observe(byId("goods"), {childList:true})
byId("repeatCash").onclick = () => {
  const last = latestReceipt()
  const input = byId("amount")
  if (!last || input.value.trim() || byId("repeatCash").hidden) return
  input.value = last.amount
  updateDraft()
  input.focus()
  input.select()
}

function showLastEntry() {
  const box = byId("lastEntry")
  const row = pack.entries.at(-1)
  box.replaceChildren()
  box.hidden = !row
  if (!row) return
  const home = pack.families.find(f => f.id === row.family)
  const shown = latestReceipt() ?? row
  box.classList.toggle("review",row.state === "review")
  const heading = document.createElement("strong")
  const state = row.state === "review" ? t("जाँच्नुहोस्","Needs review") :
    row.state === "synced" ? t("सिङ्क भयो","Synced") : t("फोनमा सुरक्षित","Saved on phone")
  heading.textContent = [t("पछिल्लो दर्ता","Last entry"),home?.code,state].filter(Boolean).join(" · ")
  const details = document.createElement("span")
  details.textContent = [shown.contributor,cashLabel(shown.amount),itemText(shown.items)].filter(Boolean).join(" · ")
  box.append(heading,details)
  if (row.state === "review") {
    const link = document.createElement("a")
    link.href = "#lastConflict"
    link.textContent = t("विवरण तुलना गर्नुहोस्","Compare entries")
    box.append(link)
  }
}

function layout() {
  const form = byId("record")
  byId("eventTitle").textContent = pack.community + " · " + (dayMode && pack.ceremony?.recipient ? pack.ceremony.recipient : pack.title)
  const tools = byId("dayTools")
  const actions = byId("phoneActions")
  document.body.classList.toggle("day", dayMode)
  byId("queueBar").hidden = !dayMode
  byId("dayControls").hidden = !dayMode
  byId("toEntry").hidden = form.hidden
  byId("toReceipts").hidden = !byId("recent")
  byId("toCash").hidden = !byId("cashCheck")
  byId("changeMode").textContent = dayMode ? t("पूरा विवरण","Full register") : t("समारोह दर्ता","Ceremony-day mode")
  if (dayMode && form.previousElementSibling !== byId("dayControls")) {
    byId("dayControls").after(form)
    tools.append(byId("sync"))
    byId("fieldDesk").after(byId("phoneStatus"))
  } else if (!dayMode && form.previousElementSibling !== byId("handoverPriority")) {
    byId("handoverPriority").after(form)
    actions.insertBefore(byId("sync"), byId("lock"))
    byId("dayControls").after(byId("phoneStatus"))
  }
  showQueue()
}

byId("changeMode").onclick = () => {
  dayMode = !dayMode
  const current = new URL(location.href)
  current.searchParams.set("mode", dayMode ? "day" : "full")
  alternate.searchParams.set("mode", dayMode ? "day" : "full")
  byId("language").href = alternate.href
  history.replaceState(null,"",current)
  layout()
}

function render() {
  displayHistory(snapshot, pack, t)
  if (!pack) return
  byId("gate").hidden = true
  byId("desk").hidden = false
  void checkReadiness()
  if (pack.history && !pack.eventId) label("title", "परिवारको सहयोग इतिहास", "Family contribution history")
  byId("ceremonyDesk").hidden = !pack.eventId
  byId("downloadHistory").hidden = !!snapshot || !!pack.ceremony?.collection_only
  byId("choose").hidden = true
  byId("remove").disabled = hasOutstanding(pack)
  if (!pack.eventId) {
    if (snapshot) {
      const options = snapshot.ceremonies.filter(c => c.gift_cost === null)
      const picker = byId("chooseEvent")
      picker.replaceChildren(new Option("-", ""))
      for (const c of options) picker.add(new Option(c.date + " · " + c.recipient, String(c.id)))
      if (options.some(c => String(c.id) === params.get("event"))) picker.value = params.get("event")
      byId("choose").hidden = !!snapshot.read_only_register || options.length === 0
    }
    return
  }
  const ceremony = pack.ceremony ?? snapshot?.ceremonies.find(c => String(c.id) === pack.eventId)
  if (ceremony) {
    const host = pack.families.find(f => f.id === ceremony.host)
    byId("hostLabel").textContent = [display(ceremony.date),host?.code,host?.representative].filter(Boolean).join(" · ")
  }
  renderReadiness(byId("readiness"), ceremony, pack.families, pack.received, t, pack)
  const finished = !!pack.device?.finished_at || !!pack.finishing
  const practice = byId("practiceOpen")
  practice.hidden = !ceremony || finished || pack.closed
  practice.textContent = t("टोली र हस्तान्तरण अभ्यास","Practice and team lists")
  practice.onclick = () => rehearse(byId("practice"), ceremony, pack.families, pack.device, offlineUnlock, t)
  if (practice.hidden && byId("practice").open) byId("practice").close()
  byId("finish").hidden = finished || pack.closed || !pack.eventId
  byId("phoneStatus").textContent = pack.device ?
    "#" + pack.device.id + " · " + pack.device.label + " · " + (pack.device.released_by ?
      t("प्रशासकले बन्द गरे", "Released by owner") : finished ? t("दर्ता सकियो", "Recording finished") :
      t("हस्तान्तरण अघि यो फोनको दर्ता सक्नुहोस्।", "Finish recording on this phone before handover.")) :
    t("फोन दर्ता भएको छैन। अनलाइन भएर सिङ्क गर्नुहोस्।", "Phone not registered yet. Sync online before handover.")
  if (pack.closed) label("phoneStatus", "दर्ता बन्द छ।", "Register closed.")
  else if (pack.finishing) label("phoneStatus","दर्ता बन्द भएको जाँच्न सिङ्क गर्नुहोस्।","Finish unconfirmed. Sync to check this phone.")
  const priority = byId("handoverPriority")
  priority.replaceChildren()
  if (ceremony?.requires_verifier) {
    const title = document.createElement("strong")
    title.textContent = t("हस्तान्तरण जाँच्ने व्यक्ति", "Handover verifiers")
    priority.append(title)
    for (const v of ceremony.verifiers) {
      const row = document.createElement("div")
      row.textContent = v.priority + ". " + v.name + " · " + v.code + (v.principal ? " → " + v.principal : "")
      priority.append(row)
    }
    const note = document.createElement("small")
    note.textContent = t("सिङ्क गरेर पोर्टलमा पुष्टि गर्नुहोस्।", "Sync and confirm the current list in the portal.")
    priority.append(note)
  } else if (ceremony?.verifier_label) {
    priority.textContent = t("जाँच्ने व्यक्ति", "Verified by") + " · " + ceremony.verifier_label
  }
  const receipts = byId("receipts")
  receipts.replaceChildren()
  byId("ceremonyExports").hidden = !ceremony || !pack.received.length
  if (ceremony && pack.received.length) {
    label("exportNote", "सिङ्क भएका विवरण मात्र। फाइल गोप्य राख्नुहोस्।", "Synced entries only. Keep exported files private.")
    label("receiptLabel", "रसिदहरू", "Confirmed receipts")
    label("excelCeremony", "समारोहको एक्सेल डाउनलोड गर्नुहोस्", "Download ceremony Excel")
    label("pdfCeremony", "दर्ता छाप्नुहोस् वा PDF राख्नुहोस्", "Print register or save PDF")
    const copy = byId("handoverCopy")
    copy.hidden = !pack.finalSnapshot || ceremony.gift_cost == null || ceremony.collection_only || hasOutstanding(pack)
    copy.textContent = t("हस्तान्तरण पत्र छाप्नुहोस्","Print handover")
    copy.onclick = () => printHandover(t, pack.community, ceremony, pack.received, pack.families)
    byId("pdfCeremony").onclick = () => printRegister(t, pack.community, ceremony, pack.received, pack.families)
    byId("excelCeremony").onclick = () => exportLedger(t, pack.community, pack.families, [{ ceremony, rows: pack.received }])
    for (const row of pack.received) {
      const button = document.createElement("button")
      const code = pack.families.find(f => f.id === row.family)?.code ?? "#" + row.family
      button.textContent = [code, row.contributor, row.amount,itemText(row.items)].filter(Boolean).join(" · ")
      button.onclick = () => receipt(t, pack.community, ceremony, row, pack.families)
      receipts.append(button)
    }
  }
  byId("corrections").hidden=pack.closed || finished || !!ceremony?.collection_only || !!ceremony?.read_only_register
  if(!pack.closed && !finished && !ceremony?.collection_only && !ceremony?.read_only_register) renderCorrections(pack, t, change => run(async () => {
    await persist({ ...pack, corrections: [...(pack.corrections ?? []), change] })
    status(t("संशोधन सुरक्षित भयो। सिङ्क भएपछि मात्र जम्मा बदलिन्छ।", "Correction saved. Totals change only after sync."))
    if (navigator.onLine) await sync(false)
  }), change => run(async () => {
    if (!confirm(t("यो संशोधन हटाएर सर्भरको विवरण राख्ने?", "Discard this correction and keep the server entry?"))) return
    await persist({ ...pack, corrections: pack.corrections.filter(c => c.family !== change.family) })
    status(t("सर्भरको विवरण राखियो।", "Kept the server entry."))
  }))
  const used = new Set([...pack.received.map(e => e.family), ...pack.entries.map(e => e.family)])
  const select = byId("family")
  const available = pack.families.filter(f => f.id!==ceremony?.host && !used.has(f.id))
  const search = byId("familySearch")
  function reference(){
    const home=available.find(f=>f.id===Number(select.value))
    const use=byId("useName")
    use.hidden=!home?.representative
    use.textContent=home ? t("प्रतिनिधिको नाम राख्नुहोस्","Use representative") + " · " + home.representative : ""
    use.onclick=()=>{if(home){byId("name").value=home.representative;updateDraft();byId("amount").focus()}}
    const aside=byId("previous")
    aside.replaceChildren()
    const family=Number(select.value)
    aside.hidden=ceremony?.collection_only || !family || !ceremony?.host
    if(aside.hidden) return
    if(!snapshot) {
      aside.textContent=t("अघिल्लो योगदान हेर्न अनलाइन हुँदा पारिवारिक विवरण सेभ गर्नुहोस्।","Use Save family history offline while connected to see earlier exchanges.")
      return
    }
    const familiesById=new Map(pack.families.map(f=>[f.id,f]))
    const names=id=>familiesById.get(id)?.representative??"#"+id
    const kinds={marriage:t("विवाह","Marriage"),chhewar:t("छेवर","Chhewar"),gufa_basne:t("गुफा बस्ने","Gufa Basne"),other:t("अन्य","Other")}
    const rows=earlierExchanges(snapshot.ceremonies,snapshot.contributions,family,ceremony.host,ceremony.date)
    const title=document.createElement("strong")
    title.textContent=names(family)+t(" को हिसाब · "," · Previous exchanges with ")+names(ceremony.host)
    aside.append(title)
    for(const line of referenceLines(t,kinds,rows)){
      const p=document.createElement("p")
      p.textContent=line
      aside.append(p)
    }
  }
  const lookup = householdSearch(available,ceremony?.readiness)
  const recorded = householdSearch(pack.families.filter(home => used.has(home.id)),ceremony?.readiness)
  const suggestions = byId("suggestions")
  const hasDraft = () => !!(byId("name").value || byId("amount").value || byId("goods").children.length)
  let chosen = select.value
  label("resetDraft","अधुरो विवरण हटाउनुहोस्","Clear unsaved entry")
  byId("resetDraft").onclick = () => {
    if (hasDraft() && !confirm(t("यो अधुरो विवरण हटाउने?", "Clear this unsaved entry?"))) return
    byId("record").reset()
    byId("goods").replaceChildren()
    chosen = ""
    filterFamilies()
    status("")
    search.focus()
  }
  function choose(id) {
    if (chosen && chosen !== String(id) && hasDraft()) {
      select.value = chosen
      updateDraft()
      status(t("पहिले खुला विवरण जाँच्नुहोस्।","Check the current entry before switching households."))
      return
    }
    search.value = ""
    chosen = String(id)
    filterFamilies()
    if (dayMode && chosen) panel.open = false
    select.focus()
  }
  const panel = byId("assignedHomes")
  const assigned = new Set(pack.device?.assigned_families ?? [])
  const remaining = available.filter(home => assigned.has(home.id))
  panel.hidden = !assigned.size || finished || pack.closed
  panel.replaceChildren()
  if (!panel.hidden) {
    const title = document.createElement("summary")
    title.textContent = t("यो फोनका घर · सिङ्क भयो","Assigned here · synced") + " " +
      pack.received.filter(row => assigned.has(row.family)).length + "/" + assigned.size
    const hint = document.createElement("p")
    hint.textContent = t("पछिल्लो सिङ्कको सूची। बाँकी घर छान्नुहोस् वा तल सबै घर खोज्नुहोस्।",
      "Last synced list. Choose a remaining household or search all households below.")
    panel.append(title,hint)
    if (pack.families.filter(home => assigned.has(home.id)).length !== assigned.size) {
      hint.textContent = t("केही घर भेटिएनन्। व्यवस्थापकसँग जाँच्नुहोस्।","Some assigned households are missing. Check with the owner.")
    }
    for (const home of remaining) {
      const button = document.createElement("button")
      button.type = "button"
      button.textContent = home.code + " · " + bothNames(home.representative,home.alternate_name)
      button.onclick = () => choose(home.id)
      panel.append(button)
    }
  }
  select.onchange = () => choose(select.value)
  function filterFamilies() {
    const matches = lookup(search.value)
    const retained = available.find(f => String(f.id) === chosen)
    const keep = retained && hasDraft()
    select.replaceChildren(new Option(t("घर छान्नुहोस्","Choose a household"), ""))
    const label = f => [f.code,bothNames(f.representative,f.alternate_name),householdHint(f,ceremony?.readiness,search.value,t)].filter(Boolean).join(" · ")
    if (chosen && !retained && hasDraft()) select.options[0].text = t("पहिलेको रसिद जाँच्नुहोस्","Check existing receipt")
    if (keep && !matches.includes(retained)) select.add(new Option(label(retained), chosen))
    for (const home of matches) select.add(new Option(label(home), String(home.id)))
    if (keep || matches.includes(retained)) select.value = chosen
    else if (!hasDraft()) chosen = ""
    suggestions.replaceChildren()
    suggestions.hidden = !search.value.trim()
    if (!suggestions.hidden) {
      const message = document.createElement("small")
      message.textContent = matches.length ? t("मिलेका घर","Matches") + " · " + matches.length :
        t("बाँकी घर भेटिएन। रसिदमा पनि हेर्नुहोस्।","No available household. Check receipts too.")
      suggestions.append(message)
      const existing = recorded(search.value)
      if (!matches.length && existing.length) message.textContent = t("दर्ता भइसकेको छ","Already recorded")
      for (const home of matches.slice(0,4)) {
        const button = document.createElement("button")
        button.type = "button"
        button.textContent = label(home)
        button.onclick = () => choose(home.id)
        suggestions.append(button)
      }
      for (const home of existing.slice(0,3)) {
        const button = document.createElement("button")
        button.type = "button"
        button.className = "recorded"
        button.textContent = label(home) + " · " + t("दर्ता भइसक्यो","Already recorded")
        button.onclick = () => {
          const local = pack.entries.find(row => row.family === home.id)
          const confirmed = pack.received.find(row => row.family === home.id)
          if (local?.state === "review") {
            byId("entries").querySelector('[data-family="' + home.id + '"]')?.scrollIntoView({block:"center"})
          } else if (ceremony && (confirmed || local?.state === "pending")) {
            receipt(t, pack.community, ceremony, confirmed ?? local, pack.families)
          }
        }
        suggestions.append(button)
      }
    }
    reference()
    updateDraft()
  }
  search.oninput = filterFamilies
  filterFamilies()
  byId("record").hidden = finished || pack.closed || available.length === 0
  fieldDesk(byId("fieldDesk"), ceremony, pack, t, byId("record").hidden ? null : choose, (scope, values) => run(async () => {
    await persist({ ...pack, cashDrafts: { ...pack.cashDrafts, [scope]: values } })
    status(t("गणना यस फोनमा सुरक्षित भयो।", "Worksheet saved on this phone."))
  }))
  layout()
  showLastEntry()
  const list = byId("entries")
  list.replaceChildren()
  for (const row of pack.entries) {
    const item = document.createElement("li")
    item.dataset.family = String(row.family)
    if (row === pack.entries.at(-1) && row.state === "review") item.id = "lastConflict"
    const family = pack.families.find(f => f.id === row.family)
    const state = row.state === "synced" ? t("सिङ्क भयो", "Synced") : row.state === "review" ?
      t("जाँच आवश्यक", "Needs review") : t("फोनमा सुरक्षित", "Saved on device")
    const shown = row.state === "synced" ? pack.received.find(r => r.family === row.family) ?? row : row
    item.textContent = [family?.code, shown.contributor, "NPR " + shown.amount,itemText(shown.items),state].filter(Boolean).join(" · ")
    if (row.state === "pending" && ceremony) {
      const slip = document.createElement("button")
      slip.textContent = t("अस्थायी निस्सा", "Provisional slip")
      slip.onclick = () => receipt(t, pack.community, ceremony, row, pack.families)
      item.append(slip)
    }
    if (row.state === "review") {
      const reason = document.createElement("p")
      const current = pack.received.find(r => r.family === row.family)
      reason.textContent = current ? t("सर्भरमा", "Server record") + " · " + current.contributor + " · NPR " + current.amount+" "+itemText(current.items) :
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
  byId("remove").disabled = hasOutstanding(pack) || (!!pack.eventId && !pack.closed && !pack.device?.finished_at)
}

async function run(operation) {
  if (busy || lockPending) return
  busy = true
  byId("desk").setAttribute("aria-busy","true")
  for (const button of document.querySelectorAll("button")) button.disabled = true
  try { await operation() }
  catch (error) {
    status(error instanceof TypeError || error.name === "TimeoutError" ?
      t("सर्भरसँग सम्पर्क भएन। फोनमा सुरक्षित प्रविष्टि पछि सिङ्क हुन्छ।", "Server unreachable. Saved entries stay on this device for retry.") : error.message)
  } finally {
    busy = false
    if (lockPending) location.reload()
    byId("desk").removeAttribute("aria-busy")
    label("sync","अहिले सिङ्क गर्नुहोस्","Sync now")
    for (const button of document.querySelectorAll("button")) button.disabled = false
    render()
  }
}

label("onlineHistory", "अनलाइन मात्र हेर्नुहोस्", "View online only")
label("chooseLabel", "खुला समारोह", "Open ceremony")
label("chooseButton", "यस समारोहमा सहयोग लेख्नुहोस्", "Start recording this ceremony")
label("downloadHistory", "परिवारको इतिहास अफलाइन राख्नुहोस्", "Save family history offline")

byId("onlineHistory").onclick = () => run(async () => {
  snapshot = await fetchHistory(requested, await identity())
  status(t("अनलाइन मात्र। अफलाइन राख्न पासफ्रेज प्रयोग गर्नुहोस्।", "Online view only. Use a passphrase to keep an offline copy."))
})
byId("downloadHistory").onclick = () => run(downloadHistory)
byId("choose").onsubmit = event => {
  event.preventDefault()
  run(async () => {
    const eventId = byId("chooseEvent").value
    const ceremony = snapshot.ceremonies.find(c => String(c.id) === eventId)
    if (snapshot.read_only_register || !ceremony || ceremony.gift_cost !== null || pack.eventId) return
    const received = snapshot.contributions.filter(row => row.ceremony === ceremony.id)
    const path = "communities/" + pack.community + "/ceremonies/" + eventId + "/contributions"
    await persist({ ...pack, ceremony, title: ceremony.date + " · " + ceremony.recipient, eventId, path,
      families: snapshot.families, received, closed: false, downloadedAt:snapshot.as_of })
    if (navigator.onLine) await sync(false)
    status(t("रजिस्टर खुल्यो। अफलाइन तयारी जाँच्नुहोस्।","Register open. Check offline readiness before leaving."))
  })
}

function prepareGate() {
  const existing = localStorage.getItem(storageKey)
  byId("phoneField").hidden = !!existing
  byId("gate").hidden = false
  byId("onlineHistory").hidden = !historyMode || !validGroup
  if (historyMode) label("title", "परिवारको सहयोग इतिहास", "Family contribution history")
  byId("pass").minLength = existing ? 1 : 10
  byId("pass").autocomplete = existing ? "current-password" : "new-password"
  label("open", existing ? "खोल्नुहोस्" : "समारोह सुरक्षित गर्नुहोस्", existing ? "Unlock register" : "Download ceremony")
  byId("guide").textContent = existing ?
    t("यस फोनको समारोह खोल्न पासफ्रेज हाल्नुहोस्।", "Unlock the ceremony already saved on this device.") :
    t("इन्टरनेट हुँदा समारोह डाउनलोड गर्नुहोस्। कम्तीमा १० अक्षरको पासफ्रेज सम्झनुहोस्।", "Download the ceremony while online. Remember your passphrase of at least 10 characters. It cannot be reset for this local copy.")
  if (existing) label("guide", "यस उपकरणमा सुरक्षित खाता अनलक गर्नुहोस्।", "Unlock the register already saved on this device.")
  if (!existing && !validGroup) {
    byId("unlock").hidden = true
    label("guide", "पहिले अनलाइन पोर्टलमा समुदाय र परिवार छान्नुहोस्।", "Open the portal while connected and choose a family or ceremony to set up this device.")
  }
  if (!existing && historyMode) {
    label("open", "इतिहास अफलाइन राख्नुहोस्", "Download history")
    label("guide", "यस समूहका सबै परिवारको इतिहास सुरक्षित राख्न कम्तीमा १० अक्षरको पासफ्रेज राख्नुहोस्। यो फेरि पाउन सकिँदैन।", "Save this community’s entire history only on a trusted device. Choose at least 10 characters. This passphrase cannot be reset.")
  }
}

byId("unlock").onsubmit = event => {
  event.preventDefault()
  run(async () => {
    const existing = localStorage.getItem(storageKey)
    byId("savedRegister").hidden = true
    snapshot = undefined
    const envelope = existing && JSON.parse(existing)
    salt = envelope ? bytes(envelope.salt) : crypto.getRandomValues(new Uint8Array(16))
    key = await derive(byId("pass").value, salt)
    if (envelope) {
      try {
        const saved = await readRecorder(envelope,key)
        if ((saved.eventId && params.has("event") && params.get("event") !== saved.eventId) ||
            (params.has("community") && requested !== saved.community)) {
          const target = new URL(location.href)
          target.searchParams.set("community", saved.community)
          target.searchParams.delete("event")
          target.searchParams.delete("history")
          target.hash = ""
          if (saved.eventId) target.searchParams.set("event", saved.eventId)
          else target.searchParams.set("history", "1")
          const link = byId("savedRegister")
          link.href = target.href
          link.textContent = [t("सुरक्षित दर्ता खोल्नुहोस्","Open saved register"),saved.community,saved.title].filter(Boolean).join(" · ")
          link.hidden = false
          byId("pass").value = ""
          key = undefined
          status(t("छानिएको दर्ता फरक छ। पहिले सुरक्षित दर्ता खोलेर सिङ्क गर्नुहोस्।",
            "Different register selected. Open and sync the saved register first."))
          return
        }
        pack = saved
        offlineUnlock = !navigator.onLine
      } catch { throw Error(t("पासफ्रेज मिलेन वा प्रतिलिपि खोल्न सकिएन।", "Incorrect passphrase or unreadable device copy.")) }
      if (pack.history) {
        try {
          const cached = await archive("load", key)
          if (cached?.owner === pack.owner && cached.community === pack.community) snapshot = cached
        } catch { /* The queue remains usable if the separate archive was evicted. */ }
      }
    } else if (historyMode && validGroup) {
      const owner = await identity()
      const next = await fetchHistory(requested, owner)
      await archive("save", key, next)
      await persist({ owner, community: requested, entries: [], phone: byId("phone").value.trim(), history: true })
      snapshot = next
      await navigator.storage?.persist?.().catch(() => {})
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
      if (ceremony?.read_only_register) throw Error(t("यो खाताबाट योगदान दर्ता गर्न मिल्दैन।", "This account cannot record contributions."))
      if (!ceremony || ceremony.gift_cost !== null) throw Error(t("यो समारोह बन्द छ।", "This ceremony is closed."))
      await persist({ owner, community, ceremony, title: ceremony.date + " · " + ceremony.recipient, eventId, path, families, received, entries: [], closed: false, downloadedAt:new Date().toISOString(), phone: byId("phone").value.trim() })
      await registerPhone()
      await navigator.storage?.persist?.().catch(() => {})
    }
    byId("pass").value = ""
    status(t("रजिस्टर खुल्यो। अफलाइन तयारी जाँच्नुहोस्।","Register open. Check offline readiness before leaving."))
    if (!pack.eventId) status(t("इतिहास अनलक भयो।", "History unlocked."))
    if (pack.history && !snapshot) status(t("इतिहास फेरि डाउनलोड गर्नुहोस्।", "Download the history again."))
    if (navigator.onLine && existing) await sync()
  })
}

label("addGoods","जिन्सी सामग्री थप्नुहोस्","Add item")
byId("addGoods").onclick=()=>appendItem(byId("goods"),t)

byId("record").onsubmit = event => {
  event.preventDefault()
  run(async () => {
    if (pack.closed || pack.finishing || pack.device?.finished_at) return
    const family = Number(byId("family").value), contributor = byId("name").value.trim()
    if (pack.entries.some(e => e.family === family) || pack.received.some(e => e.family === family)) {
      throw Error(t("यो घरको योगदान दर्ता भइसकेको छ। रसिद जाँच्नुहोस्।","Already recorded for this household. Check its receipt."))
    }
    if (!contributor || family === pack.ceremony?.host || !pack.families.some(f => f.id === family)) {
      throw Error(t("परिवार र नाम जाँच गर्नुहोस्।", "Check the family and contributor name."))
    }
    const items=readItems(byId("goods"))
    const raw = byId("amount").value.trim()
    const value = parseCash(raw || "0")
    if (value === null || paise(value) > 999999999999n) {
      byId("amount").focus()
      throw Error(t("रकम जाँच्नुहोस्। दशमलवपछि बढीमा दुई अङ्क मात्र लेख्नुहोस्।", "Enter a valid amount up to 9999999999.99 with at most two decimal places."))
    }
    const amount = rupees(paise(value))
    if((!items.length && Number(amount)===0)||items.some(i=>!i.name||!i.unit)) throw Error(t("रकम वा सामग्रीको विवरण दिनुहोस्।","Enter cash or complete the item details."))
    const entry = { id: crypto.randomUUID(), family, contributor, amount,items,state:"pending" }
    byId("record").inert = true
    try {
      await persist({ ...pack, entries: [...pack.entries, entry] })
    } finally {
      byId("record").inert = false
    }
    byId("record").reset()
    byId("goods").replaceChildren()
    if (dayMode) {
      showLastEntry()
      updateDraft()
      byId("lastEntry").scrollIntoView({block:"start"})
    }
    status(t("फोनमा सुरक्षित भयो।", "Saved on this device."))
    if (navigator.onLine) await sync(false)
  })
}

async function reportPhone(action) {
  const body = { action, token: pack.token }
  if (action === "register") body.label = pack.phone || t("फोन", "Phone") + " " + pack.token.slice(0, 6)
  const device = await api(pack.path.replace(/contributions$/, "devices"), body)
  await persist({ ...pack, device, finishing: false })
}

async function registerPhone() {
  if (!pack.token) await persist({ ...pack, token: crypto.randomUUID() })
  await reportPhone("register")
}

async function sync(refreshArchive = true) {
  if (!pack) return
  label("sync","सिङ्क हुँदैछ…","Syncing…")
  if (await identity() !== pack.owner) throw Error(t("तयार गर्ने खाताबाट प्रवेश गर्नुहोस्।", "Sign in with the account that downloaded this register."))
  if (!pack.eventId) return downloadHistory()
  const events = await api("communities/" + pack.community + "/ceremonies")
  const ceremony = events.find(e => String(e.id) === pack.eventId)
  // Fetch receipts after checking closure so a new final statement cannot omit a late receipt.
  const received = await api(pack.path)
  await persist({ ...pack, ceremony, received, finalSnapshot: ceremony?.gift_cost != null, closed: !ceremony || ceremony.read_only_register || ceremony.gift_cost !== null })
  if (ceremony?.read_only_register) throw Error(t("यो खाताबाट योगदान दर्ता गर्न मिल्दैन।", "This account cannot record contributions. Unsynced entries remain on this device."))
  if (pack.closed || pack.device?.finished_at) return
  await registerPhone()
  if (pack.device.finished_at) return
  for (const row of pack.entries.filter(e => e.state === "pending")) {
    let update, server
    try {
      server = await api(pack.path, { family: row.family, contributor: row.contributor, amount: row.amount,items:row.items??[], submission_id: row.id, offline_owner: pack.owner, recorder_token: pack.token })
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
  await uploadCorrections(pack, api, persist)
  if (!hasOutstanding(pack)) await reportPhone("sync")
  // A normal save needs just this ceremony's receipts. Refresh the larger
  // archive on unlock, reconnection or a deliberate sync.
  if (pack.history && refreshArchive) await downloadHistory()
  status(hasOutstanding(pack) ?
    t("फरक परेका प्रविष्टि जाँच गर्नुहोस्।", "Review conflicting entries before handover.") : t("सिङ्क पूरा भयो।", "Sync complete."))
}
byId("finish").onclick = () => run(async () => {
  if (!confirm(t("यो फोनको अन्तिम सिङ्क गरी दर्ता बन्द गर्ने?", "Finish this phone after one final sync? This copy will become read-only."))) return
  await sync(false)
  if (hasOutstanding(pack) || pack.closed || pack.device?.finished_at) return
  await persist({ ...pack, finishing: true })
  await reportPhone("finish")
  status(t("यो फोनको दर्ता सकियो।", "Recording finished on this phone."))
})
byId("sync").onclick = () => run(sync)
byId("lock").onclick = () => location.reload()
byId("remove").onclick = () => run(async () => {
  if ((!pack.eventId || pack.closed || pack.device?.finished_at) && !hasOutstanding(pack) && confirm(t("फोनको प्रतिलिपि हटाउने?", "Remove this device copy? Synced records stay in the portal."))) {
    if (pack.history && window.indexedDB) await archive("remove")
    localStorage.removeItem(storageKey)
    location.href = byId("back").href
  }
})
function retry() {
  if (!document.hidden && pack && (needsUpload(pack) || pack.finishing) && navigator.onLine && !document.querySelector("#corrections details[open]")) run(sync)
}
window.addEventListener("online", () => {
  if (document.querySelector("#corrections details[open]")) return
  if (pack?.history) run(sync)
  else if (pack?.eventId && !pack.device) run(sync)
  else retry()
})

setInterval(retry, 30000)
// A hidden handheld register should require unlocking when left unattended.
let hiddenSince = 0
document.addEventListener("visibilitychange", () => {
  if (document.hidden) hiddenSince = Date.now()
  else if (hiddenSince && Date.now() - hiddenSince >= 300000 && (pack || snapshot || busy || !byId("savedRegister").hidden)) {
    // Hide immediately, but let an in-flight encrypted write settle before reload.
    lockPending = true
    document.documentElement.hidden = true
    if (!busy) location.reload()
  } else {
    hiddenSince = 0
    retry()
  }
})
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

