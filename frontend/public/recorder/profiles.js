import { bothNames } from "./names.js"
import { bytes, derive, readRecorder, recorderStorage } from "./device.js"
import { archive } from "./history.js"
import { itemText, paise } from "./exports.js"
import { display } from "./sagun.js"

const title=f=>f.code+" · "+bothNames(f.representative,f.alternate_name)
const normalize=value=>value.normalize("NFC").toLowerCase().replace(/[०-९]/g,d=>String(d.charCodeAt(0)-2406)).replace(/[\s-]/g,"")

// Never put register data, keys or passwords in the tree snapshot.
async function ledger(data,pass,{identity,api}){
  let snapshot
  if(navigator.onLine){
    if(await identity()!==data.owner) throw Error()
    snapshot=await api("communities/"+data.community+"/history")
  }else{
    const envelope=JSON.parse(localStorage.getItem(recorderStorage))
    const key=await derive(pass,bytes(envelope.salt))
    const pack=await readRecorder(envelope,key)
    if(!pack.history || pack.owner!==data.owner || pack.community!==data.community || navigator.onLine) throw Error()
    snapshot=await archive("load",key)
    if(navigator.onLine) throw Error()
  }
  if(snapshot?.owner!==data.owner || snapshot.community!==data.community) throw Error()
  return snapshot
}

function transactions(root,id,snapshot,{t,add,when}){
  const names=new Map(snapshot.families.map(f=>[f.id,title(f)]))
  if(!names.has(id)) throw Error()
  const events=new Map(snapshot.ceremonies.map(c=>[c.id,c]))
  const money=n=>n<0n?"−"+money(-n):t("रु. ","NPR ")+(n/100n).toLocaleString(t("ne-NP","en-IN"))+"."+
    (n%100n).toLocaleString(t("ne-NP","en-IN"),{minimumIntegerDigits:2})
  const rows=new Map()
  for(const r of snapshot.contributions){
    const c=events.get(r.ceremony)
    if(!c || c.host===r.family || (r.family!==id && c.host!==id)) continue
    const key=r.ceremony+"/"+r.family
    if((r.revision??0)>=(rows.get(key)?.revision??0)) rows.set(key,r)
  }
  add(root,"small",t("सिंक भएका विवरण मात्र","Synced records only")+" · "+when(snapshot.as_of))
  const totals=add(root,"dl")
  let given=0n,received=0n,aid=0n
  for(const r of [...rows.values()].sort((a,b)=>events.get(b.ceremony).date.localeCompare(events.get(a.ceremony).date))){
    const c=events.get(r.ceremony),sent=r.family===id,value=paise(r.amount)
    if(sent) given+=value
    else received+=value
    const line=add(root,"article")
    add(line,"strong",(sent?t("दिएको","Given"):t("पाएको","Received"))+" · "+money(value))
    add(line,"p",[names.get(sent?c.host:r.family),c.recipient,display(c.date),itemText(r.items)].filter(Boolean).join(" · "))
  }
  for(const [label,value] of [[t("दिएको जम्मा","Total given"),given],[t("पाएको जम्मा","Total received"),received]]){
    const group=add(totals,"div")
    add(group,"dt",label)
    add(group,"dd",money(value))
  }
  if(!rows.size) add(root,"p",t("योगदान भेटिएन।","No contributions recorded."))
  add(root,"h4",t("प्राप्त सहायता","Assistance received"))
  if(!snapshot.assistance) return add(root,"p",t("अनलाइन अद्यावधिक गर्नुहोस्।","Refresh the saved register online."))
  const total=add(root,"strong")
  for(const r of snapshot.assistance.filter(r=>r.family===id)){
    aid+=paise(r.amount)*(r.reversed?-1n:1n)
    add(root,"p",[display(r.date),money(paise(r.amount)),r.reversed?t("फिर्ता","Reversed"):""].filter(Boolean).join(" · "))
  }
  total.textContent=money(aid)
}

function financialPanel(profile,data,home,ui){
  const {t,add,field}=ui
  const panel=add(profile,"details")
  add(panel,"summary",t("योगदान र सहायता","Contributions and assistance"))
  panel.ontoggle=()=>{
    panel.querySelector("div")?.remove()
    if(!panel.open) return
    const body=add(panel,"div")
    const form=add(body,"form")
    const offline=!navigator.onLine
    if(offline) add(form,"p",t("यस उपकरणमा पहिले सुरक्षित गरेको समारोह रजिस्टर चाहिन्छ।","Requires ceremony history previously saved on this device."))
    const pass=offline?field(form,t("रजिस्टरको पासफ्रेज","Recorder passphrase"),"password",256):null
    if(pass) pass.autocomplete="off"
    const load=add(form,"button",offline?t("सुरक्षित विवरण खोल्नुहोस्","Unlock saved history"):t("विवरण हेर्नुहोस्","View financial history"))
    load.type="submit"
    const output=add(body,"div")
    form.onsubmit=async e=>{
      e.preventDefault()
      if(load.disabled) return
      load.disabled=true
      output.replaceChildren()
      try{
        if(offline===navigator.onLine) throw Error()
        const pending=ledger(data,pass?.value,ui)
        if(pass) pass.value=""
        const snapshot=await pending
        if(!body.isConnected || !panel.open) return
        transactions(output,home.id,snapshot,ui)
        form.remove()
      }catch{
        output.textContent=offline?t("पासफ्रेज र सुरक्षित रजिस्टर जाँच्नुहोस्।","Check the passphrase and saved register."):t("पहुँच र जडान जाँच्नुहोस्।","Check account access and connection.")
      }finally{load.disabled=false}
    }
  }
}

export function householdProfiles(root,data,ui){
  if(!data.families.length) return
  const {t,add,field,graph,roles,states,pick,householdIndex}=ui
  const box=add(root,"details")
  box.id="profiles"
  add(box,"summary",t("घरको विवरण","Household profiles"))
  const search=field(box,t("नाम वा घर कोड खोज्नुहोस्","Find a household profile"),"search",120,false)
  search.autocomplete="off"
  const list=add(box,"div","","list")
  const profile=add(box,"div","","profile")
  const nodes=graph()
  const index=householdIndex({...data,people:[...nodes.values()]})
  const homes=new Map(data.families.map(f=>[f.id,f]))
  function browse(){
    profile.replaceChildren()
    list.replaceChildren()
    const term=normalize(search.value)
    for(const f of homes.values()){
      if(!normalize(index.get(f.id)).includes(term)) continue
      add(list,"button",title(f)).onclick=()=>open(f)
    }
    if(!list.childElementCount) add(list,"p",t("घर भेटिएन।","No matching households."))
  }
  function open(f){
    box.open=true
    list.replaceChildren()
    profile.replaceChildren()
    const heading=add(profile,"h3",title(f))
    heading.tabIndex=-1
    add(profile,"button",t("सूचीमा फर्कनुहोस्","Household list")).onclick=()=>{browse();search.focus()}
    const branch=data.branches?.find(b=>b.id===f.ancestry)
    add(profile,"p",[branch?.clan,branch?.name,f.legacy_code].filter(Boolean).join(" · "))
    add(profile,"h4",t("सदस्य र नाता","Members and relationships"))
    const members=[...nodes.values()].filter(p=>p.family===f.id)
    const person=id=>[nodes.get(id)?.name,homes.get(nodes.get(id)?.family)?.code].filter(Boolean).join(" · ")
    if(!members.length) add(profile,"p",t("सदस्य दर्ता छैन।","No member profiles recorded."))
    for(const p of members){
      const card=add(profile,"article")
      add(card,"button",bothNames(p.name,p.alternate_name)).onclick=()=>pick(p)
      add(card,"p",[roles[p.role],states[p.participation],p.deceased_on?t("दिवंगत","Deceased"):"",p.revision===0?t("सिंक हुन बाँकी","Pending sync"):""].filter(Boolean).join(" · "))
      for(const [label,ids] of [[t("आमाबुबा","Parents"),p.parents],[t("जीवनसाथी","Partners"),p.partners],[t("सन्तान","Children"),p.children]]){
        const names=[...ids].map(person).filter(Boolean)
        if(names.length) add(card,"small",label+" · "+names.join(", "))
      }
    }
    if(data.contacts){
      add(profile,"h4",t("सम्पर्क","Contact"))
      const pending=data.contactQueue?.find(c=>c.family===f.id)
      const c=pending??data.contacts.find(c=>c.family===f.id)
      if(c){
        add(profile,"p",[c.recipient,c.place||c.residence,c.phone,c.email].filter(Boolean).join(" · "))
        add(profile,"small",[c.channel==="email"?t("इमेल चालु","Email on"):t("इमेल बन्द","Email off"),pending?t("सिंक हुन बाँकी","Pending sync"):""].filter(Boolean).join(" · "))
      }
      add(profile,"button",t("सम्पर्क सच्याउनुहोस्","Edit household contact")).onclick=()=>ui.contact(f)
    }
    if(f.verifier_order){
      add(profile,"h4",t("हस्तान्तरण प्राथमिकता","Handover priority"))
      const order=add(profile,"ol")
      for(const id of f.verifier_order) add(order,"li",person(id))
      if(!order.children.length) add(profile,"p",t("क्रम तोकिएको छैन।","No priority list set."))
      if(data.manage_handover) add(profile,"button",t("क्रम सच्याउनुहोस्","Edit priority")).onclick=()=>ui.plan(f)
    }
    for(const member of members){
      const hosts=data.families.filter(h=>h.verifier_order?.includes(member.id))
      if(hosts.length) add(profile,"p",member.name+" · "+t("हस्तान्तरण सूचीमा","Listed for handover")+" · "+hosts.map(title).join(", "))
    }
    for(const event of data.open_events??[]){
      const assigned=(event.verifiers??[]).filter(v=>event.host===f.id || v.code===f.code)
      if(!assigned.length) continue
      add(profile,"h4",[t("जारी समारोह","Open ceremony"),event.recipient,display(event.date)].join(" · "))
      for(const v of assigned) add(profile,"p",[v.priority+". "+v.name,v.code,v.grant&&t("प्रतिनिधि","Delegate"),v.principal].filter(Boolean).join(" · "))
    }
    if(data.contribution_events!=null) financialPanel(profile,data,f,ui)
    heading.focus()
    heading.scrollIntoView({block:"start"})
  }
  search.oninput=browse
  box.ontoggle=()=>{
    if(!box.open){profile.replaceChildren();list.replaceChildren();search.value=""}
    else if(!profile.childElementCount) browse()
  }
  return open
}
