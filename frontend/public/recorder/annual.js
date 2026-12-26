import { display, parts } from "./sagun.js"
import { itemText, itemTotals, paise, save } from "./exports.js"

// Months in the shared Bikram Sambat table are zero-based. Shrawan starts month 3.
export function reportYear(date,mode){
  if(mode==="ad") return Number(date.slice(0,4))
  const bs=parts(date)
  if(!bs) return null
  return Number(bs.year)-(mode==="fy" && bs.month<3 ? 1 : 0)
}

export function annualTotals(snapshot,mode,year){
  const include=date=>reportYear(date,mode)===year
  const homes=new Map(snapshot.families.map(f=>[f.id,{
    id:f.id,given:0n,received:0n,paid:0n,reversed:0n,gifts:[],hosted:[]
  }]))
  const events=new Map(snapshot.ceremonies.filter(c=>include(c.date)).map(c=>[c.id,{
    ceremony:c,cash:0n,cost:c.gift_cost==null?null:paise(c.gift_cost),rows:[],contributors:new Set()
  }]))
  const entries=[]
  let cash=0n,cost=0n,net=0n,paid=0n,reversed=0n,closed=0
  for(const row of snapshot.contributions){
    const event=events.get(row.ceremony),home=homes.get(row.family)
    if(!event||!home||event.contributors.has(row.family)) continue
    event.contributors.add(row.family)
    const amount=paise(row.amount)
    cash+=amount
    event.cash+=amount
    home.given+=amount
    home.gifts.push(row)
    event.rows.push(row)
    entries.push(row)
  }
  for(const event of events.values()){
    const host=homes.get(event.ceremony.host)
    host.received+=event.cash
    host.hosted.push(...event.rows)
    if(event.cost!==null){
      closed++
      cost+=event.cost
      net+=event.cash-event.cost
    }
  }
  const aid=snapshot.assistance.filter(a=>include(a.date))
  for(const row of aid){
    const amount=paise(row.amount)
    const home=homes.get(row.family)
    if(row.reversed){reversed+=amount;home.reversed+=amount}
    else {paid+=amount;home.paid+=amount}
  }
  const asOf=new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Kathmandu"}).format(new Date(snapshot.as_of))
  const followups=snapshot.invitations.filter(row=>{
    const event=events.get(row.ceremony)
    return event && event.cost===null && event.ceremony.date<=asOf &&
      event.ceremony.host!==row.family && !event.contributors.has(row.family)
  })
  return {homes,events,entries,cash,cost,net,closed,goods:itemTotals(entries),aid,paid,reversed,followups}
}

function period(year,mode,t){
  if(mode==="fy") return t("आ.व. ","FY ")+year+"/"+String(year+1).slice(-2)
  return year+(mode==="bs"?t(" वि.सं."," BS"):t(" ई.सं."," AD"))
}

export function annualSheets(snapshot,mode,year,t){
  const now=annualTotals(snapshot,mode,year),prior=annualTotals(snapshot,mode,year-1)
  const names=new Map(snapshot.families.map(f=>[f.id,f.code+" · "+f.representative]))
  const title=period(year,mode,t)
  const household=t("घरधुरी","Household"),goods=t("सामग्री","Goods"),ceremony=t("समारोह","Ceremony")
  const given=t("दिएको रकम","Cash given"),received=t("प्राप्त रकम (खर्चअघि)","Received before costs")
  const paid=t("वितरित सहायता","Assistance paid"),reversed=t("फिर्ता सहायता","Assistance reversed")
  const date=t("मिति","Date"),host=t("आयोजक","Host"),cost=t("उपहार खर्च","Gift cost"),net=t("खुद हस्तान्तरण","Net handover")
  const follow=t("सम्पर्क गर्नुपर्ने","Follow-ups")
  const summary=[[t("विवरण (रु.)","Measure (NPR)"),title,period(year-1,mode,t)]]
  for(const [label,get] of [
    [t("समारोह संख्या","Ceremonies"),v=>String(v.events.size)],
    [t("हस्तान्तरण सम्पन्न","Finalized ceremonies"),v=>String(v.closed)],
    [t("योगदान संख्या","Contributions"),v=>String(v.entries.length)],
    [t("सङ्कलित नगद","Cash collected"),v=>v.cash],
    [t("अन्तिम उपहार खर्च","Finalized gift costs"),v=>v.cost],
    [t("सम्पन्न हस्तान्तरणको खुद रकम","Finalized net handover"),v=>v.net],
    [goods,v=>itemText(v.goods)||"—"],
    [paid,v=>v.paid],[reversed,v=>v.reversed],
    [t("खुद सहायता","Net assistance"),v=>v.paid-v.reversed],
    [follow,v=>String(v.followups.length)]
  ]) summary.push([label,get(now),prior.events.size||prior.aid.length?get(prior):"—"])
  const eventRows=[[date,ceremony,host,t("योगदान संख्या","Entries"),t("नगद","Cash"),cost,net,goods]]
  const ledger=[[date,ceremony,host,household,given,goods]]
  const pending=[[date,ceremony,household,t("स्थिति","Status")]]
  const eventTitle=c=>"#"+c.id+" · "+c.recipient
  for(const {ceremony:c,rows,cash,cost} of now.events.values()){
    const prefix=[display(c.date),eventTitle(c),names.get(c.host)]
    eventRows.push([...prefix,String(rows.length),cash,cost,cost===null?null:cash-cost,itemText(itemTotals(rows))])
    for(const r of rows) ledger.push([...prefix,names.get(r.family),paise(r.amount),itemText(r.items)])
  }
  for(const row of now.followups){
    const c=now.events.get(row.ceremony).ceremony
    pending.push([display(c.date),eventTitle(c),names.get(row.family),
      row.followup==="later"?t("पछि सम्पर्क","Follow up later"):row.followup==="contacted"?t("सम्पर्क भयो","Contacted"):t("योगदान दर्ता छैन","No entry")])
  }
  const households=[[household,given,t("दिएको सामग्री","Goods given"),received,t("प्राप्त सामग्री","Goods received"),paid,reversed]]
  for(const home of now.homes.values()){
    households.push([names.get(home.id),home.given,itemText(itemTotals(home.gifts)),home.received,
      itemText(itemTotals(home.hosted)),home.paid,home.reversed])
  }
  const assistance=[[date,household,paid,reversed]]
  for(const a of now.aid) assistance.push([display(a.date),names.get(a.family),a.reversed?null:paise(a.amount),a.reversed?paise(a.amount):null])
  const note=t("सिङ्क भएका विवरण मात्र। खाली खर्चको हस्तान्तरण बाँकी छ। योगदान स्वैच्छिक हो।","Synced records only. Blank costs mean handover is open. Missing voluntary contributions are not debts.")
  summary.push([t("समुदाय","Community"),snapshot.community],[t("अद्यावधिक (UTC)","Snapshot (UTC)"),snapshot.as_of],[t("नोट","Note"),note])
  return [[t("तुलना","Comparison"),summary],[t("समारोह","Ceremonies"),eventRows],[t("घरधुरी","Households"),households],
    [t("योगदान","Contributions"),ledger],[t("सहायता","Assistance"),assistance],[follow,pending]]
}

function add(parent,tag,text=""){
  const node=document.createElement(tag)
  node.textContent=text
  parent.append(node)
  return node
}

function printAnnual(body){
  const sheet=body.cloneNode(true)
  sheet.id="ceremonyPrint"
  document.querySelector("#ceremonyPrint")?.remove()
  for(const section of sheet.querySelectorAll("details")) section.open=true
  document.body.append(sheet)
  document.body.classList.add("print-register")
  function clean(){
    sheet.remove()
    document.body.classList.remove("print-register")
  }
  window.addEventListener("afterprint",clean,{once:true})
  try {window.print()} catch(error){clean();throw error}
}

export function renderAnnual(box,snapshot,t,pending){
  const previousMode=box.querySelector("#annual-mode")?.value
  const previousYear=box.querySelector("#annual-year")?.value
  const expanded=box.open||location.hash==="#annual"
  box.replaceChildren()
  add(box,"summary",t("वार्षिक प्रतिवेदन","Annual reports"))
  box.open=expanded
  if(!Array.isArray(snapshot.assistance)||!Array.isArray(snapshot.invitations)){
    box.ontoggle=null
    add(box,"p",t("प्रतिवेदनको लागि अनलाइन सिङ्क गर्नुहोस्।","Sync history online once to enable annual reports."))
    return
  }
  const filters=add(box,"div")
  filters.className="filters"
  const mode=add(add(filters,"label",t("वर्षको प्रकार","Year type")),"select")
  mode.id="annual-mode"
  for(const [id,text] of [["fy",t("आर्थिक वर्ष · साउन","Fiscal year · Shrawan")],["bs",t("वि.सं. · वैशाख","BS calendar · Baisakh")],["ad",t("ई.सं. · जनवरी","AD calendar · January")]])
    mode.add(new Option(text,id))
  mode.value=previousMode||"fy"
  const year=add(add(filters,"label",t("प्रतिवेदन वर्ष","Report year")),"select")
  year.id="annual-year"
  add(box,"small",t("डाउनलोड गरिएको फाइल निजी राख्नुहोस्।","Exports contain household names. Keep downloaded copies private."))
  const tools=add(box,"div")
  const print=add(tools,"button",t("प्रतिवेदन प्रिन्ट वा PDF","Print annual report or save PDF"))
  const excel=add(tools,"button",t("वार्षिक Excel","Download annual Excel"))
  const body=add(box,"div")
  body.className="annual-body"
  const locale=t("ne-NP","en-IN")
  const formatter=new Intl.NumberFormat(locale)
  const cents=new Intl.NumberFormat(locale,{minimumIntegerDigits:2})
  function amount(n){
    const value=n<0n?-n:n
    return (n<0n?"−":"")+formatter.format(value/100n)+"."+cents.format(value%100n)
  }
  const dates=[...snapshot.ceremonies,...snapshot.assistance]
  const asOf=new Date(snapshot.as_of)
  const today=new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Kathmandu"}).format(asOf)
  function draw(){
    if(!box.open) return
    const sheets=annualSheets(snapshot,mode.value,Number(year.value),t)
    excel.onclick=()=>save(sheets,snapshot.community+"-"+mode.value+"-"+year.value)
    body.replaceChildren()
    add(body,"h3",snapshot.community+" · "+year.selectedOptions[0].text+" · "+t("गोप्य","Confidential"))
    add(body,"small",t("सबै रकम रु. मा","All amounts in NPR")+" · "+t("अद्यावधिक","Snapshot")+" · "+
      asOf.toLocaleString(locale,{timeZone:"Asia/Kathmandu"})+" NPT")
    if(pending) add(body,"p",t("सिङ्क हुन बाँकी योगदान छुटेका छन्।","Unsynced recorder entries are excluded.")).className="waiting"
    if(mode.value!=="ad" && dates.some(x=>reportYear(x.date,mode.value)===null))
      add(body,"p",t("केही मिति वि.सं. सीमा बाहिर छन्। ई.सं. प्रयोग गर्नुहोस्।","Some dates fall outside BS coverage. Use the AD calendar for those records."))
    for(const [index,[title,rows]] of sheets.entries()){
      const section=add(body,"details")
      section.open=index===0
      add(section,"summary",title+(index?" · "+(rows.length-1):""))
      if(rows.length===1){
        add(section,"p",t("विवरण छैन।","No records."))
        continue
      }
      const wrap=add(section,"div")
      wrap.className="annual-scroll"
      wrap.tabIndex=0
      const table=add(wrap,"table")
      const headers=add(add(table,"thead"),"tr")
      for(const text of rows[0]) add(headers,"th",text).scope="col"
      const list=add(table,"tbody")
      for(const row of rows.slice(1)){
        const tr=add(list,"tr")
        for(const value of row){
          const cell=add(tr,"td",typeof value==="bigint"?amount(value):value||"—")
          if(typeof value==="bigint") cell.className="annual-money"
        }
        if(row.length===2) tr.lastChild.colSpan=2
      }
    }
    print.onclick=()=>printAnnual(body)
  }
  function years(preferred){
    const choices=[...new Set([...dates,{date:today}].map(row=>reportYear(row.date,mode.value)).filter(Boolean))].sort((a,b)=>b-a)
    if(!choices.length){mode.value="ad";return years()}
    year.replaceChildren()
    for(const y of choices) year.add(new Option(period(y,mode.value,t),String(y)))
    const current=reportYear(today,mode.value)
    if(choices.includes(Number(preferred))) year.value=preferred
    else if(current) year.value=String(current)
    draw()
  }
  mode.onchange=()=>years()
  year.onchange=draw
  box.ontoggle=()=>{if(!body.childElementCount) draw()}
  years(previousYear)
}
