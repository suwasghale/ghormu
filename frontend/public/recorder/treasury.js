import { derive, session } from "./device.js"
import { archive } from "./history.js"
import { paise } from "./exports.js"
import { workbook } from "./workbook.js"

const params = new URLSearchParams(location.search)
const slug = params.get("community")
const en = params.get("lang") === "en"
const t = (ne, english) => en ? english : ne
const el = id => document.getElementById(id)
const status = message => { el("status").textContent = message }
const { identity, api } = session(t)
const slot = "treasury-" + slug
const base = "communities/" + slug
const path = base + "/treasury"
const when = date => new Date(date).toLocaleString(en ? "en-GB" : "ne-NP", {timeZone:"Asia/Kathmandu",dateStyle:"medium",timeStyle:"short"}) + " NPT"
const today = () => new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Kathmandu"}).format(new Date())
const name = f => f.code + " · " + f.representative
const family = id => data.families.find(f => f.id === id) ?? {code:"#"+id, representative:t("ताजा गर्नुहोस्","Refresh register")}
let data, key, salt, busy = false

document.documentElement.lang = en ? "en" : "ne"
el("heading").textContent = slug + " · " + t("सामुदायिक कोष","Community treasury")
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
const funds = {general:t("साधारण","General"),savings:t("बचत","Savings"),emergency:t("आपत्कालीन","Emergency")}
const kinds = {income:t("आम्दानी","Income"),expense:t("खर्च","Expense"),fee:t("सदस्यता शुल्क","Membership payment")}
const last = () => data.handovers.at(-1)
const actor = id => data.admins[id] || id
const canPost = () => !last() || last().recipient === data.owner
const context = () => ({owner:data.owner, handover:last()?.id ?? null})
const money = n => (n < 0n ? "−" : "") + (abs(n)/100n).toLocaleString("en-IN")+"."+String(abs(n)%100n).padStart(2,"0")
const abs = n => n < 0n ? -n : n
const signed = row => ((row.kind === "expense") !== !!row.reversal_of ? -1n : 1n) * paise(row.amount)
const thisYear = () => Number(today().slice(0,4))
const household = id => id ? name(family(id)) : ""
let year = thisYear(), month = ""
const failed = t("खाता, इन्टरनेट, पासवाक्य र उपकरणको भण्डारण जाँच्नुहोस्।","Check your account, connection, passphrase and device storage.")
const conflict = t("सन्दर्भ, रकम, मिति र कोषको जिम्मेवारी जाँचेर फेरि प्रयास गर्नुहोस्।","Check references, amounts, dates and custody. Refresh before retrying.")
const queued = t("उपकरणमा सुरक्षित छ। पुनः जडान हुँदा पठाइनेछ।","Saved on this device. Reconnect while unlocked to sync.")

async function run(task) {
  if (busy) return
  busy = true
  el("gate").inert = el("desk").inert = true
  status(t("पर्खनुहोस्…","Please wait…"))
  try { await task() }
  catch (error) {
    if (data && [401,404].includes(error.status)) {
      el("desk").hidden = true
      el("desk").replaceChildren()
      data = key = undefined
      status(t("मूल खाताबाट फेरि लग इन गरी पृष्ठ खोल्नुहोस्।","Sign in with the original account and reopen this page."))
    } else status([400,403].includes(error.status) ? conflict : (data?.queue.length ? queued+" " : "")+failed)
  } finally {
    busy = false
    el("gate").inert = el("desk").inert = false
  }
}
async function save(next) {
  if (key) await archive("save",key,next,slot,salt)
  data = next
}
async function snapshot(owner) {
  const book = await api(path)
  if (!owner || book.owner !== owner || book.community !== slug) throw Object.assign(Error(),{status:401})
  return {...book,queue:[]}
}
async function refresh() {
  const next = await snapshot(await identity())
  if (next.owner !== data.owner) throw Object.assign(Error(),{status:401})
  const posted = new Set(next.entries.filter(r => r.actor === next.owner).map(r => r.submission_id))
  await save({...next,queue:data.queue.filter(r => !posted.has(r.submission_id))})
  render()
}
async function sync() {
  await refresh()
  if (data.queue.length && canPost()) {
    for (const item of data.queue) {
      if (item.handover !== context().handover) break
      const ack = await api(path+"/entries",item)
      if (ack.submission_id !== item.submission_id) throw Error()
      // Only a fresh server snapshot can confirm balances when several
      // authorized devices are recording. A retry reuses the same ID.
    }
    await refresh()
  }
  status(data.queue.length ? conflict : t("अद्यावधिक भयो।","Up to date."))
}
async function online(route, body) {
  if (data.queue.length) return status(queued)
  if (await identity() !== data.owner) throw Object.assign(Error(),{status:401})
  await api(path+"/"+route,{...body,...context()})
  await refresh()
  status(t("दर्ता भयो।","Recorded."))
}
function cash(form,label, zero=false) {
  const input = field(form,label,"text",zero ? 19 : 13)
  input.inputMode = "decimal"
  input.pattern = zero ? "[0-9]{1,16}([.][0-9]{1,2})?" : "[0-9]{1,10}([.][0-9]{1,2})?"
  input.placeholder = "0.00"
  return input
}
function dueFor(fee, id, rows) {
  return paise(fee.amount)-rows.filter(r => r.fee === fee.id && r.family === id).reduce((sum,r)=>sum+signed(r),0n)
}
function transaction(parent) {
  const form = panel(parent,t("कारोबार दर्ता","Record transaction"))
  const kind = field(form,t("प्रकार","Transaction type"),"select")
  options(kind,kinds)
  const fund = field(form,t("कोष","Fund"),"select")
  options(fund,funds)
  const fee = field(form,t("शुल्क वर्ष","Fee year"),"select")
  fee.add(new Option(t("वर्ष छान्नुहोस्","Select year"),""))
  for (const f of data.fees) fee.add(new Option(f.year,f.id))
  const house = field(form,t("घर","Household"),"select")
  const rows = [...data.entries,...data.queue]
  fee.onchange = () => {
    const f = data.fees.find(r => r.id===Number(fee.value))
    house.replaceChildren(new Option(t("घर छान्नुहोस्","Select household"),""))
    for (const id of f?.households ?? []) {
      const due = dueFor(f,id,rows)
      if (due>0n) house.add(new Option(household(id)+" · "+money(due),id))
    }
  }
  kind.onchange = () => {
    const payment = kind.value === "fee"
    fund.disabled = payment
    if (payment) fund.value = "general"
    for (const node of [fee,house]) node.parentElement.hidden = node.disabled = !payment
  }
  kind.onchange()
  const date = field(form,t("मिति (ई.सं.)","Date (AD)"),"date")
  date.value = date.max = today()
  const amount = cash(form,t("रकम (रु.)","Amount (NPR)"))
  const ref = field(form,t("रसिद वा भौचर नम्बर","Receipt or voucher reference"),"text",80)
  const note = field(form,t("विवरण","Description"),"text",300)
  submit(form,key ? t("उपकरणमा बचत","Save on device") : t("दर्ता गर्नुहोस्","Post transaction"),async () => {
    const payment = kind.value === "fee"
    const item = {...context(),submission_id:crypto.randomUUID(),reference:ref.value.trim().toUpperCase(),
      date:date.value,kind:kind.value,fund:fund.value,amount:amount.value,note:note.value.trim(),
      family:payment ? Number(house.value) : null,fee:payment ? Number(fee.value) : null}
    if (!item.reference || !item.note || paise(item.amount)<=0n || rows.some(r=>r.reference===item.reference))
      return status(t("रकम, विवरण र नयाँ रसिद नम्बर जाँच्नुहोस्।","Check the amount, description and unique reference."))
    if (payment && paise(item.amount)>dueFor(data.fees.find(f=>f.id===item.fee),item.family,rows))
      return status(t("बाँकी भन्दा बढी भयो।","Payment exceeds the outstanding fee."))
    if (item.kind==="expense" && rows.filter(r=>r.fund===item.fund && r.date<=item.date).reduce((n,r)=>n+signed(r),0n)<paise(item.amount))
      return status(t("कोषमा पर्याप्त रकम छैन।","Insufficient funds on the selected date."))
    if (!key) return online("entries",item)
    await save({...data,queue:[...data.queue,item]})
    render()
    status(queued)
    if (navigator.onLine) await sync()
  })
}
function setFee(parent) {
  const form = panel(parent,t("वार्षिक शुल्क तोक्नुहोस्","Set annual membership fee"))
  const y = field(form,t("वर्ष (ई.सं.)","Year (AD)"),"number")
  y.min=2000
  y.max=thisYear()+1
  y.value=thisYear()
  const amount = cash(form,t("प्रति घर (रु.)","Per household (NPR)"))
  add(form,"small",t("हाल दर्ता भएका सबै घरलाई लागू हुन्छ। पछि परिवर्तन गर्न मिल्दैन।","Applies to all currently registered households. The fee and roster are fixed once saved."))
  submit(form,t("शुल्क पुष्टि","Confirm annual fee"),() => {
    if (!confirm(y.value+" · NPR "+amount.value+" × "+data.families.length+"?")) return status("")
    year=Number(y.value)
    return online("fees",{year,amount:amount.value})
  })
}
function reconcile(parent) {
  const form = panel(parent,t("हिसाब मिलान र हस्तान्तरण","Reconcile and hand over"))
  add(form,"p",t("सबै उपकरणको कारोबार पठाएर प्रत्येक कोषको वास्तविक रकम गन्नुहोस्।","Sync every device first. Count each fund independently. Choose yourself to reconcile without transferring custody."))
  const next = field(form,t("जिम्मेवार कोषाध्यक्ष","Incoming treasurer"),"select")
  next.add(new Option(t("छान्नुहोस्","Choose treasurer"),""))
  for (const [id,label] of Object.entries(data.admins)) next.add(new Option(label+" · "+id.slice(0,8),id))
  const counts = Object.entries(funds).map(([k,v])=>[k,cash(form,v+" (NPR)",true)])
  const note = field(form,t("मिलान टिप्पणी","Reconciliation note"),"text",300)
  submit(form,t("हस्तान्तरण पुष्टि","Confirm handover"),() => {
    if (counts.some(([k,v])=>paise(v.value)!==paise(data.balances[k]))) return status(t("गणना मिलेन।","Counted balances do not match."))
    if (!confirm(t("जिम्मेवारी पुष्टि गर्नुहोस्।","Confirm custody for ")+next.selectedOptions[0].text+"?")) return status("")
    return online("handover",{recipient:next.value,last_entry:data.entries.at(-1)?.id ?? 0,note:note.value,
      ...Object.fromEntries(counts.map(([k,v])=>[k,v.value]))})
  })
}

function table(parent,headers,rows) {
  const grid = add(parent,"table")
  const head = add(add(grid,"thead"),"tr")
  for (const title of headers) add(head,"th",title)
  const body = add(grid,"tbody")
  for (const row of rows) {
    const line = add(body,"tr")
    for (const value of row) add(line,"td",typeof value==="bigint" ? money(value) : value)
  }
}
function statement() {
  const area = el("report")
  area.replaceChildren()
  const period = String(year)+(month ? "-"+month : "")
  const opening = t("सुरु","Opening")
  const closing = t("बाँकी","Closing")
  const headings = [t("कोष","Fund"),opening,kinds.income,kinds.expense,closing]
  const entries = data.entries.filter(r=>r.date.startsWith(period)).sort((a,b)=>a.date.localeCompare(b.date))
  const totals = Object.entries(funds).map(([id,label]) => {
    let start=0n, income=0n, expense=0n
    for (const row of data.entries) {
      if (row.fund!==id) continue
      const value = signed(row)
      if (row.date<period) start+=value
      else if (row.date.startsWith(period)) {
        if (value>0n) income+=value
        else expense-=value
      }
    }
    return [label,start,income,expense,start+income-expense]
  })
  add(area,"h2",t("हिसाब विवरण","Statement")+" · "+period+" · NPR")
  add(area,"small",t("पुष्टि भएका कारोबार मात्र।","Confirmed entries only.")+" "+when(data.as_of))
  table(area,headings,totals)
  const fee = data.fees.find(f=>f.year===year)
  const dues = fee?.households.map(id=>{
    const due = dueFor(fee,id,data.entries)
    return [household(id),paise(fee.amount)-due,due]
  }) ?? []
  const feeLabels = [t("घर","Household"),t("तिरेको","Paid"),t("बाँकी शुल्क","Outstanding")]
  add(area,"h3",t("वार्षिक शुल्क","Annual dues")+" · "+year)
  if (fee) {
    add(area,"p",t("बाँकी जम्मा","Total outstanding")+" · NPR "+money(dues.reduce((sum,row)=>sum+row[2],0n)))
    table(area,feeLabels,dues)
  } else add(area,"p",t("शुल्क तोकिएको छैन।","No annual fee set."))
  const records = entries.map(r=>[r.date,r.reference,funds[r.fund],kinds[r.kind],money(signed(r)),household(r.family),
    data.fees.find(f=>f.id===r.fee)?.year ?? "",r.note,r.reversal_of ? data.entries.find(e=>e.id===r.reversal_of)?.reference : "",
    actor(r.actor),when(r.recorded_at)])
  const history = data.handovers.map(h=>[when(h.recorded_at),actor(h.actor),actor(h.recipient),h.general,h.savings,h.emergency,h.note,h.last_entry])
  const tools=add(area,"div","","tools")
  button(tools,t("प्रिन्ट वा PDF","Print or save PDF"),()=>{status("");window.print()})
  button(tools,t("एक्सेल डाउनलोड","Download Excel"),()=>{
    const book = workbook([
      ["NPR",[[slug,period,when(data.as_of),"",""],headings,...totals]],
      ["Ledger",[["Date","Reference","Fund","Type","Net NPR","Household","Fee year","Note","Reverses","Recorder","Recorded"],...records]],
      ["Annual dues",[feeLabels,...dues]],
      ["All handovers",[["Time","Recorder","Treasurer",...Object.values(funds),"Note","Last entry"],...history]],
    ])
    const link=document.createElement("a")
    link.href=URL.createObjectURL(book)
    link.download=slug+"-treasury-"+period+".xlsx"
    link.click()
    setTimeout(()=>URL.revokeObjectURL(link.href),30000)
    status("")
  })
  add(area,"h3",t("कारोबार","Transactions")+" · "+entries.length)
  const reversed = new Set(data.entries.map(r=>r.reversal_of))
  for (const [index,row] of entries.entries()) {
    const article=add(area,"article")
    const record=records[index]
    add(article,"strong",record.slice(0,4).join(" · ")+" · NPR "+record[4])
    add(article,"p",record.slice(5,8).filter(Boolean).join(" · "))
    if (row.reversal_of) add(article,"p",t("उल्टाइएको कारोबार","Reverses")+" "+record[8])
    add(article,"small","#"+row.id+" · "+record.slice(9).join(" · "))
    if (canPost() && !data.queue.length && !row.reversal_of && !reversed.has(row.id)) {
      const form=panel(article,t("कारोबार उल्टाउनुहोस्","Reverse entry"))
      const ref=field(form,t("नयाँ सन्दर्भ","New reference"),"text",80)
      const note=field(form,t("कारण","Reason"),"text",300)
      submit(form,t("पुष्टि","Confirm reversal"),()=>{
        if (!confirm(t("कारोबार उल्टाउने?","Reverse this entry today?")+" "+row.reference)) return status("")
        return online("entries",{submission_id:crypto.randomUUID(),reference:ref.value,note:note.value,date:today(),
          reversal_of:row.id,family:row.family,fee:row.fee,kind:row.kind,amount:row.amount,fund:row.fund})
      })
    }
  }
  add(area,"h3",t("सम्पूर्ण हस्तान्तरण इतिहास","All handovers"))
  for (const row of history) add(area,"article",row.slice(0,3).join(" · ")+" · "+
    Object.values(funds).map((v,i)=>v+" "+row[i+3]).join(" · ")+" · "+row[6]+" · #"+row[7])
  for (const f of data.fees) add(area,"small",f.year+" · NPR "+f.amount+" × "+f.households.length+" · "+actor(f.actor)+" · "+when(f.recorded_at))
}

function render() {
  el("gate").hidden=true
  el("desk").hidden=false
  const overview=el("overview")
  const actions=el("actions")
  overview.replaceChildren()
  actions.replaceChildren()
  const tools=add(overview,"div","","tools")
  button(tools,t("पठाउनुहोस्","Sync now"),sync)
  button(tools,t("बन्द गर्नुहोस्","Lock"),()=>location.reload())
  if (key) button(tools,t("स्थानीय प्रति हटाउनुहोस्","Remove saved copy"),async ()=>{
    if (data.queue.length || !confirm(t("उपकरणबाट हटाउने?","Remove the encrypted copy from this device?"))) return status("")
    await archive("remove",key,null,slot)
    location.reload()
  }).disabled=!!data.queue.length
  add(overview,"p",last() ? t("कोषाध्यक्ष","Treasurer")+" · "+actor(last().recipient) :
    t("पहिलो हस्तान्तरणसम्म प्रशासकले दर्ता गर्न सक्नुहुन्छ।","Assigned administrators can post until the first handover."))
  const balances=add(overview,"dl")
  for (const [k,v] of Object.entries(funds)) {
    const cell=add(balances,"div")
    add(cell,"dt",v)
    add(cell,"dd","NPR "+money(paise(data.balances[k])))
  }
  add(overview,"strong",t("पठाउन बाँकी","Pending sync")+" · "+data.queue.length)
  for (const item of data.queue) {
    const line=add(overview,"article")
    add(line,"p",[item.date,item.reference,funds[item.fund],kinds[item.kind],household(item.family),item.amount,item.note].filter(Boolean).join(" · "))
    button(line,t("स्थानीय दर्ता हटाउनुहोस्","Discard local entry"),async ()=>{
      if (!confirm(t("उपकरणबाट मात्र हटाउने?","Remove only this queued copy? This cannot undo a server transaction."))) return status("")
      await save({...data,queue:data.queue.filter(r=>r.submission_id!==item.submission_id)})
      render()
      status("")
    })
  }
  if (canPost()) {
    transaction(actions)
    if (!data.queue.length) setFee(actions)
  }
  if (!data.queue.length && (canPost() || !data.admins[last().recipient])) reconcile(actions)
  const filter=add(actions,"div","","filters")
  const years=field(filter,t("विवरण वर्ष","Statement year"),"select")
  const available=new Set([year,thisYear(),...data.entries.map(r=>Number(r.date.slice(0,4))),...data.fees.map(f=>f.year)])
  for (const y of [...available].sort((a,b)=>b-a)) years.add(new Option(y,y))
  years.value=String(year)
  const months=field(filter,t("महिना","Month"),"select",20,false)
  months.add(new Option(t("पूरै वर्ष","Full year"),""))
  for(let i=1;i<=12;i++) months.add(new Option(new Date(2024,i-1,1).toLocaleString(en?"en-GB":"ne-NP",{month:"long"}),String(i).padStart(2,"0")))
  months.value=month
  years.onchange=months.onchange=()=>{year=Number(years.value);month=months.value;statement()}
  statement()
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
    if (!(await caches.match("/recorder/treasury.html"))) throw Error()
  } catch {
    if (!salt) return status(t("अफलाइन सेवा उपलब्ध छैन।","Offline setup unavailable."))
  }
  add(gate,"p",t("आफ्नो उपकरणमा अनलाइन हुँदा पासवाक्य राख्नुहोस्। यो पृष्ठ बुकमार्क गर्नुहोस्। पासवाक्य हराएमा नपठाइएको कारोबार फिर्ता आउँदैन।",
    "Set up online on a private device and bookmark this page. Keep the passphrase safe. Lost passphrases cannot recover unsynced transactions."))
  const form = add(gate,"form")
  const pass = field(form,t("पासवाक्य (कम्तीमा १२ अक्षर)","Device passphrase (12 characters minimum)"),"password",256)
  pass.minLength = 12
  pass.autocomplete = "off"
  submit(form,salt ? t("खोल्नुहोस्","Unlock") : t("अफलाइनका लागि तयार","Enable offline treasury"),async () => {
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
  if (data?.queue.length && !document.hidden) {
    if (el("actions").querySelector("details[open]")) status(t("फारम सकेपछि पठाउनुहोस्।","Finish the open form, then sync."))
    else run(sync)
  }
})
window.addEventListener("pageshow",e => { if (e.persisted) location.reload() })
let hiddenAt
document.addEventListener("visibilitychange",() => {
  if (document.hidden) hiddenAt = Date.now()
  else if (data && Date.now()-hiddenAt > 60000) location.reload()
})
if (!/^[\w-]+$/.test(slug ?? "")) status(t("पोर्टलबाट खोल्नुहोस्।","Open the treasury from the portal."))
else if (navigator.locks) navigator.locks.request(slot,{ifAvailable:true},lock =>
  lock ? start() : status(t("अर्को ट्याब बन्द गर्नुहोस्।","Close the other treasury tab and reload.")))
else start()
