import { bothNames, pairedInput } from "./names.js"
import { launch } from "./launch.js"
import { relationshipExplorer } from "./relationships.js"
import { householdProfiles } from "./profiles.js"
import { verification, nameMatch, householdIndex } from "./verification.js"
import { onboarding } from "./onboarding.js"
import { renderDashboard } from "./dashboard.js"
import { attendance, recordKey, currentRecord } from "./attendance.js"
import { sagunRegister, bsCalendar, display } from "./sagun.js"
import { contactRegister } from "./contacts.js"
import { derive, session } from "./device.js"
import { archive } from "./history.js"

const params = new URLSearchParams(location.search)
const slug = params.get("community")
const en = params.get("lang") === "en"
const t = (ne, english) => en ? english : ne
const el = id => document.getElementById(id)
const status = message => { el("status").textContent = message }
const { identity, api } = session(t)
const slot = "family-tree-" + slug
const base = "communities/" + slug
const path = base + "/tree"
const when = date => new Date(date).toLocaleString(en ? "en-GB" : "ne-NP", {timeZone:"Asia/Kathmandu",dateStyle:"medium",timeStyle:"short"}) + " NPT"
let data, key, salt, busy = false

document.documentElement.lang = en ? "en" : "ne"
el("heading").textContent = slug+" · "+t("वंशवृक्ष","Family tree")
el("back").textContent = t("पोर्टल","Portal")
el("back").href = "/portal?lang=" + document.documentElement.lang
if(slug && /^[\w-]+$/.test(slug)){
  const back=new URLSearchParams({lang:document.documentElement.lang,community:slug})
  if(/^\d+$/.test(params.get("event"))) back.set("event",params.get("event"))
  el("back").href="/portal?"+back
}
params.set("lang", en ? "ne" : "en")
el("lang").href = "?" + params + location.hash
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
function submit(form, text, task) {
  add(form, "button", text).type = "submit"
  form.onsubmit = e => { e.preventDefault(); run(task) }
}
function panel(parent, title) {
  const details = add(parent,"details")
  add(details,"summary",title)
  return add(details,"form")
}
let selected, openProfile, dirty = false
const waiting = t("पठाउन बाँकी","Pending sync")
const invalid = t("नाता र जन्म वर्ष जाँच्नुहोस्। परिवर्तन भए फेरि अद्यावधिक गर्नुहोस्।","Check birth years and relationships. Refresh if another person edited the tree.")
const house = id => data.families.find(f=>f.id===id)
const everyone = () => [...data.people,...data.queue]
const info = p => [house(p.family)?.code,p.birth_year,p.revision===0 ? waiting : ""].filter(Boolean).join(" · ")
const label = p => bothNames(p.name,p.alternate_name) + (p.deceased_on ? t(" (दिवंगत)", " (deceased)") : "")+" · "+info(p)
const compactCode = value => value.toLowerCase().replace(/[०-९]/g,n=>String(n.charCodeAt(0)-2406)).replace(/[\s–—-]/g,"")
const matches = (p,q) => {
  const f=house(p.family)
  const term=q.trim().toLowerCase().replace(/[०-९]/g,n=>String(n.charCodeAt(0)-2406))
  const code = compactCode(term)
  if (code && [f?.code,f?.legacy_code,...(f?.aliases??[])].some(value=>value && compactCode(value).includes(code))) return true
  return [label(p),f?.clan,f?.branch_name,f?.legacy_code,...(f?.aliases??[])].join(" ").toLowerCase().includes(term)
}
const titles = { parents:t("आमाबुबा","Parents"), partners:t("जीवनसाथी","Partners"), children:t("छोराछोरी","Children") }

async function run(task) {
  if (busy) return
  busy=true
  el("gate").inert=el("desk").inert=true
  status(t("पर्खनुहोस्…","Please wait…"))
  try { await task() }
  catch(error) {
    if ([401,403,404].includes(error.status)) {
      data=key=undefined
      el("desk").replaceChildren()
      status(t("मूल खाताबाट पोर्टलमा पुनः प्रवेश गर्नुहोस्।","Reopen from the portal using the original administrator account."))
    } else status(error.status===400 ? invalid : t("खाता, पासवाक्य, इन्टरनेट र भण्डारण जाँच्नुहोस्।","Check your account, passphrase, connection and storage."))
  } finally {
    busy=false
    el("gate").inert=el("desk").inert=false
  }
}
async function save(next) {
  if (key) await archive("save",key,next,slot,salt)
  data=next
}
async function snapshot(owner) {
  const tree = await api(path).catch(async error => {
    const transient = error instanceof TypeError || error.name === "TimeoutError" ||
      [502, 503, 504].includes(error.status)
    if (!navigator.onLine || !transient) throw error
    // A phone can reconnect before the network is ready. Retry only this read.
    await new Promise(resolve => setTimeout(resolve, 350))
    return api(path)
  })
  if (!owner || owner!==tree.owner || tree.community!==slug) throw Object.assign(Error(),{status:403})
  return {...tree,queue:[]}
}
async function refresh() {
  if (await identity()!==data.owner) throw Object.assign(Error(),{status:403})
  const next=await snapshot(data.owner)
  const known=new Set(next.people.map(p=>p.id))
  next.attendanceQueue=(data.attendanceQueue??[]).filter(edit=>{
    const record=currentRecord(next,edit)
    return record?.submission_id!==edit.submission_id || record.updated_by!==next.owner
  })
  next.contactQueue=(data.contactQueue??[]).filter(edit=>
    !next.contacts?.some(c=>c.family===edit.family && c.submission_id===edit.submission_id))
  next.queue=data.queue.filter(p=>!known.has(p.id))
  const confirmed=data.pending?.batch
    ? data.pending.request.rows.every(row=>next.families.some(f=>f.registration_id===row.registration_id))
    : data.pending?.contacted
    ? next.sagun?.some(n=>n.invitations?.some(i=>i.id===data.pending.request.id && i.state==="done"))
    : data.pending?.sagun
    ? next.sagun?.some(n=>n.id===data.pending.request.id && n.submission_id===data.pending.request.submission_id)
    : data.pending?.delegation
    ? next.delegations?.some(g=>(data.pending.request.revoke?g.revocation_id:g.id)===data.pending.request.submission_id)
    : data.pending?.priority
    ? next.families.some(f=>f.handover_plan===data.pending.request.submission_id)
    : data.pending?.kinship
    ? next.people.some(p=>p.id===data.pending.request.id && p.profile_change===data.pending.request.submission_id)
    : data.pending?.registration
    ? next.families.some(f=>f.registration_id===data.pending.request.submission_id)
    : data.pending && next.changes?.some(c=>c.submission_id===data.pending.request.submission_id && c.recorded_by===data.owner)
  next.guidedHomes=confirmed && data.pending?.guided
    ? data.pending.request.rows.map(row=>row.registration_id) : data.guidedHomes
  if (data.pending && !confirmed) {
    next.pending=data.pending
  }
  await save(next)
  render()
}
async function sync() {
  const guided=data.pending?.guided
  const batch=data.pending?.batch && data.pending.request.rows
  const token=data.pending?.registration && data.pending.request.submission_id
  await refresh()
  if(data.attendanceQueue.length) {
    const edits=data.attendanceQueue.filter(edit=>(currentRecord(data,edit)?.revision??0)===edit.revision)
    for(let i=0;i<edits.length;i+=60) await api(path+"/attendance",edits.slice(i,i+60))
    await refresh()
  }
  if (data.contactQueue.length) {
    for(const edit of data.contactQueue){
      const current=data.contacts?.find(c=>c.family===edit.family)
      if((current?.revision??0)!==edit.revision) continue
      try {
        await api(path+"/contacts",edit)
      } catch(error) {
        if(error.status!==400) throw error
      }
    }
    await refresh()
  }
  if(data.contactQueue.length && data.pending?.sagun && data.pending.request.confirm)
    return status(t("निमन्त्रणा पठाउनुअघि सिङ्क बाँकी सम्पर्क जाँच्नुहोस्।","Review pending contacts before scheduling invitations."))
  if (data.pending) {
    try {
      const route=data.pending.batch ? "/import" : data.pending.contacted ? "/contacted" : data.pending.sagun ? "/sagun" : data.pending.delegation ? "/delegations" : data.pending.priority ? "/priorities" : data.pending.kinship ? "/kinship" :
        data.pending.registration ? "/register" : "/changes"
      // Once a write may have reached the server, retries must keep its original payload.
      if(data.pending.sagun && !data.pending.attempted) {
        await save({...data,pending:{...data.pending,attempted:true}})
        render()
      }
      await api(path+route,data.pending.request)
    } catch (error) {
      if (error.status!==400) throw error
      if(data.pending.registration && !data.pending.request.family){
        const req=data.pending.request
        const matches=data.families.filter(f=>f.ancestry===req.ancestry && [f.representative,f.alternate_name].some(n=>nameMatch(n,req.representative)||nameMatch(n,req.alternate_name)))
        if(matches.length) return status(t("दर्ता रोकियो। यी घर जाँचेर बाँकी अनुरोध हटाउनुहोस् र फेरि प्रयास गर्नुहोस्।","Registration paused. Review these households, discard the pending request and retry if distinct.")+" "+matches.map(f=>f.code).join(", "))
      }
      return status(t("परिवर्तन लागू भएन। हालको विवरण जाँचेर स्थानीय अनुरोध हटाई फेरि प्रयास गर्नुहोस्।",
        "Change declined. Review the refreshed household, discard the pending request and try again."))
    }
    await refresh()
    if (data.pending) return status(waiting)
  }
  if (data.queue.length) {
    for (const item of data.queue) {
      const result=await api(path,{...item,owner:data.owner})
      if (result.id!==item.id) throw Error()
    }
    await refresh()
  }
  if(data.attendanceQueue?.length) return status(t("उपस्थितिका बाँकी परिवर्तन जाँच्नुहोस्।","Review pending attendance changes."))
  if(data.contactQueue?.length) return status(t("सिङ्क बाँकी सम्पर्क जाँच्नुहोस्।","Review pending contacts. Check for changes or invalid details."))
  if(guided && !data.pending && el("register-home")){
    const home=data.families.find(f=>f.registration_id===batch[0].registration_id)
    if(home){
      const box=el("register-home")
      box.open=true
      const results=el("guided-results")
      if(results) results.open=true
      if(batch.length>1) return status(t("दर्ता भएका घर","Registered households")+" · "+batch.length)
      const receipt=add(box,"p",t("दर्ता भयो","Registered")+" · "+home.code+" · "+bothNames(home.representative,home.alternate_name))
      box.querySelector("summary").after(receipt)
      return status(home.code+" · "+bothNames(home.representative,home.alternate_name))
    }
  }
  if(batch && !data.pending && el("onboarding")){
    const receipt=add(el("onboarding"),"details")
    receipt.open=true
    add(receipt,"summary",t("दर्ता भएका घर","Registered households")+" · "+batch.length)
    for(const row of batch){
      const home=data.families.find(f=>f.registration_id===row.registration_id)
      if(home) add(receipt,"p",[row.ref,home.code,bothNames(home.representative,home.alternate_name)].join(" · "))
    }
    el("onboarding").querySelector(":scope > summary").after(receipt)
    el("onboarding").open=true
  }
  const saved=token && data.families.find(f=>f.registration_id===token)
  status(saved ? saved.code+" · "+saved.representative : t("अद्यावधिक भयो।","Up to date."))
}

// Build both directions locally, including links to relatives still on this phone.
function graph() {
  const nodes=new Map(everyone().map(p=>[p.id,{...p,parents:new Set(p.parents),partners:new Set(p.partners),children:new Set()}]))
  for (const p of nodes.values()) {
    for (const id of p.parents) nodes.get(id)?.children.add(p.id)
    for (const id of p.partners) nodes.get(id)?.partners.add(p.id)
  }
  return nodes
}
function generations(nodes,person,direction) {
  const seen=new Set([person.id])
  const levels=[]
  let level=[person]
  while (level.length) {
    const next=[]
    for (const p of level) for (const id of p[direction]) {
      if (seen.has(id) || !nodes.has(id)) continue
      seen.add(id)
      next.push(nodes.get(id))
    }
    if (next.length) levels.push(next)
    level=next
  }
  return levels
}
const trail = []
function pick(p, back = false) {
  if (dirty && !confirm(t("नबचाइएको फारम छोड्ने?","Leave the unsaved form?"))) return
  if (back) trail.pop()
  else if (selected && selected!==p.id) {
    trail.push(selected)
    if (trail.length>20) trail.shift()
  }
  selected=p.id
  render()
  el("focus")?.focus()
}
function band(title,rows) {
  if (!rows.length) return
  const wrap=add(el("report"),"div","","band")
  add(wrap,"h3",title)
  const list=add(wrap,"div","","people")
  for (const p of rows) {
    const node=add(list,"button",bothNames(p.name,p.alternate_name))
    node.type="button"
    node.onclick=()=>pick(p)
    add(node,"small",info(p))
  }
}
function showTree(person) {
  const nodes=graph(), current=nodes.get(person.id)
  const levels=generations(nodes,current,"parents")
  for (let i=levels.length-1;i>=0;i--) {
    band(i===0 ? titles.parents : i===1 ? t("हजुरआमाबुबा","Grandparents") :
      t("पुस्ता माथि","Generations above")+" · "+(i+1),levels[i])
  }
  const focus=add(add(el("report"),"div","","band"),"div","","focus")
  focus.id="focus"
  focus.tabIndex=-1
  add(focus,"h2",bothNames(current.name,current.alternate_name))
  add(focus,"small",info(current))
  const peers=new Set()
  for (const id of current.parents) for (const child of nodes.get(id)?.children ?? []) {
    if (child!==current.id) peers.add(child)
  }
  band(titles.partners,[...current.partners].map(id=>nodes.get(id)).filter(Boolean))
  band(t("दाजुभाइ तथा दिदीबहिनी","Siblings"),[...peers].map(id=>nodes.get(id)))
  generations(nodes,current,"children").forEach((rows,i)=>{
    band(i===0 ? titles.children : i===1 ? t("नातिनातिना","Grandchildren") :
      t("पुस्ता तल","Generations below")+" · "+(i+1),rows)
  })
  if (!current.parents.size && !current.children.size && !current.partners.size)
    add(el("report"),"p",t("नाता थपिएको छैन।","No relationships recorded yet."))
}

function relatives(form,type,person) {
  const candidates=everyone().filter(p=>p.id!==person?.id)
  if (!candidates.length) return ()=>[]
  const box=add(form,"fieldset")
  add(box,"legend",titles[type])
  const search=field(box,t("खोज्नुहोस्","Find")+" · "+titles[type],"search",120,false)
  const list=add(box,"div","","list")
  const checks=candidates.map(p=>{
    const node=add(list,"label")
    const input=add(node,"input")
    input.type="checkbox"
    input.checked=person?.[type].includes(p.id) ?? false
    node.append(label(p))
    return {input,node,p}
  })
  search.oninput=()=>{
    for (const {input,node,p} of checks) node.hidden=!input.checked && !matches(p,search.value)
  }
  return ()=>checks.filter(c=>c.input.checked).map(c=>c.p.id)
}

function editor(person) {
  const form=panel(el("actions"),person ? t("व्यक्ति र नाता सच्याउनुहोस्","Edit person and relationships") : t("व्यक्ति थप्नुहोस्","Add a person"))
  form.autocomplete="off"
  form.oninput=()=>{dirty=true}
  const name=field(form,t("पूरा नाम","Full name"),"text",120)
  name.value=person?.name ?? ""
  const alternate=field(form,t("अर्को लिपिमा नाम (जाँचेर सच्याउनुहोस्)","Other spelling (English or नेपाली) · check and edit"),"text",120,false)
  pairedInput(name,alternate,person?.alternate_name)
  const family=field(form,t("घर","Household"),"select")
  family.add(new Option(t("घर छान्नुहोस्","Choose a household"),""))
  for(const f of data.families) family.add(new Option(f.code+" · "+bothNames(f.representative,f.alternate_name),f.id))
  if (person) {
    family.value=String(person.family)
    family.disabled=!!person.deceased_on || !!person.continued_role || house(person.family)?.representative_person===person.id || (!!person.role && person.role!=="unset")
  }
  const year=field(form,t("जन्म वर्ष (ई.सं., ऐच्छिक)","Birth year (AD, optional)"),"number",4,false)
  year.min=1
  year.max=new Date().toLocaleString("en-GB",{year:"numeric",timeZone:"Asia/Kathmandu"})
  year.value=person?.birth_year ?? ""
  const suggestions=add(form,"small")
  suggestions.setAttribute("aria-live","polite")
  const similar=()=>everyone().filter(p=>p.id!==person?.id && [p.name,p.alternate_name].some(n=>nameMatch(n,name.value)||nameMatch(n,alternate.value)))
  name.oninput=()=>{
    const found=similar()
    suggestions.textContent=found.length?t("मिल्दो नाम जाँच्नुहोस्","Check similar names")+" · "+found.slice(0,6).map(label).join(", "):""
  }
  const parents=relatives(form,"parents",person)
  const partners=relatives(form,"partners",person)
  const id=person?.id ?? crypto.randomUUID()
  submit(form,person ? t("परिवर्तन बचत गर्नुहोस्","Save changes") : t("व्यक्ति दर्ता गर्नुहोस्","Save person"),async ()=>{
    const row={id,name:name.value.trim(),alternate_name:alternate.value.trim(),family:Number(family.value),birth_year:year.value ? Number(year.value) : null,
      parents:parents(),partners:partners(),revision:person?.revision ?? 0}
    const map=graph()
    if (!row.name || row.parents.some(pk=>row.partners.includes(pk) ||
      (row.birth_year && map.get(pk)?.birth_year>=row.birth_year))) return status(invalid)
    if (!person && similar().some(p=>p.family===row.family) &&
      !confirm(t("यो नाम पहिले छ। अर्को व्यक्ति हो?","A similar name exists in this household. Is this a different person?"))) return status("")
    if (!person && key) {
      await save({...data,queue:[...data.queue,row]})
      selected=id
      render()
      status(t("यही उपकरणमा सुरक्षित छ।","Saved on this device."))
      if (navigator.onLine) await sync()
    } else {
      if (await identity()!==data.owner) throw Object.assign(Error(),{status:403})
      await api(path,{...row,owner:data.owner})
      selected=id
      await refresh()
      status(t("सुरक्षित भयो।","Saved."))
    }
  })
}

const roles={
  unset:t("नाता खुलाउन बाँकी","Unclassified"),main:t("मूल परिवार","Main family"),
  cheli:t("चेली","Cheli"),bhanja:t("भान्जा","Bhanja"),bhanji:t("भान्जी","Bhanji"),
  son:t("भान्जा वा भान्जीको छोरा","Next generation son"),
  daughter:t("भान्जा वा भान्जीकी छोरी","Next generation daughter")
}
const states={
  review:t("जाँच गर्न बाँकी","Needs review"),independent:t("छुट्टै योगदान","Independent household"),
  shared:t("परिवारसँगै","Shares household"),optional:t("ऐच्छिक","Optional"),exempt:t("छुट","Exempt")
}
function choice(form,title,options,value) {
  const input=field(form,title,"select")
  for(const [id,text] of Object.entries(options)) input.add(new Option(text,id))
  input.value=value
  return input
}
function kinRegister(parent) {
  const box=add(parent,"details")
  add(box,"summary",t("चेली, भान्जा र भान्जी दर्ता","Cheli, Bhanja and Bhanji register"))
  const people=new Map(data.people.map(p=>[p.id,p]))
  const counts=add(box,"dl")
  for(const key of ["independent","optional","review"]) {
    add(counts,"dt",states[key])
    add(counts,"dd",String(data.people.filter(p=>(p.participation??"review")===key).length))
  }
  add(box,"small",t("छुट्टै र ऐच्छिकमा घर गनिन्छ। जाँच गर्न बाँकीमा व्यक्ति गनिन्छ।",
    "Independent and optional totals count households. Needs review counts people."))
  const filters=add(box,"div","","filters")
  const role=choice(filters,t("नाताअनुसार","Filter relationship"),{all:t("सबै","All"),...roles},"all")
  const state=choice(filters,t("सहभागिताअनुसार","Filter participation"),{all:t("सबै","All"),...states},"all")
  const find=field(box,t("नाम, आमा, बुबा वा कोड","Name, parent or code"),"search",120,false)
  const list=add(box,"div","","list")
  function update() {
    list.replaceChildren()
    for (const p of people.values()) {
      const parent=people.get(p.lineage_parent)
      if (role.value!=="all" && role.value!==p.role) continue
      if (state.value!=="all" && state.value!==p.participation) continue
      if (!matches(p,find.value) && !(parent && matches(parent,find.value))) continue
      const row=add(list,"article")
      const open=add(row,"button",label(p))
      open.onclick=()=>pick(p)
      add(row,"small",[roles[p.role],states[p.participation],parent?.name].filter(Boolean).join(" · "))
    }
    if (!list.childElementCount) add(list,"p",t("भेटिएन।","No matching people."))
  }
  find.oninput=role.onchange=state.onchange=update
  update()
}

function kinship(person) {
  if (!person.role) return
  const area=add(el("actions"),"section")
  const family=house(person.family)
  const lineage=data.people.find(p=>p.id===person.lineage_parent)
  add(area,"h3",roles[person.role]+" · "+states[person.participation])
  if(lineage) add(area,"p",t("नाता जोडिएको व्यक्ति","Linked parent")+" · "+label(lineage))
  if(person.deceased_on) {
    add(area,"p",t("निधन","Died")+" · "+display(person.deceased_on))
    return
  }
  if(person.continued_role) add(area,"p",t("घरको योगदान निरन्तर","Continuing the household contribution")+" · "+roles[person.continued_role])
  if(person.exemption_reason) add(area,"p",person.exemption_reason)
  if(person.participation==="shared") add(area,"p",t("सँगै योगदान","Contributes with")+" · "+family.representative+" · "+family.code)
  if (data.queue.length || data.pending || (!key && !navigator.onLine)) return
  const form=panel(area,t("नाता र योगदान मिलाउनुहोस्","Edit kinship and participation"))
  form.oninput=()=>{dirty=true}
  const role=choice(form,t("समुदायमा नाता","Community relationship"),roles,person.role)
  const parent=field(form,t("आमा वा बुबा","Linked parent"),"select")
  const hint=add(form,"small")
  const married=choice(form,t("विवाहित","Married"),{no:t("होइन","No"),yes:t("हो","Yes")},person.married?"yes":"no")
  const apart=choice(form,t("आमाबुबाबाट छुट्टिएको","Living separately from parents"),{no:t("होइन","No"),yes:t("हो","Yes")},person.separated?"yes":"no")
  const state=field(form,t("सहभागिता","Contribution status"),"select")
  const reason=field(form,t("छुटको कारण","Reason for exemption"),"textarea",200)
  reason.value=person.exemption_reason||""
  const guidance=add(form,"small")
  function visibility() {
    reason.disabled=reason.parentElement.hidden=state.value!=="exempt"
  }
  function update() {
    const child=["bhanja","bhanji"].includes(role.value)
    const next=["son","daughter"].includes(role.value)
    const link=child || next
    parent.disabled=parent.parentElement.hidden=!link
    const before=parent.value||person.lineage_parent
    parent.replaceChildren(new Option("—",""))
    const eligible=data.people.filter(p=>person.parents.includes(p.id) &&
      (child ? p.role==="cheli" : ["bhanja","bhanji"].includes(p.role)))
    for(const p of eligible) parent.add(new Option(label(p),p.id))
    if (eligible.some(p=>p.id===before)) parent.value=before
    hint.textContent=!link ? "" : child ?
      t("पहिले आमालाई चेलीका रूपमा दर्ता गरी आमाबुबाको सूचीमा जोड्नुहोस्।","First classify the mother as Cheli and link her under Parents.") :
      t("पहिले भान्जा वा भान्जीलाई आमाबुबाको सूचीमा जोड्नुहोस्।","Link the Bhanja or Bhanji under Parents first.")
    const other=data.people.find(p=>p.family===person.family && p.id!==person.id &&
      ["independent","optional"].includes(p.participation))
    const continuing=person.continued_role && person.role===role.value && (!link || parent.value===person.lineage_parent)
    const canCount=continuing || !link || (married.value==="yes" && apart.value==="yes" &&
      eligible.some(p=>p.id===parent.value && p.family!==person.family))
    const current=state.value||person.participation
    state.replaceChildren(new Option(states.review,"review"))
    if(continuing && role.value==="unset") state.add(new Option(states.independent,"independent"))
    if(role.value!=="unset") {
      for(const k of ["shared","exempt"]) state.add(new Option(states[k],k))
      if (!other && canCount) {
        const k=role.value==="daughter"?"optional":"independent"
        state.add(new Option(states[k],k))
      }
    }
    if([...state.options].some(o=>o.value===current)) state.value=current
    guidance.textContent=other ? t("यस घरको योगदान दर्ता छ","Already counted in this household")+" · "+other.name :
      canCount ? "" : t("छुट्टै योगदानका लागि विवाह भई घर छुट्टिएको हुनुपर्छ।","Separate participation requires marriage and a different household from the linked parent.")
    visibility()
  }
  role.onchange=parent.onchange=married.onchange=apart.onchange=update
  state.onchange=visibility
  update()
  submit(form,t("नाता सुरक्षित गर्नुहोस्","Save kinship"),async()=>{
    const exemption_reason=state.value==="exempt"?reason.value.trim():""
    if(state.value==="exempt" && !exemption_reason) return status(t("छुटको कारण चाहिन्छ।","Enter an exemption reason."))
    const request={owner:data.owner,submission_id:crypto.randomUUID(),id:person.id,revision:person.revision,
      role:role.value,lineage_parent:parent.disabled?null:parent.value,participation:state.value,
      married:married.value==="yes",separated:apart.value==="yes",exemption_reason}
    const summary=[label(person),roles[role.value],states[state.value]].join(" · ")
    await save({...data,pending:{kinship:true,request,summary}})
    render()
    if (navigator.onLine) await sync()
    else status(waiting)
  })
}

function household(person) {
  const f=house(person.family)
  if (!f || !data.changes) return
  const area=add(el("actions"),"section")
  add(area,"h3",f.code+" · "+bothNames(f.representative,f.alternate_name))
  if (f.parent) add(area,"p",t("मूल घर","Parent household")+" · "+house(f.parent)?.code)
  const branches=data.families.filter(h=>h.parent===f.id)
  if (branches.length) add(area,"p",t("छुट्टिएका घर","Branches")+" · "+branches.map(h=>h.code).join(", "))
  const events=data.changes.filter(c=>c.family===f.id || c.branch===f.id)
  if (events.length) {
    const log=add(area,"details")
    add(log,"summary",t("घरको इतिहास","Household history"))
    for (const c of events) {
      add(log,"small",when(c.recorded_at))
      if(c.effective_on) add(log,"p",(c.after_death ? t("निधनपछि उत्तराधिकार","Succession after death") : t("लागू मिति","Effective date"))+" · "+display(c.effective_on))
      if(c.activate_branch) add(log,"p",t("छुट्टै योगदान सुरु","Independent contributions started"))
      add(log,"p",house(c.family).code+" · "+c.previous+" → "+c.representative)
      if (c.branch) add(log,"p",house(c.branch).code+" · "+c.branch_head+" · "+t("सरेका सदस्य","Moved members")+" — "+c.moved.join(", "))
      add(log,"p",c.reason)
    }
  }
  if (data.queue.length || data.pending || (!key && !navigator.onLine)) return
  const members=data.people.filter(p=>p.family===f.id)
  const form=panel(area,t("प्रतिनिधि छान्नुहोस् वा घर छुट्याउनुहोस्","Choose representative or split household"))
  form.oninput=()=>{dirty=true}
  const mode=field(form,t("परिवर्तन","Change type"),"select")
  mode.add(new Option(t("प्रतिनिधि चयन","Appoint representative"),"head"))
  if (members.length>1) mode.add(new Option(t("घर छुट्याउने","Split household"),"split"))
  const previous=members.find(p=>p.id===f.representative_person)
  if(previous?.participation==="independent" && !previous.deceased_on)
    mode.add(new Option(t("निधनपछि उत्तराधिकारी","Succession after death"),"succession"))
  else add(form,"small",t("उत्तराधिकारका लागि हालको प्रतिनिधिलाई स्वतन्त्र योगदानकर्ताका रूपमा जोड्नुहोस्।","For succession, first link the current representative to the independent contribution profile."))
  const today=new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Kathmandu"}).format(new Date())
  const date=bsCalendar(form,t("लागू मिति","Effective date"),today,{add,choice,t,field})
  const note=add(form,"p")
  function eligible(p) {
    if(!previous || ["optional","exempt"].includes(p.participation)) return false
    const role=previous.continued_role || previous.role
    if(role==="main") return p.role==="main"
    if(role==="cheli") {
      if(previous.role==="unset") return p.role==="bhanja" && p.parents.includes(previous.id) &&
        members.some(m=>m.id===p.lineage_parent && m.role==="cheli" && m.deceased_on)
      return (p.role==="unset" && previous.partners.includes(p.id)) ||
        (p.role==="bhanja" && p.lineage_parent===previous.id && p.parents.includes(previous.id))
    }
    return ["bhanja","bhanji"].includes(role) && p.role==="son" && p.lineage_parent===previous.id && p.parents.includes(previous.id)
  }
  const moving=add(form,"fieldset")
  add(moving,"legend",t("नयाँ घरमा जाने सदस्य","Members moving to the new household"))
  const checks=members.filter(p=>!p.deceased_on).map(p=>{
    const row=add(moving,"label")
    const input=add(row,"input")
    input.type="checkbox"
    row.append(label(p))
    return {p,input}
  })
  const head=field(form,f.code+" · "+t("प्रतिनिधि","Representative"),"select")
  const branch=field(form,t("नयाँ घरको प्रतिनिधि","New household representative"),"select")
  const activateRow=add(form,"label")
  const activate=add(activateRow,"input")
  activate.type="checkbox"
  activateRow.append(t("विवाहित व्यक्ति छुट्टै बस्छन्। नयाँ घरको योगदान सुरु गर्नुहोस्।","Married and living separately. Start independent contributions for the new household."))
  const affected=data.families.filter(h=>h.verifier_order?.includes(f.representative_person))
  const transferRow=add(form,"label")
  const transfer=add(transferRow,"input")
  transfer.type="checkbox"
  transferRow.append(t("हस्तान्तरणको जिम्मेवारी पनि सार्नुहोस्","Transfer handover duties to successor"))
  add(transferRow,"small",affected.map(h=>h.code).join(", ")+" · "+t("यी परिवारको पुरानो प्रतिनिधि अनुमति फेरि दिनुपर्छ।","These hosts will need new ceremony delegations. Completed handovers stay unchanged."))
  const selectedIds=()=>mode.value==="split" ? checks.filter(c=>c.input.checked).map(c=>c.p.id) : []
  function choices() {
    const split=mode.value==="split"
    const succession=mode.value==="succession"
    transferRow.hidden=split || !affected.length || data.manage_handover===false
    if(split) transfer.checked=false
    const ids=selectedIds()
    moving.hidden=branch.parentElement.hidden=branch.disabled=!split
    for (const select of [head,branch]) {
      const current=select.value
      select.replaceChildren(new Option(t("सदस्य छान्नुहोस्","Choose a member"),""))
      for (const p of members) {
        if (p.deceased_on || (succession && !eligible(p))) continue
        if (ids.includes(p.id)!==(select===branch) || (!split && p.id===f.representative_person)) continue
        select.add(new Option(label(p),p.id))
      }
      if ([...select.options].some(o=>o.value===current)) select.value=current
    }
    const candidate=members.find(p=>p.id===branch.value)
    activateRow.hidden=!split || !candidate?.married || !["review","shared"].includes(candidate.participation) ||
      !["main","cheli","son","bhanja","bhanji"].includes(candidate.role) ||
      (["bhanja","bhanji","son"].includes(candidate.role) && (!candidate.lineage_parent || ids.includes(candidate.lineage_parent)))
    if(activateRow.hidden) activate.checked=false
    note.textContent=succession ? (head.options.length>1 ?
      t("निधनको मिति छान्नुहोस्। घरको कोड र एउटा योगदान कायम रहन्छ।","Choose the date of death. The code stays the same and one contribution continues.") :
      t("योग्य उत्तराधिकारी छैन। नाता र घर जाँच्नुहोस्।","No eligible successor. Check the household and relationship links.")) :
      split ? t("सिङ्कपछि नयाँ कोड आउँछ। छुट्टै योगदान सुरु नगरेसम्म समीक्षा बाँकी रहन्छ।","The new code is assigned at sync. Contributions need review unless activated below.") :
      t("प्रतिनिधिको नाम मात्र फेरिन्छ।","Only the representative changes.")
  }
  branch.onchange=()=>{activate.checked=false;choices()}
  mode.onchange=moving.onchange=choices
  choices()
  const reason=field(form,t("कारण","Reason for change"),"textarea",300)
  add(form,"p",t("पुराना भुक्तानी र खाताको पहुँच मूल घरमै रहन्छन्। पोर्टलमा पहुँच छुट्टै जाँच्नुहोस्।",
    "Past payments and account access stay with the original household. Review access separately in the portal."))
  submit(form,t("परिवर्तन पुष्टि गर्नुहोस्","Confirm household change"),async()=>{
    const ids=selectedIds()
    const names=members.filter(p=>ids.includes(p.id)).map(p=>p.name)
    if(date.value()>today) return status(t("भविष्यको मिति नमिल्ने।","Choose today or an earlier date."))
    const summary=mode.selectedOptions[0].text+" · "+display(date.value())+"\n"+f.code+" · "+bothNames(f.representative,f.alternate_name)+" → "+head.selectedOptions[0].text+
      (mode.value==="succession"?"\n"+note.textContent:"")+
      (ids.length?"\n"+(activate.checked ? states.independent : states.review):"")+
      (transfer.checked?"\n"+transferRow.textContent+"\n":"")+
      (ids.length ? "\n"+t("नयाँ घर","New household")+" · "+branch.selectedOptions[0].text+"\n"+names.join(", ") : "")
    if (!reason.value.trim() || !confirm(summary+"\n"+t("इन्टरनेट हुँदा यो परिवर्तन लागू हुन्छ। जारी राख्ने?","Apply this change when online?"))) return status("")
    const request={owner:data.owner,submission_id:crypto.randomUUID(),family:f.id,revision:f.revision,
      roster:Object.fromEntries(members.map(p=>[p.id,p.revision])),representative:head.value,
      effective_on:date.value(),after_death:mode.value==="succession",activate_branch:activate.checked,
      moving:ids,branch_head:ids.length ? branch.value : null,reason:reason.value.trim()}
    if(transfer.checked) request.transfer_hosts=Object.fromEntries(affected.map(h=>[h.id,h.handover_plan]))
    await save({...data,pending:{request,summary}})
    render()
    if (navigator.onLine) await sync()
    else status(waiting)
  })
}

function delegationRegister(parent) {
  if(!data.open_events) return
  const form=panel(parent,t("एक समारोहका लागि प्रतिनिधि","Delegate for one ceremony"))
  if(!data.open_events.length) {
    add(form,"p",t("पहिले खुला समारोहको आयोजकको प्राथमिकता सूची बनाउनुहोस्।","Set a host's handover list for an open ceremony first."))
    return
  }
  const event=field(form,t("समारोह","Open ceremony"),"select")
  event.add(new Option("—",""))
  for(const e of data.open_events) event.add(new Option(e.date+" · "+e.recipient+" · "+house(e.host).code,e.id))
  const body=add(form,"div")
  const editable=!data.pending && !data.queue.length && (key || navigator.onLine)
  event.onchange=()=>{
    body.replaceChildren()
    form.onsubmit=e=>e.preventDefault()
    const ceremony=data.open_events.find(e=>e.id===Number(event.value))
    if(!ceremony) return
    const principals=ceremony.verifiers.filter(v=>!v.grant)
    const grants=data.delegations.filter(g=>g.ceremony===ceremony.id && principals.some(v=>v.id===g.member))
    const active=grants.filter(g=>!g.revoked_at)
    const person=id=>data.people.find(p=>p.id===id)
    const title=g=>principals.find(v=>v.id===g.member).name+" → "+person(g.delegate)?.name
    for(const g of grants) {
      const row=add(body,"article")
      add(row,"strong",title(g))
      const valid=ceremony.verifiers.some(v=>v.grant===g.id)
      add(row,"small",when(g.recorded_at)+" · "+g.reason)
      if(g.revoked_at) add(row,"small",t("रद्द","Revoked")+" · "+when(g.revoked_at)+" · "+g.revocation_reason)
      else add(row,"small",valid?t("सक्रिय","Active"):t("घर परिवर्तन भयो। पुनः जाँच्नुहोस्।","Household changed. Review this delegation."))
    }
    if(!editable) return
    const member=field(body,t("अधिकार दिने व्यक्ति","Authorizing verifier"),"select")
    member.add(new Option("—",""))
    for(const v of principals) member.add(new Option(v.priority+". "+v.name+" · "+v.code,v.id))
    const fields=add(body,"div")
    member.onchange=()=>{
      fields.replaceChildren()
      form.onsubmit=e=>e.preventDefault()
      if(!member.value) return
      const grant=active.find(g=>g.member===Number(member.value))
      const delegate=field(fields,t("प्रतिनिधि","Temporary delegate"),"select")
      delegate.add(new Option("—",""))
      if(grant) delegate.disabled=delegate.parentElement.hidden=true
      else for(const p of data.people) {
        if(p.deceased_on || p.family===ceremony.host || house(ceremony.host).verifier_order.includes(p.id) ||
          active.some(g=>g.delegate===p.id)) continue
        delegate.add(new Option(label(p),p.id))
      }
      const reason=field(fields,t("कारण","Reason"),"textarea",240)
      const check=add(fields,"label")
      const auth=add(check,"input")
      auth.type="checkbox"
      auth.required=true
      check.append(t("मैले अधिकार दिने व्यक्तिको सहमति पुष्टि गरेको छु।","I confirmed the authorizing verifier’s consent."))
      add(fields,"small",t("यो समारोहका लागि मात्र। सिङ्क भएपछि मात्र लागू हुन्छ।","Only this ceremony. Changes take effect after sync."))
      const action=grant?t("प्रतिनिधि रद्द गर्नुहोस्","Revoke delegation"):t("प्रतिनिधि तोक्नुहोस्","Authorize delegate")
      add(fields,"button",action).type="submit"
      form.onsubmit=e=>{
        e.preventDefault()
        run(async()=>{
          if(!reason.value.trim()) return status(t("कारण लेख्नुहोस्।","Enter a reason."))
          const request={owner:data.owner,submission_id:crypto.randomUUID(),ceremony:ceremony.id,
            member:Number(member.value),delegate:grant?.delegate??delegate.value,
            household:grant?.household??person(delegate.value).family,authorized:auth.checked,reason:reason.value.trim()}
          if(grant) request.revoke=grant.id
          const summary=action+" · "+event.selectedOptions[0].text+" · "+
            (grant?title(grant):member.selectedOptions[0].text+" → "+delegate.selectedOptions[0].text)
          if(!confirm(summary)) return status("")
          await save({...data,pending:{delegation:true,request,summary}})
          render()
          if(navigator.onLine) await sync()
          else status(waiting)
        })
      }
    }
  }
  form.oninput=()=>{dirty=true}
}

function priorityRegister(parent) {
  if (!data.families.some(f=>Array.isArray(f.verifier_order))) return
  const form=panel(parent,t("हस्तान्तरणको जिम्मेवारी र प्राथमिकता","Handover responsibility and priority"))
  form.closest("details").id="handover-plan"
  const start=field(form,t("आयोजक परिवार","Host household"),"select")
  start.add(new Option("—",""))
  const title=f=>f.code+" · "+bothNames(f.representative,f.alternate_name)
  for(const f of data.families) start.add(new Option(title(f),f.id))
  const body=add(form,"div")
  const people=new Map(data.people.map(p=>[p.id,p]))
  start.onchange=()=>{
    body.replaceChildren()
    form.onsubmit=e=>e.preventDefault()
    const host=house(Number(start.value))
    if (!host) return
    const hosts=new Set(data.families.filter(f=>f===host || (host.handover_plan && host.handover_plan===f.handover_plan)).map(f=>f.id))
    const order=[...(host.verifier_order??[])]
    const editable=!data.pending && !data.queue.length && (key || navigator.onLine)
    const current=add(body,"p")
    const update=()=>{current.textContent=t("आयोजक","Hosts")+" · "+[...hosts].map(id=>title(house(id))).join(", ")}
    update()
    if(editable) {
      const others=add(body,"details")
      add(others,"summary",t("अरू आयोजक परिवार छान्नुहोस्","Share this list with other hosts"))
      const list=add(others,"div","","list")
      for(const f of data.families.filter(f=>f!==host)) {
        const row=add(list,"label")
        const check=add(row,"input")
        check.type="checkbox"
        check.checked=hosts.has(f.id)
        row.append(title(f))
        check.onchange=()=>{
          if (check.checked) hosts.add(f.id)
          else hosts.delete(f.id)
          update()
        }
      }
      add(others,"small",t("छानिएका परिवारको सूची मात्र बदलिन्छ।","Only checked households and the selected host receive the updated list."))
    }
    add(body,"small",t("क्रम सुझाव हो। सूचीका जोसुकैले हस्तान्तरण गर्न सक्नुहुन्छ।",
      "Any listed person can verify. Put the preferred person first."))
    const ranked=add(body,"div")
    function draw() {
      ranked.replaceChildren()
      order.forEach((id,i)=>{
        const row=add(ranked,"div","","tools")
        add(row,"span",(i+1)+". "+(people.has(id)?label(people.get(id)):t("पुनः जाँच्नुहोस्","Review member")))
        if(!editable) return
        function control(text,change) {
          const node=add(row,"button",text)
          node.type="button"
          node.onclick=()=>{change();dirty=true;draw()}
        }
        if(i) control(t("माथि","Move up"),()=>{order.splice(i-1,0,...order.splice(i,1))})
        control(t("हटाउनुहोस्","Remove"),()=>order.splice(i,1))
      })
      if(!order.length) add(ranked,"p",t("सूची छैन।","No verifiers assigned."))
    }
    draw()
    if(!editable) return
    const search=field(body,t("जिम्मेवार व्यक्ति खोज्नुहोस्","Find a verifier"),"search",120,false)
    const results=add(body,"div","","list")
    search.oninput=()=>{
      results.replaceChildren()
      if(!search.value.trim()) return
      for(const p of people.values()) {
        if (p.deceased_on || hosts.has(p.family) || order.includes(p.id) || !matches(p,search.value)) continue
        const option=add(results,"button",label(p))
        option.type="button"
        option.onclick=()=>{order.push(p.id);dirty=true;draw();search.value="";results.replaceChildren()}
      }
      if(!results.childElementCount) add(results,"small",t("अर्को घरको व्यक्ति खोज्नुहोस्।","Choose someone from outside the host households."))
    }
    const saveButton=add(body,"button",t("प्राथमिकता सुरक्षित गर्नुहोस्","Save handover priority"))
    saveButton.type="submit"
    form.onsubmit=e=>{
      e.preventDefault()
      run(async()=>{
        if(!order.length || order.some(id=>!people.has(id)||hosts.has(people.get(id).family)))
          return status(t("आयोजक बाहिरका व्यक्ति छान्नुहोस्।","Choose at least one verifier. Remove any host household members."))
        const summary=current.textContent+" — "+order.map(id=>label(people.get(id))).join(" → ")
        if(!confirm(t("छानिएका परिवारको सूची बदल्ने?","Replace the priority lists for these hosts?")+"\n"+summary)) return status("")
        const request={owner:data.owner,submission_id:crypto.randomUUID(),verifiers:order,
          hosts:Object.fromEntries([...hosts].map(id=>[id,house(id).revision])),
          member_homes:Object.fromEntries(order.map(id=>[id,people.get(id).family]))}
        await save({...data,pending:{priority:true,request,summary}})
        render()
        if(navigator.onLine) await sync()
        else status(waiting)
      })
    }
  }
  form.oninput=e=>{if(e.target!==start) dirty=true}
  return home=>{
    form.closest("details").open=true
    start.value=String(home.id)
    start.dispatchEvent(new Event("change"))
    start.focus()
  }
}

function branchRegister(parent) {
  if (!data.branches) return
  const box=add(parent,"details")
  box.id="branches"
  add(box,"summary",t("वंश शाखा र परिवार कोड","Ancestral branches and household codes"))
  for(const b of data.branches) {
    const homes=data.families.filter(f=>f.ancestry===b.id)
    const section=add(box,"details")
    add(section,"summary",branchLabel(b)+" ("+homes.length+")")
    for(const f of homes) {
      add(section,"p",f.code+" · "+bothNames(f.representative,f.alternate_name))
      add(section,"small",[f.legacy_code,...(f.aliases??[]),...f.members].filter(Boolean).join(" · "))
    }
  }
  if (data.queue.length || data.pending) return
  if (navigator.onLine) {
    const branch=panel(box,t("शाखा थप्नुहोस्","Add ancestral branch"))
    branch.closest("details").id="create-branch"
    const clan=field(branch,t("खलक","Clan"),"text",80)
    const name=field(branch,t("शाखाको नाम","Branch name"),"text",80)
    branch.oninput=()=>{dirty=true}
    submit(branch,t("शाखा दर्ता","Save branch"),async()=>{
      const result=await api(path+"/branches",{owner:data.owner,clan:clan.value,name:name.value})
      await refresh()
      status(branchLabel(result))
    })
  }
  if (!data.branches.length) return add(box,"p",t("पहिले अनलाइन हुँदा शाखा थप्नुहोस्।","Add a branch online first."))
  if (!key && !navigator.onLine) return
  const form=panel(box,t("स्थायी कोड दिनुहोस्","Assign permanent code"))
  form.oninput=()=>{dirty=true}
  const group=field(form,t("शाखा","Ancestral branch"),"select")
  group.add(new Option("—",""))
  for(const b of data.branches) group.add(new Option(branchLabel(b),b.id))
  const home=field(form,t("घर छान्नुहोस्","Choose household"),"select")
  home.add(new Option("—",""))
  for(const f of data.families.filter(f=>!f.ancestry)) home.add(new Option(f.code+" · "+bothNames(f.representative,f.alternate_name),f.id))
  home.add(new Option(t("नयाँ घर","New household"),"new"))
  const rep=field(form,t("प्रतिनिधिको नाम","Representative name"),"text",120)
  const alternate=field(form,t("अर्को लिपिमा नाम (जाँचेर सच्याउनुहोस्)","Other spelling (English or नेपाली) · check and edit"),"text",120,false)
  pairedInput(rep,alternate)
  alternate.disabled=alternate.parentElement.hidden=true
  rep.disabled=rep.parentElement.hidden=true
  const warning=add(form,"p")
  warning.setAttribute("aria-live","polite")
  function checkName(){
    const matches=home.value==="new"?data.families.filter(f=>[f.representative,f.alternate_name,...(f.members??[])].some(n=>nameMatch(n,rep.value)||nameMatch(n,alternate.value))):[]
    warning.textContent=matches.length?t("पहिले यी घर जाँच्नुहोस्","Check existing households before registering")+" · "+matches.map(f=>f.code+" · "+bothNames(f.representative,f.alternate_name)).join(", "):""
  }
  home.onchange=()=>{alternate.disabled=alternate.parentElement.hidden=rep.disabled=rep.parentElement.hidden=home.value!=="new";checkName()}
  alternate.oninput=checkName
  rep.oninput=checkName
  add(form,"small",t("एउटै घरमा बस्ने सदस्यलाई एउटै कोड दिनुहोस्। सिङ्क भएपछि नम्बर पक्का हुन्छ।","Use one code for everyone contributing together. The server assigns the number at sync."))
  submit(form,t("कोड पुष्टि गर्नुहोस्","Confirm registration"),async()=>{
    const f=house(Number(home.value))
    const representative=f?.representative ?? rep.value.trim()
    const alternate_name=f?.alternate_name ?? alternate.value.trim()
    if(!representative) return status(invalid)
    checkName()
    const summary=(warning.textContent?warning.textContent+"\n":"")+group.selectedOptions[0].text+" · "+(f?.code ?? "")+" · "+bothNames(representative,alternate_name)
    if(!confirm(summary+"\n"+t("स्थायी शाखा पुष्टि गर्ने?","Confirm this permanent branch assignment?"))) return status("")
    const request={owner:data.owner,submission_id:crypto.randomUUID(),family:f?.id??null,representative,alternate_name,
      revision:f?.revision??0,ancestry:Number(group.value)}
    if(!f){
      const normalized=name=>name.normalize("NFC").trim().replace(/\s+/g," ").toLowerCase()
      request.reviewed_namesakes=data.families.filter(h=>h.ancestry===request.ancestry &&
        [h.representative,h.alternate_name].some(n=>n && [normalized(representative),normalized(alternate_name)].includes(normalized(n)))).map(h=>h.id)
    }
    await save({...data,pending:{registration:true,request,summary}})
    render()
    if(navigator.onLine) await sync()
    else status(waiting)
  })
}
function branchLabel(b) {
  return String(b.number).padStart(2,"0")+" · "+b.clan+" / "+b.name
}

let updateLocation
let openingTarget = location.hash.slice(1)
function treeSections(overview) {
  const nav=add(overview,"nav")
  nav.id="tree-nav"
  nav.setAttribute("aria-label",t("वंशवृक्षका खण्ड","Family tree sections"))
  const groups={}
  for(const [id,name] of [
    ["people",t("सदस्य","People")],
    ["homes",t("परिवार","Families")],
    ["events",t("समारोह","Events")],
    ["setup",t("तयारी","Setup")],
  ]) {
    const group=add(overview,"section","","tree-group")
    group.id="tree-"+id
    groups[id]=group
    const heading=add(group,"h2",name)
    heading.tabIndex=-1
    const tab=add(nav,"button",name)
    tab.type="button"
    tab.setAttribute("aria-controls",group.id)
    tab.onclick=()=>{heading.focus({preventScroll:true});group.scrollIntoView()}
  }
  return groups
}

function finishSections(groups) {
  const nav=el("tree-nav")
  const sections=Object.values(groups)
  const tabs=Array.from(nav.children)
  for(const [i,section] of sections.entries()) {
    if(section.children.length===1) section.hidden=tabs[i].hidden=true
  }
  function highlight() {
    const visible=sections.filter(section=>!section.hidden)
    const bottom=window.scrollY>0 && window.scrollY+innerHeight>=document.documentElement.scrollHeight-2
    const current=bottom ? visible.at(-1) : visible.filter(section=>section.getBoundingClientRect().top<=100).at(-1) ?? visible[0]
    tabs.forEach((tab,i)=>{
      if(sections[i]===current) tab.setAttribute("aria-current","location")
      else tab.removeAttribute("aria-current")
    })
  }
  if(updateLocation) window.removeEventListener("scroll",updateLocation)
  updateLocation=highlight
  window.addEventListener("scroll",updateLocation,{passive:true})
  highlight()
  const target=openingTarget && el(openingTarget)
  if (target && target.tagName==="DETAILS" && nav.parentElement.contains(target)) {
    target.open=true
    requestAnimationFrame(()=>{if(target.isConnected) target.scrollIntoView()})
  }
}

function render() {
  dirty=false
  el("gate").hidden=true
  el("desk").hidden=false
  const overview=el("overview")
  const report=el("report"), actions=el("actions")
  report.replaceChildren()
  actions.replaceChildren()
  overview.replaceChildren()
  const controls=add(overview,"div","","tools")
  const syncControl=button(controls,t("अद्यावधिक गर्नुहोस्","Sync now"),()=>{
    if (dirty && !confirm(t("नबचाइएको फारम छोड्ने?","Discard unsaved changes and refresh?"))) return status("")
    return sync()
  })
  button(controls,t("बन्द गर्नुहोस्","Lock"),()=>location.reload())
  syncControl.id="setup-sync"
  const queuedCount=(data.contactQueue?.length??0)+(data.attendanceQueue?.length??0)
  if (key) button(controls,t("स्थानीय प्रति हटाउनुहोस्","Remove saved copy"),async ()=>{
    if (queuedCount || data.pending || data.queue.length || !confirm(t("उपकरणबाट हटाउने?","Remove this device copy?"))) return status("")
    await archive("remove",key,null,slot)
    location.reload()
  }).disabled=!!queuedCount || !!data.queue.length || !!data.pending
  add(overview,"small",t("अन्तिम अद्यावधिक","Last refresh")+" · "+when(data.as_of)+" · "+waiting+" "+(queuedCount+data.queue.length+Number(!!data.pending)))
  const groups=treeSections(overview)
  openProfile=householdProfiles(groups.homes,data,{
    t,add,field,when,graph,roles,states,pick,api,identity,householdIndex,
    contact:f=>openContact?.(f),
    plan:f=>{
      if(dirty) return status(t("पहिले फाराम सेभ गर्नुहोस्।","Save the open form first."))
      openPlan?.(f)
    }
  })
  const explore=relationshipExplorer(groups.homes,data,{t,add,field,graph,roles,states,profile:openProfile})
  const finder=add(groups.people,"div")
  finder.id="finder"
  groups.people.append(report,actions)
  const review=verification(groups.setup,data,{
    add,field,choice,t,states,branchLabel,pick,when,
    merges:(request,show)=>run(async()=>{
      if(!navigator.onLine || data.pending || data.queue.length || queuedCount || dirty)
        return status(t("पहिले सम्पादन र सिङ्क सक्नुहोस्।","Finish editing and sync online first."))
      if(await identity()!==data.owner) return status(t("पहिलेको खाता खोल्नुहोस्।","Use the account that downloaded this tree."))
      try {
        const result=await api(path+"/merges",request)
        if(show) {show(result);status("");return}
        await refresh()
        el("verification").open=true
        status(t("घरको अभिलेख अद्यावधिक भयो।","Household register updated. Refresh other devices."))
      } catch(error) {
        if(error.status!==400) throw error
        status(t("अभिलेख फेरिएको वा समय सकिएको हुन सक्छ। पुनः जाँच्नुहोस्।","Change blocked. Refresh and check records, open phones and preview expiry."))
      }
    }),
    openContact:home=>openContact?.(home),
    openPlan:home=>{
      if(dirty) return status(t("पहिले फारम सेभ गर्नुहोस्।","Save the open form first."))
      openPlan?.(home)
    }
  })
  if(review) launch(groups.setup,data,review,{add,field,t,slug,roles,when})
  if(data.dashboard){
    const panel=add(groups.events,"details")
    panel.id="dashboard"
    panel.open=location.hash==="#dashboard"
    add(panel,"summary",t("समुदायको सारांश","Community overview"))
    let recorderPending=false
    try {
      recorderPending=JSON.parse(localStorage.getItem("ghormu.ceremony-recorder.v1"))?.pendingFor?.startsWith(base+"/ceremonies/")
    } catch { /* Device storage unavailable */ }
    if(queuedCount || data.pending || data.queue.length || recorderPending)
      add(panel,"p",t("सिङ्क हुन बाँकी परिवर्तन यहाँ समावेश छैनन्।","Unsynced changes are excluded from this overview."))
    function jump(id,event){
      const box=el(id)
      if(!box) return
      if(event && dirty) return status(t("पहिले फारम सेभ गर्नुहोस्।","Save the open form first."))
      box.open=true
      const picker=box.querySelector("select")
      if(event && picker){
        picker.value=String(event)
        picker.dispatchEvent(new Event("change"))
      }
      box.scrollIntoView()
    }
    renderDashboard(add(panel,"div","","gh-dashboard"),data.dashboard,t,{
      notices:()=>jump("sagun"),attendance:event=>jump("attendance",event)
    })
  }
  const queue=add(overview,"div")
  el("tree-nav").before(queue)
  if (data.pending) {
    add(queue,"p",[data.pending.summary,data.pending.request.reason].filter(Boolean).join(" · "))
    button(queue,t("स्थानीय अनुरोध हटाउनुहोस्","Discard pending household change"),async()=>{
      if (!confirm(t("स्थानीय अनुरोध मात्र हट्छ। लागू भइसकेको परिवर्तन उल्टिँदैन।","Remove this local request? This cannot undo a change already received."))) return status("")
      await save({...data,pending:null})
      render()
      status("")
    })
  }
  for (const p of data.queue) {
    const item=add(queue,"div","","tools")
    add(item,"span",label(p))
    const used=data.queue.some(q=>q.parents.includes(p.id) || q.partners.includes(p.id))
    button(item,t("स्थानीय दर्ता हटाउनुहोस्","Discard queued person"),async ()=>{
      if (!confirm(t("यो स्थानीय दर्ता मात्र हटाउने?","Remove only this local copy? This cannot undo an upload."))) return status("")
      await save({...data,queue:data.queue.filter(q=>q.id!==p.id)})
      render()
      status("")
    }).disabled=used
    if (used) add(item,"small",t("पहिले सम्बन्धित दर्ता पठाउनुहोस्।","Another queued person depends on this record."))
  }
  if(data.sagun) attendance(groups.events,data,{
    t,add,button,field,choice,submit,status,dirty:()=>{dirty=true},
    change:async(edit,discard=false)=>{
      const queue=(data.attendanceQueue??[]).filter(q=>recordKey(q)!==recordKey(edit))
      if(!discard) {
        if(!key && !navigator.onLine) return status(t("पहिले अफलाइन सुविधा खोल्नुहोस्।","Enable offline storage first."))
        queue.push(edit)
      }
      await save({...data,attendanceQueue:queue})
      render()
      if(navigator.onLine && !discard) await sync()
      else status(queue.length?waiting:"")
    }
  })
  const localDraft=data.pending?.sagun && !data.pending.attempted && !data.pending.request.confirm
    ? data.pending.request : null
  if(data.sagun) sagunRegister(groups.events,data,{
    localDraft,button,when,
    contacted:!data.pending && !data.queue.length && (key || navigator.onLine) ? async (id,summary)=>{
      if(dirty || !confirm(summary)) return status(dirty?t("पहिले फारम सेभ गर्नुहोस्।","Save the open form first."):"")
      await save({...data,pending:{contacted:true,request:{owner:data.owner,id},summary}})
      render()
      if(navigator.onLine) await sync()
      else status(waiting)
    } : null,
    t,add,choice,field,submit,status,dirty:()=>{dirty=true},
    editable:(!data.pending || localDraft) && !data.queue.length && (key || navigator.onLine),
    update:async (request,summary)=>{
      await save({...data,pending:{sagun:true,request,summary}})
      render()
      if(navigator.onLine) await sync()
      else status(waiting)
    }
  })
  const openContact=contactRegister(groups.homes,data,{
    t,when,add,button,choice,field,submit,status,waiting,
    dirty:()=>{dirty=true},
    canLeave:()=>{
      if(dirty&&!confirm(t("नबचाएको विवरण हटाउने?","Discard unsaved form changes?"))) return false
      dirty=false
      return true
    },
    discard:async id=>{
      await save({...data,contactQueue:data.contactQueue.filter(c=>c.family!==id)})
      render()
      status("")
    },
    update:async edit=>{
      if(!key){
        if(await identity()!==data.owner) throw Object.assign(Error(),{status:403})
        try { await api(path+"/contacts",edit) }
        catch(error){
          if(error.status!==400) throw error
          return status(t("विवरण जाँच्नुहोस् र फेरि सिङ्क गर्नुहोस्।","Check the details and sync to review the latest contact."))
        }
        await refresh()
        return status(t("सम्पर्क सुरक्षित भयो।","Contact saved."))
      }
      const remaining=(data.contactQueue??[]).filter(c=>c.family!==edit.family)
      await save({...data,contactQueue:[...remaining,edit]})
      render()
      if(navigator.onLine) await sync()
      else status(waiting)
    }
  })
  onboarding(groups.setup,data,{
    homes:groups.homes,choice,run,
    openContact:f=>openContact?.(f),
    openPlan:f=>{
      if(dirty) return status(t("पहिले फारम सेभ गर्नुहोस्।","Save the open form first."))
      openPlan?.(f)
    },
    t,add,button,field,branchLabel,roles,dirty:()=>{dirty=true},
    saveBatch:async pending=>{
      if(!key && !navigator.onLine) return status(t("पहिले अफलाइन सुविधा खोल्नुहोस्।","Enable offline storage before disconnecting."))
      await save({...data,pending})
      render()
      if(navigator.onLine) await sync()
      else status(waiting)
    }
  })
  branchRegister(groups.homes)
  const openPlan=data.manage_handover===false ? null : priorityRegister(groups.events)
  if (openingTarget==="handover-plan" && params.get("community")===data.community) {
    const host=house(Number(params.get("host")))
    if(host) openPlan?.(host)
  }
  if(data.manage_handover!==false) delegationRegister(groups.events)
  if(data.people.some(p=>p.role)) kinRegister(groups.homes)
  renderPeople(finder,explore)
  finishSections(groups)
}
function renderPeople(finder,explore) {
  if (!data.families.length) return add(finder,"p",t("पहिले पोर्टलमा घर दर्ता गर्नुहोस्।","Register a household in the portal first."))
  const people=everyone()
  if (people.length) {
    const search=field(finder,t("नाम वा घरको कोड खोज्नुहोस्","Find by name or household code"),"search",120,false)
    search.placeholder=t("नाम वा घरको कोड","Name or code")
    const list=add(finder,"div","","list")
    const index=householdIndex({...data,people})
    list.id="results"
    search.setAttribute("aria-controls",list.id)
    search.oninput=()=>{
      list.replaceChildren()
      if (!search.value.trim()) return
      const term=search.value.normalize("NFC").trim().toLowerCase().replace(/[०-९]/g,n=>String(n.charCodeAt(0)-2406))
      const results=people.filter(p=>matches(p,term) || index.get(p.family)?.includes(term))
      for (const p of results) {
        const option=add(list,"button",label(p))
        option.onclick=()=>pick(p)
      }
      if(!results.length) add(list,"p",t("भेटिएन।","No matching people."))
    }
    const picker=field(finder,t("व्यक्ति छान्नुहोस्","Select a person"),"select")
    for (const p of people) picker.add(new Option(label(p),p.id))
    const person=people.find(p=>p.id===selected) ?? people[0]
    selected=person.id
    picker.value=selected
    picker.onchange=()=>{pick(people.find(p=>p.id===picker.value));picker.value=selected}
    const previous=people.find(p=>p.id===trail.at(-1))
    if(previous) {
      const back=add(finder,"button","← "+t("फर्कनुहोस्","Back to")+" "+previous.name)
      back.id="tree-back"
      back.onclick=()=>pick(previous,true)
    }
    showTree(person)
    if(explore){
      const links=add(finder,"button",t("नाता हेर्नुहोस्","Explore connections")+" · "+person.name)
      links.type="button"
      links.onclick=()=>explore(person.id)
    }
    if(openProfile && house(person.family)){
      const view=add(finder,"button",t("घरको विवरण","Household profile")+" · "+house(person.family).code)
      view.type="button"
      view.onclick=()=>openProfile(house(person.family))
    }
    kinship(person)
    household(person)
    if (data.pending) return
    if (!data.queue.length && navigator.onLine) editor(person)
  } else { finder.hidden=true; add(el("report"),"p",t("पहिलो व्यक्तिको नाम थप्नुहोस्।","Add the first person to start the tree.")) }
  add(el("actions"),"small",t("बच्चाको विवरणमा आमाबुबा छान्नुहोस्। पुरानो विवरण सच्याउन इन्टरनेट चाहिन्छ।","Choose parents on the child’s record. Editing saved records requires a connection and an empty queue."))
  editor()
}
async function start() {
  const gate = el("gate")
  gate.hidden = false
  const online = button(gate,t("अनलाइन मात्र","Continue online only"),async () => {
    data = await snapshot(await identity())
    render()
    status("")
    openingTarget=""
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
    if (!(await caches.match("/recorder/tree.html"))) throw Error()
  } catch {
    if (!salt) return status(t("अफलाइन सेवा उपलब्ध छैन।","Offline setup unavailable."))
  }
  add(gate,"p",t("आफ्नो उपकरणमा अनलाइन हुँदा पासवाक्य राख्नुहोस्। यो पृष्ठ बुकमार्क गर्नुहोस्। पासवाक्य हराएमा नपठाइएका विवरण फिर्ता आउँदैन।",
    "Set up online on a private device and bookmark this page. Keep the passphrase safe. Lost passphrases cannot recover unsynced people."))
  add(gate,"small",t("यस प्रतिमा निजी फोन र इमेल पनि रहन्छन्।","The encrypted tree includes private household phone numbers and email addresses."))
  const form = add(gate,"form")
  const pass = field(form,t("पासवाक्य (कम्तीमा १२ अक्षर)","Device passphrase (12 characters minimum)"),"password",256)
  pass.minLength = 12
  pass.autocomplete = "off"
  submit(form,salt ? t("खोल्नुहोस्","Unlock") : t("अफलाइनका लागि तयार","Enable offline tree"),async () => {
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
    try { if (navigator.onLine) await sync() } finally { openingTarget="" }
  })
  await new Promise(resolve => window.addEventListener("pagehide",resolve,{once:true}))
}

function closeProfileHistory(){
  const panel=document.querySelector("#profiles .profile details")
  if(panel){panel.open=false;panel.querySelector("div")?.remove()}
}
window.addEventListener("offline",closeProfileHistory)
window.addEventListener("online",() => {
  closeProfileHistory()
  if (data && !document.hidden) {
    if (dirty) status(t("फारम सकेपछि पठाउनुहोस्।","Finish the open form, then sync."))
    else run(sync)
  }
})
window.addEventListener("pageshow",e => { if (e.persisted) location.reload() })
let hiddenAt
document.addEventListener("visibilitychange",() => {
  if (document.hidden) hiddenAt = Date.now()
  else if (data && Date.now()-hiddenAt > 60000) location.reload()
})
if (!/^[\w-]+$/.test(slug ?? "")) status(t("पोर्टलबाट खोल्नुहोस्।","Open the tree from the portal."))
else if (navigator.locks) navigator.locks.request(slot,{ifAvailable:true},lock =>
  lock ? start() : status(t("अर्को ट्याब बन्द गर्नुहोस्।","Close the other family tree tab and reload.")))
else start()
