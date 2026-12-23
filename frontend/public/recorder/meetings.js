import { derive, session } from "./device.js"
import { archive } from "./history.js"
import { workbook } from "./workbook.js"

const params = new URLSearchParams(location.search)
const slug = params.get("community")
const en = params.get("lang") === "en"
const t = (ne, english) => en ? english : ne
const el = id => document.getElementById(id)
const status = message => { el("status").textContent = message }
const { identity, api } = session(t)
const slot = "meetings-" + slug
const base = "communities/" + slug
const path = base + "/meetings"
const outcomes = { adopted:t("पारित","Adopted"), rejected:t("अस्वीकृत","Rejected"), deferred:t("स्थगित","Deferred") }
const choices = { yes:t("पक्ष","For"), no:t("विपक्ष","Against"), abstain:t("तटस्थ","Abstain") }
const when = date => new Date(date).toLocaleString(en ? "en-GB" : "ne-NP", {timeZone:"Asia/Kathmandu",dateStyle:"medium",timeStyle:"short"}) + " NPT"
const today = () => new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Kathmandu"}).format(new Date())
const name = f => f.code + " · " + f.representative
const family = id => data.families.find(f => f.id === id) ?? {code:"#"+id, representative:t("ताजा गर्नुहोस्","Refresh register")}
const current = () => data.meetings.find(m => m.id === selected)
const pending = () => data.queue.reduce((n, q) => n + q.families.length, 0)
let data, key, salt, selected, busy = false

document.documentElement.lang = en ? "en" : "ne"
el("heading").textContent = slug + " · " + t("सामुदायिक बैठक","Community meetings")
el("back").textContent = t("पोर्टल","Portal")
el("back").href = "/portal?lang=" + document.documentElement.lang
params.set("lang", en ? "ne" : "en")
el("lang").href = "?" + params
el("lang").textContent = t("English","नेपाली")

function add(parent, tag, text = "", cls = "") {
  const node = document.createElement(tag)
  node.textContent = text
  node.className = cls
  parent.append(node)
  return node
}
function button(parent, text, task) {
  const node = add(parent, "button", text)
  node.type = "button"
  node.onclick = () => run(task)
  return node
}
function field(parent, title, type = "text", max = 160, required = true) {
  const node = add(add(parent, "label", title), type === "textarea" || type === "select" ? type : "input")
  if (node.tagName === "INPUT") node.type = type
  if (type === "textarea") node.rows = 4
  node.required = required
  node.maxLength = max
  return node
}
function options(select, map) {
  for (const [value, label] of Object.entries(map)) select.add(new Option(label,value))
}
function submit(form, text, task) {
  add(form, "button", text).type = "submit"
  form.onsubmit = e => { e.preventDefault(); run(task) }
}
function panel(parent, title) {
  const details = add(parent,"details")
  add(details,"summary",title)
  return add(details,"form")
}
async function run(task) {
  if (busy) return
  busy = true
  el("desk").inert = el("gate").inert = true
  status(t("कृपया पर्खनुहोस्…","Please wait…"))
  try { await task() }
  catch (error) {
    if (data && [401,403,404].includes(error.status)) {
      el("desk").hidden = true
      el("desk").replaceChildren()
      data = key = undefined
      return status(t("मूल खाताबाट पोर्टलमा फेरि लग इन गरी पृष्ठ खोल्नुहोस्।","Reopen this page after signing in through the portal with the assigned account."))
    }
    if (data) {
      const count = el("queueCount")
      if (count) count.textContent = pending()
    }
    status(error.status === 400 ? t("विवरण जाँच्नुहोस्। प्रतिलिपि राखेर फेरि ताजा गर्नुहोस्।","Check the details for duplicates or changed minutes. Copy your edits before refreshing.") :
      t("मूल खाता, पासवाक्य, इन्टरनेट र भण्डारण जाँच्नुहोस्।","Check the original sign-in, passphrase, connection and device storage.") +
      (data?.queue.length ? t(" उपस्थिति यहीँ सुरक्षित छ।"," Attendance remains on this device.") : ""))
  } finally { busy = false; el("desk").inert = el("gate").inert = false }
}
async function save(next) {
  if (key) await archive("save",key,next,slot,salt)
  data = next
}
async function verify() {
  if (await identity() !== data.owner) throw Object.assign(Error(), {status:403})
}
async function snapshot(owner) {
  const [families,meetings] = await Promise.all([api(base+"/families"), api(path)])
  if (await identity() !== owner) throw Error()
  return { owner, families, meetings, queue:[], refreshed:new Date().toISOString() }
}
async function sync() {
  await verify()
  while (data.queue.length) {
    const [item,...rest] = data.queue
    const result = await api(path+"/"+item.id+"/attendance",{owner:data.owner,families:item.families})
    if (result.id !== item.id || !item.families.every(id => result.attendance.includes(id))) throw Error()
    // Keep the acknowledged roll even if the following refresh loses connectivity.
    await save({...data, queue:rest, meetings:data.meetings.map(m => m.id === item.id ? result : m)})
  }
  await save(await snapshot(data.owner))
  render()
  status(t("अद्यावधिक भयो।","Up to date."))
}
async function write(url, body) {
  await verify()
  const result = await api(url,body)
  selected = result.id
  await save({...data, meetings:[result,...data.meetings.filter(m => m.id !== result.id)]
    .sort((a,b) => Date.parse(b.starts_at)-Date.parse(a.starts_at))})
  render()
  status(t("सुरक्षित भयो।","Saved."))
}
function schedule(parent) {
  const form = panel(parent,t("बैठक तय गर्नुहोस्","Schedule a meeting"))
  const title = field(form,t("शीर्षक","Meeting title"))
  const venue = field(form,t("स्थान","Venue"))
  const date = field(form,t("मिति र समय (ई.सं., नेपाली समय)","Date and time in Nepal (AD)"),"datetime-local")
  const agenda = field(form,t("कार्यसूची","Agenda"),"textarea",4000)
  submit(form,t("बैठक राख्नुहोस्","Schedule"),() => write(path,{
    title:title.value,venue:venue.value,starts_at:date.value+":00+05:45",agenda:agenda.value,
  }))
}
function checkIn(parent, meeting) {
  const form = panel(parent,t("उपस्थिति दर्ता","Record attendance"))
  const list = data.families.filter(f => !meeting.attendance.includes(f.id))
  if (!list.length) return add(form,"p",t("दर्ता गर्न बाँकी घर छैन।","No remaining households."))
  const search = field(form,t("घर खोज्नुहोस्","Find household"),"search",160,false)
  const fields = list.map(f => {
    const row = add(form,"label","","roll")
    const input = add(row,"input")
    input.type = "checkbox"
    row.append(name(f))
    return {row,input,id:f.id}
  })
  search.oninput = () => {
    for (const {row,input} of fields) row.hidden = !input.checked && !row.textContent.toLowerCase().includes(search.value.trim().toLowerCase())
  }
  submit(form,t("उपस्थिति पुष्टि गर्नुहोस्","Confirm attendance"),async () => {
    const families = fields.filter(f => f.input.checked).map(f => f.id)
    if (!families.length || families.length > 500) return status(t("१ देखि ५०० घर छान्नुहोस्।","Select 1 to 500 households."))
    if (!key) return write(path+"/"+meeting.id+"/attendance",{owner:data.owner,families})
    await save({...data,queue:[...data.queue,{id:meeting.id,families}]})
    render()
    status(t("उपस्थिति उपकरणमा सुरक्षित भयो।","Attendance saved on device."))
    if (navigator.onLine) await sync()
  })
}
function decision(parent, meeting) {
  const form = panel(parent,t("मत र निर्णय दर्ता","Record a vote and decision"))
  const motion = field(form,t("प्रस्ताव","Motion"),"textarea",800)
  add(form,"small",t("खुला मतदान। प्रत्येक उपस्थित घरको एक मत।","Open roll call. Record one vote per present household."))
  const ballots = meeting.attendance.map(id => {
    const select = field(form,name(family(id)),"select")
    select.parentElement.className = "roll"
    select.add(new Option(t("मत छान्नुहोस्","Choose vote"),""))
    options(select,choices)
    return {id,select}
  })
  const outcome = field(form,t("निर्णय","Agreed outcome"),"select")
  outcome.add(new Option(t("छान्नुहोस्","Choose outcome"),""))
  options(outcome,outcomes)
  const owner = field(form,t("जिम्मेवार घर (ऐच्छिक)","Responsible household (optional)"),"select",160,false)
  owner.add(new Option(t("छैन","No assignment"),""))
  for (const f of data.families) owner.add(new Option(name(f),f.id))
  const due = field(form,t("अन्तिम मिति (ई.सं.)","Deadline (AD)"),"date",160,false)
  due.disabled = true
  owner.onchange = () => { due.required = !!owner.value; due.disabled = !owner.value }
  submit(form,t("निर्णय सुरक्षित गर्नुहोस्","Save decision"),() => {
    if (!confirm(t("मत र निर्णय जाँच्नुभयो? पछि परिवर्तन गर्न मिल्दैन।","Confirm these votes and the outcome? This is a permanent record."))) return status("")
    return write(path+"/"+meeting.id+"/resolutions",{
      motion:motion.value,outcome:outcome.value,assigned_to:Number(owner.value)||null,deadline:owner.value ? due.value : null,
      votes:ballots.map(b => ({family:b.id,choice:b.select.value})),
    })
  })
}

function taskLabel(r) {
  if (!r.assigned_to) return ""
  const state = r.completed_at ? t("सम्पन्न","Completed")+" "+when(r.completed_at)+" · "+r.completion_note :
    r.deadline < today() ? t("म्याद नाघ्यो","Overdue") : t("बाँकी","Open")
  return name(family(r.assigned_to))+" · "+r.deadline+" · "+state
}
function report(meeting) {
  const area = el("report")
  const actions = el("actions")
  area.replaceChildren()
  actions.replaceChildren()
  if (!meeting) return add(area,"p",t("बैठक छैन।","No meetings scheduled."))
  const url = path+"/"+meeting.id
  const queued = data.queue.filter(q => q.id === meeting.id).flatMap(q => q.families)
  const present = [...new Set([...meeting.attendance,...queued])]
  const confirmed = t("उपस्थित","Present")
  const waiting = t("पठाउन बाँकी","Pending sync")
  const agenda = t("कार्यसूची","Agenda")
  const minutes = t("बैठक विवरण","Minutes")
  const attendance = t("उपस्थिति","Attendance")
  const motions = t("निर्णयहरू","Decisions")
  const rows = [[t("बैठक","Meeting"),meeting.title],[t("स्थान","Venue"),meeting.venue],
    [t("समय","Time"),when(meeting.starts_at)],[agenda,meeting.agenda],[minutes,meeting.minutes || "—"]]
  const roll = present.map(id => [name(family(id)),queued.includes(id) ? waiting : confirmed])
  const votes = []
  add(area,"h2",meeting.title)
  add(area,"p",when(meeting.starts_at)+" · "+meeting.venue)
  add(area,"h3",agenda)
  add(area,"pre",meeting.agenda)
  add(area,"h3",attendance+" · "+present.length)
  add(area,"pre",roll.map(row => row.join(" · ")).join("\n"))
  add(area,"h3",minutes)
  add(area,"pre",meeting.minutes || "—")
  add(area,"h3",motions+" · "+meeting.resolutions.length)
  for (const r of meeting.resolutions) {
    const article = add(area,"article")
    add(article,"strong",r.motion+" · "+outcomes[r.outcome])
    add(article,"p",Object.entries(choices).map(([k,v]) => v+" "+r.votes[k]).join(" · "))
    votes.push([r.motion,outcomes[r.outcome],r.votes.yes,r.votes.no,r.votes.abstain,taskLabel(r)])
    if (r.assigned_to) add(article,"p",taskLabel(r))
    if (r.assigned_to && !r.completed_at && !queued.length) {
      const form = panel(article,t("काम सम्पन्न गर्नुहोस्","Mark complete"))
      const note = field(form,t("के काम भयो?","What was done?"),"textarea",500)
      submit(form,t("पुष्टि गर्नुहोस्","Confirm completion"),() =>
        write(url+"/resolutions/"+r.id+"/complete",{completion_note:note.value}))
    }
  }
  const tools = add(area,"div","","tools")
  button(tools,t("प्रिन्ट वा PDF","Print or save PDF"),() => { status(""); window.print() })
  button(tools,t("एक्सेल डाउनलोड","Download Excel"),() => {
    const bytes = workbook([
      [t("बैठक","Meeting"),[[t("समुदाय","Community"),slug],...rows]],
      [attendance,[[t("घर","Household"),t("स्थिति","Status")],...roll]],
      [motions,[[t("प्रस्ताव","Motion"),t("निर्णय","Outcome"),...Object.values(choices),t("जिम्मेवारी","Follow-up")],...votes]],
    ])
    const link = document.createElement("a")
    link.href = URL.createObjectURL(new Blob([bytes],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"}))
    link.download = slug+"-meeting-"+meeting.id+".xlsx"
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href),30000)
    status("")
  })
  checkIn(actions,{...meeting,attendance:present})
  if (queued.length) return add(actions,"p",t("थप कामअघि उपस्थिति पठाउनुहोस्।","Sync attendance before editing minutes or recording decisions."))
  const form = panel(actions,t("बैठक विवरण सम्पादन","Edit minutes"))
  const text = field(form,minutes,"textarea",12000)
  text.value = meeting.minutes
  submit(form,t("विवरण सुरक्षित गर्नुहोस्","Save minutes"),() =>
    write(url+"/minutes",{minutes:text.value,revision:meeting.revision}))
  if (present.length) decision(actions,meeting)
}
function render() {
  el("gate").hidden = true
  el("desk").hidden = false
  const overview = el("overview")
  overview.replaceChildren()
  const tools = add(overview,"div","","tools")
  button(tools,t("अद्यावधिक गर्नुहोस्","Sync now"),sync)
  button(tools,t("बन्द गर्नुहोस्","Lock"),() => location.reload())
  if (key) button(tools,t("स्थानीय प्रति हटाउनुहोस्","Remove saved copy"),async () => {
    if (data.queue.length || !confirm(t("यस उपकरणबाट हटाउने?","Remove this device copy?"))) return status("")
    await archive("remove",key,null,slot)
    location.reload()
  }).disabled = !!pending()
  const stamp = add(overview,"small",t("अन्तिम ताजाकरण","Last refresh")+" · "+when(data.refreshed)+" · "+t("पठाउन बाँकी","Pending sync")+" ")
  add(stamp,"span",String(pending())).id = "queueCount"
  add(overview,"small",t("अफलाइनमा उपस्थिति मात्र दर्ता गर्न सकिन्छ।","Only attendance can be recorded offline. Sync before taking a vote."))
  schedule(overview)
  const tasks = data.meetings.flatMap(m => m.resolutions.filter(r => r.assigned_to && !r.completed_at)
    .map(r => ({m,r}))).sort((a,b) => a.r.deadline.localeCompare(b.r.deadline))
  const details = add(overview,"details")
  add(details,"summary",t("बाँकी जिम्मेवारी","Open follow-ups")+" · "+tasks.length)
  const list = add(details,"ol")
  list.id = "openTasks"
  for (const {m,r} of tasks) {
    const item = add(list,"li")
    button(item,m.title+" · "+r.motion,() => { selected=m.id; render(); status("") })
    add(item,"small",taskLabel(r))
  }
  if (!current()) selected = data.meetings[0]?.id
  if (data.meetings.length) {
    const picker = field(overview,t("बैठक छान्नुहोस्","Select meeting"),"select")
    for (const m of data.meetings) picker.add(new Option(when(m.starts_at)+" · "+m.title,m.id))
    picker.value = String(selected)
    picker.onchange = () => { selected = Number(picker.value); report(current()); status("") }
  }
  report(current())
}
async function start() {
  const gate = el("gate")
  gate.hidden = false
  const online = button(gate,t("अनलाइन मात्र","Continue online only"),async () => {
    data = await snapshot(await identity())
    render()
    status("")
  })
  try {
    salt = await archive("salt",null,null,slot)
    online.hidden = !!salt
    const registration = await navigator.serviceWorker.register("./worker.js")
    const worker = registration.installing ?? registration.waiting
    if (worker) await new Promise(resolve => {
      const check = () => { if (["activated","redundant"].includes(worker.state)) resolve() }
      worker.addEventListener("statechange",check)
      check()
    })
    if (!(await caches.match("/recorder/meetings.html"))) throw Error()
  } catch {
    if (!salt) return status(t("अफलाइन सेवा उपलब्ध छैन।","Offline setup unavailable."))
  }
  add(gate,"p",t("आफ्नो उपकरणमा अनलाइन हुँदा पासवाक्य राख्नुहोस्। यो पृष्ठ बुकमार्क गर्नुहोस्। पासवाक्य हराएमा नपठाइएको उपस्थिति फिर्ता आउँदैन।",
    "Set up online on a private device and bookmark this page. Keep the passphrase safe. Lost passphrases cannot recover unsynced attendance."))
  const form = add(gate,"form")
  const pass = field(form,t("पासवाक्य (कम्तीमा १२ अक्षर)","Device passphrase (12 characters minimum)"),"password",256)
  pass.minLength = 12
  pass.autocomplete = "off"
  submit(form,salt ? t("खोल्नुहोस्","Unlock") : t("अफलाइनका लागि तयार","Enable offline attendance"),async () => {
    const nextSalt = salt ?? crypto.getRandomValues(new Uint8Array(16))
    const candidate = await derive(pass.value,nextSalt)
    pass.value = ""
    if (salt) {
      data = await archive("load",candidate,null,slot)
      key = candidate
    } else {
      const initial = await snapshot(await identity())
      await archive("save",candidate,initial,slot,nextSalt)
      salt = nextSalt
      key = candidate
      data = initial
    }
    render()
    status("")
    if (navigator.onLine) await sync()
  })
  await new Promise(resolve => window.addEventListener("pagehide",resolve,{once:true}))
}

window.addEventListener("online",() => {
  if (data?.queue.length && !document.hidden) run(sync)
})
window.addEventListener("pageshow",e => { if (e.persisted) location.reload() })
let hiddenAt
document.addEventListener("visibilitychange",() => {
  if (document.hidden) hiddenAt = Date.now()
  else if (data && Date.now()-hiddenAt > 60000) location.reload()
})
if (!/^[\w-]+$/.test(slug ?? "")) status(t("पोर्टलबाट खोल्नुहोस्।","Open meetings from the portal."))
else if (navigator.locks) navigator.locks.request(slot,{ifAvailable:true},lock =>
  lock ? start() : status(t("अर्को ट्याब बन्द गर्नुहोस्।","Close the other meeting tab and reload.")))
else start()
