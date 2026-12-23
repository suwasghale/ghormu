import { derive, session } from "./device.js"
import { archive } from "./history.js"
import { paise } from "./exports.js"

const params = new URLSearchParams(location.search)
const slug = params.get("community")
const en = params.get("lang") === "en"
const t = (ne, english) => en ? english : ne
const el = id => document.getElementById(id)
const status = message => { el("status").textContent = message }
const { identity, api } = session(t)
const slot = slug ? "welfare-admin-"+slug : "welfare-personal"
const path = "communities/" + (slug || "my") + "/welfare"
const when = date => new Date(date).toLocaleString(en ? "en-GB" : "ne-NP", {timeZone:"Asia/Kathmandu",dateStyle:"medium",timeStyle:"short"}) + " NPT"
let data, key, salt, busy = false

document.documentElement.lang = en ? "en" : "ne"
el("heading").textContent = slug ? slug+" · "+t("सहायता समिति","Assistance committee") : t("सहायता अनुरोध","Household assistance")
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
const categories = {
  medical:t("औषधि उपचार","Medical assistance"),bereavement:t("मृत्यु तथा अन्त्येष्टि","Bereavement and funeral"),
  disaster:t("विपद् राहत","Disaster relief"),education:t("शिक्षा","Education"),
}
const states = {
  pending:t("समीक्षामा","Awaiting review"),approved:t("स्वीकृत","Approved"),
  declined:t("अस्वीकृत","Declined"),paid:t("भुक्तानी भयो","Payment recorded"),
  reversed:t("भुक्तानी उल्टाइयो","Payment reversed"),
}
let inbox, filter=""
const familyName = id => {
  const row = data.families.find(f=>f.id===id)
  return row ? row.community+" · "+row.code+(row.representative ? " · "+row.representative : "") : "#"+id
}
const saved = t("उपकरणमा मात्र सुरक्षित छ। इन्टरनेट आएपछि पठाउनुहोस्।","Saved on device only. Reconnect and sync to submit.")
const unavailable = t("मूल खाता, पासवाक्य, नेटवर्क र उपकरण जाँच्नुहोस्।","Check the original account, passphrase, connection and device storage.")

async function run(task) {
  if (busy) return
  busy = true
  el("gate").inert = el("desk").inert = true
  status(t("पर्खनुहोस्…","Please wait…"))
  try { await task() }
  catch (error) {
    if ([401,403,404].includes(error.status)) {
      inbox=undefined
      el("report").replaceChildren()
      if (data && key) {
        data.families=data.families.map(({id,community,code})=>({id,community,code}))
        render()
      } else if (data) {
        el("desk").hidden=true
        el("desk").replaceChildren()
        data=undefined
      }
      status(t("पहिलेको खाताबाट पुनः खोल्नुहोस्। आफ्नो पहुँच जाँच्नुहोस्।","Check access and reopen with the original account."))
    } else if (error.status===400) {
      status(t("विवरण, स्वीकृत रकम, कोष र जिम्मेवारी जाँच्नुहोस्।","Refresh and check the request, approved amount, fund balance and current treasurer."))
    } else status((data?.queue.length ? saved+" " : "")+unavailable)
  } finally {
    busy = false
    el("gate").inert = el("desk").inert = false
  }
}
async function save(next) {
  if (key) {
    const families = next.families.map(({id,community,code})=>({id,community,code}))
    await archive("save",key,{owner:next.owner,families,queue:next.queue},slot,salt)
  }
  data=next
}
async function snapshot(owner) {
  const book=await api(path)
  if (!owner || book.owner!==owner) throw Object.assign(Error(),{status:401})
  inbox=book
  return {owner,families:book.families,queue:[]}
}
async function refresh() {
  if (await identity()!==data.owner) throw Object.assign(Error(),{status:401})
  const next=await snapshot(data.owner)
  const accepted=new Set(inbox.cases.filter(r=>!slug || r.applicant===data.owner).map(r=>r.submission_id))
  await save({...next,queue:data.queue.filter(r=>!accepted.has(r.submission_id))})
  render()
}
async function sync() {
  await refresh()
  const allowed=new Set(data.families.map(f=>f.id))
  for (const item of data.queue) {
    if (!allowed.has(item.family)) continue
    const result=await api(path,item)
    if (result.submission_id!==item.submission_id) throw Error()
    await save({...data,queue:data.queue.filter(q=>q.submission_id!==item.submission_id)})
    render()
  }
  await refresh()
  status(data.queue.length ? t("घरको पहुँच जाँच्नुहोस्।","Check access to the remaining households.") : t("अद्यावधिक भयो।","Up to date."))
}
function cash(form,title) {
  const input=field(form,title,"text",13)
  input.inputMode="decimal"
  input.pattern="[0-9]{1,10}([.][0-9]{1,2})?"
  input.placeholder="0.00"
  return input
}
function requestForm(area) {
  if (!data.families.length) return add(area,"p",t("प्रशासकसँग पारिवारिक खाता जडान गराउनुहोस्।","Ask your administrator to link your verified household account."))
  const form=panel(area,t("सहायता माग्नुहोस्","Request assistance"))
  add(form,"small",t("समितिले विवरण हेर्न सक्छ। आवश्यक कुरा मात्र लेख्नुहोस्। रोगको विवरण, खाता नम्बर वा परिचयपत्र नलेख्नुहोस्।","Assigned administrators can read this. Describe only the help needed. Omit diagnoses, bank details and ID numbers."))
  const family=field(form,t("घर","Household"),"select")
  family.add(new Option(t("घर छान्नुहोस्","Select household"),""))
  for (const f of data.families) family.add(new Option(familyName(f.id),f.id))
  const kind=field(form,t("सहायताको प्रकार","Assistance type"),"select")
  options(kind,categories)
  const amount=cash(form,t("माग रकम (रु.)","Amount requested (NPR)"))
  const details=field(form,t("के सहयोग चाहिन्छ?","What help is needed?"),"textarea",600)
  form.autocomplete="off"
  let id=crypto.randomUUID()
  form.oninput=()=>{id=crypto.randomUUID()}
  submit(form,key ? t("उपकरणमा राखेर पठाउनुहोस्","Save and submit") : t("पठाउनुहोस्","Submit request"),async ()=>{
    const item={owner:data.owner,submission_id:id,family:Number(family.value),assistance:kind.value,requested:amount.value,details:details.value.trim()}
    if (!item.details || paise(item.requested)<=0n) return status(t("विवरण र रकम जाँच्नुहोस्।","Enter the details and a positive amount."))
    if (!key) {
      const result=await api(path,item)
      if (result.submission_id!==id) throw Error()
      await refresh()
      status(t("अनुरोध पठाइयो।","Submitted for review."))
      return
    }
    await save({...data,queue:[...data.queue,item]})
    render()
    status(saved)
    if (navigator.onLine) await sync()
  })
}
async function action(row,route,body) {
  if (await identity()!==data.owner) throw Object.assign(Error(),{status:401})
  const result=await api(path+"/"+row.id+"/"+route,{owner:data.owner,...body})
  filter=""
  await refresh()
  status(states[result.state])
}
function committee(area,row) {
  if (!["pending","approved"].includes(row.state)) return
  if (row.applicant===data.owner || inbox.excluded.includes(row.family))
    return add(area,"small",t("अर्को स्वतन्त्र प्रशासक चाहिन्छ।","Another administrator outside the requesting household must handle this case."))
  if (row.state==="pending") {
    const form=panel(area,t("निर्णय गर्नुहोस्","Review request"))
    form.autocomplete="off"
    const decision=field(form,t("निर्णय","Decision"),"select")
    options(decision,{approve:t("स्वीकृत","Approve"),decline:t("अस्वीकृत","Decline")})
    const approved=cash(form,t("स्वीकृत रकम (रु.)","Approved amount (NPR)"))
    approved.value=row.requested
    decision.onchange=()=>{approved.parentElement.hidden=approved.disabled=decision.value==="decline"}
    const note=field(form,t("अनुरोधकर्ताका लागि कारण","Reason shared with applicant"),"textarea",300)
    submit(form,t("निर्णय सुरक्षित गर्नुहोस्","Save decision"),()=>{
      const decline=decision.value==="decline"
      const value=decline?"0":approved.value
      if (!note.value.trim() || (!decline && (paise(value)<=0n || paise(value)>paise(row.requested))))
        return status(t("रकम र कारण जाँच्नुहोस्।","Check the amount and reason."))
      if (!confirm(familyName(row.family)+" · "+decision.selectedOptions[0].text+" · NPR "+value+"?")) return status("")
      return action(row,"review",{approved:value,decision_note:note.value})
    })
  } else if (inbox.treasurer) {
    add(area,"small",t("वास्तविक भुक्तानी मात्र दर्ता गर्नुहोस्। यसबाट पैसा पठाइँदैन।","Record only an actual payment. This action does not transfer money."))
    button(area,t("भुक्तानी दर्ता","Record emergency payment"),()=>{
      if (!confirm(familyName(row.family)+" · NPR "+row.approved+" · "+t("भुक्तानी दर्ता गर्ने?","Record payment from the emergency fund?"))) return status("")
      return action(row,"pay",{approved:row.approved,handover:inbox.handover})
    })
  } else add(area,"small",inbox.handover ? t("कोषाध्यक्षले भुक्तानी दर्ता गर्नुपर्छ।","The treasurer must record payment.") : t("पहिले कोषाध्यक्ष तोक्नुहोस्।","Assign a treasurer in the treasury first."))
}
function history() {
  const area=el("report")
  area.replaceChildren()
  if (!inbox) return add(area,"p",t("इतिहास हेर्न इन्टरनेट चाहिन्छ।","Connect and sync to see request history."))
  add(area,"h2",slug ? t("समितिका अनुरोध","Committee cases") : t("मैले पठाएका अनुरोध","Requests I submitted"))
  const picker=field(area,t("स्थिति","Filter by status"),"select",20,false)
  picker.add(new Option(t("सबै","All statuses"),""))
  options(picker,states)
  picker.value=filter
  picker.onchange=()=>{filter=picker.value;history()}
  const list=inbox.cases.filter(r=>!filter || filter===r.state)
  if (!list.length) add(area,"p",t("अनुरोध छैन।","No requests here."))
  for (const row of list) {
    const item=add(area,"article","","case")
    add(item,"strong","#"+row.id+" · "+familyName(row.family)+" · "+states[row.state])
    add(item,"p",categories[row.assistance]+" · NPR "+row.requested+" · "+when(row.submitted_at))
    add(item,"p",row.details)
    if (row.reviewed_at) {
      add(item,"strong",t("स्वीकृत रकम","Approved")+" · NPR "+row.approved+" · "+when(row.reviewed_at))
      add(item,"p",row.decision_note)
    }
    if (row.reference) add(item,"p",row.reference+" · "+when(row.paid_at))
    if (row.reversed_at) add(item,"strong",states.reversed+" · "+when(row.reversed_at))
    if (slug) {
      add(item,"small",t("दर्ताकर्ता","Filed by")+" · "+row.applicant)
      if (row.reviewer) add(item,"small",t("निर्णयकर्ता","Reviewed by")+" · "+row.reviewer)
      if (row.payer) add(item,"small",t("भुक्तानी दर्ताकर्ता","Payment recorded by")+" · "+row.payer)
      committee(item,row)
    }
  }
}
function render() {
  el("gate").hidden=true
  el("desk").hidden=false
  const overview=el("overview")
  overview.replaceChildren()
  const tools=add(overview,"div","","tools")
  button(tools,t("पठाउनुहोस्","Sync now"),sync)
  button(tools,t("बन्द गर्नुहोस्","Lock"),()=>location.reload())
  if (key) button(tools,t("स्थानीय प्रति हटाउनुहोस्","Remove saved copy"),async ()=>{
    if (data.queue.length || !confirm(t("यस उपकरणबाट हटाउने?","Remove the saved copy from this device?"))) return status("")
    await archive("remove",key,null,slot)
    location.reload()
  }).disabled=!!data.queue.length
  add(overview,"p",t("यो आकस्मिक उद्धार सेवा होइन। तत्काल मद्दतका लागि स्थानीय सेवामा सम्पर्क गर्नुहोस्।","For urgent help, contact local emergency services. This register is for assistance requests."))
  if (key) add(overview,"strong",t("पठाउन बाँकी","Pending sync")+" · "+data.queue.length)
  for (const item of data.queue) {
    const line=add(overview,"article")
    add(line,"p",familyName(item.family)+" · "+categories[item.assistance]+" · NPR "+item.requested)
    button(line,t("स्थानीय अनुरोध हटाउनुहोस्","Discard local copy"),async ()=>{
      if (!confirm(t("उपकरणबाट मात्र हटाउने?","Discard this local copy? This cannot cancel a submitted request."))) return status("")
      await save({...data,queue:data.queue.filter(q=>q.submission_id!==item.submission_id)})
      render()
      status("")
    })
  }
  el("actions").replaceChildren()
  requestForm(el("actions"))
  history()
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
    if (!navigator.locks) throw Error()
    salt = await archive("salt",null,null,slot)
    online.hidden = !!salt
    const registration = await navigator.serviceWorker.register("./worker.js")
    const worker = registration.installing ?? registration.waiting
    if (worker) await new Promise(resolve => {
      const check = () => { if (["activated","redundant"].includes(worker.state)) resolve() }
      worker.addEventListener("statechange",check)
      check()
    })
    if (!(await caches.match("/recorder/welfare.html"))) throw Error()
  } catch {
    if (!salt) return status(t("अफलाइन सेवा उपलब्ध छैन।","Offline setup unavailable."))
  }
  add(gate,"p",t("आफ्नो उपकरणमा अनलाइन हुँदा पासवाक्य राख्नुहोस्। यो पृष्ठ बुकमार्क गर्नुहोस्। पासवाक्य हराएमा नपठाइएको अनुरोध फिर्ता आउँदैन।",
    "Set up online on a private device and bookmark this page. Keep the passphrase safe. Lost passphrases cannot recover unsent requests."))
  const form = add(gate,"form")
  const pass = field(form,t("पासवाक्य (कम्तीमा १२ अक्षर)","Device passphrase (12 characters minimum)"),"password",256)
  pass.minLength = 12
  pass.autocomplete = "off"
  submit(form,salt ? t("खोल्नुहोस्","Unlock") : t("अफलाइनका लागि तयार","Enable offline requests"),async () => {
    const nextSalt = salt ?? crypto.getRandomValues(new Uint8Array(16))
    const candidate = await derive(pass.value,nextSalt)
    pass.value = ""
    if (salt) {
      data = await archive("load",candidate,null,slot)
      key = candidate
    } else {
      const initial = await snapshot(await identity())
      salt=nextSalt
      key = candidate
      try { await save(initial) } catch (error) { key=salt=undefined; throw error }
    }
    render()
    status("")
    if (navigator.onLine) await sync()
  })
  await new Promise(resolve => window.addEventListener("pagehide",resolve,{once:true}))
}

window.addEventListener("online",() => {
  if (data?.queue.length && !document.hidden) {
    if (el("desk").querySelector("details[open]")) status(t("फारम सकेपछि पठाउनुहोस्।","Finish the open form, then sync."))
    else run(sync)
  }
})
window.addEventListener("pageshow",e => { if (e.persisted) location.reload() })
let hiddenAt
document.addEventListener("visibilitychange",() => {
  if (document.hidden) hiddenAt = Date.now()
  else if (data && Date.now()-hiddenAt > 60000) location.reload()
})
if (slug !== null && !/^[\w-]+$/.test(slug)) status(t("पोर्टलबाट खोल्नुहोस्।","Open assistance from the portal."))
else if (navigator.locks) navigator.locks.request(slot,{ifAvailable:true},lock =>
  lock ? start() : status(t("अर्को ट्याब बन्द गर्नुहोस्।","Close the other assistance tab and reload.")))
else start()
