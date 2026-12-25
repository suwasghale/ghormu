import { display, months, parts, starts } from "./sagun.js"
import { lengths } from "./bs-months.js"

function add(parent, tag, text="", cls="") {
  const node=document.createElement(tag)
  node.textContent=text
  if(cls) node.className=cls
  parent.append(node)
  return node
}

function action(parent,text,task) {
  if(typeof task==="string"){
    add(parent,"a",text).href=task
    return
  }
  const node=add(parent,"button",text)
  node.type="button"
  node.onclick=task
  return node
}

function disclosure(parent,title,count) {
  const group=add(parent,"details")
  const heading=add(group,"summary",title)
  add(heading,"strong",String(count))
  return group
}

function calendar(parent,events,t,today,renderEvent) {
  const box=disclosure(parent,t("समारोह पात्रो","Ceremony calendar"),events.length)
  const grid=add(box,"div","","gd-calendar")
  const byDate=new Map()
  for(const event of events) {
    if(!byDate.has(event.date)) byDate.set(event.date,[])
    byDate.get(event.date).push(event)
  }
  const current=parts(today)
  const controls=add(grid,"div","","gd-controls")
  const choose=add(controls,"select")
  choose.setAttribute("aria-label",t("महिना छान्नुहोस्","Calendar month"))
  const digits=n=>String(n).replace(/\d/g,d=>"०१२३४५६७८९"[d])
  const allMonths=new Map()
  for(const date of [today,...byDate.keys()]){
    const bs=parts(date)
    if(bs) allMonths.set(starts[bs.year][bs.month],bs)
  }
  for(const [start,{month,year}] of [...allMonths].sort(([a],[b])=>a-b)){
    choose.add(new Option(months[month]+" "+digits(year),String(start)))
  }
  if(current) choose.value=String(starts[current.year][current.month])
  const days=add(grid,"div","","gd-days")
  const agenda=add(box,"div")
  function draw(){
    days.replaceChildren()
    agenda.replaceChildren()
    const bs=allMonths.get(Number(choose.value))
    if(!bs) return
    const offset=new Date(Number(choose.value)).getUTCDay()
    for(const day of t("आइ सोम मङ्गल बुध बिही शुक्र शनि","Sun Mon Tue Wed Thu Fri Sat").split(" ")) add(days,"small",day)
    for(let i=0;i<offset;i++) add(days,"span")
    let count=0
    for(let i=0;i<lengths[bs.year][bs.month];i++) {
      const date=new Date(Number(choose.value)+i*86400000).toISOString().slice(0,10)
      const rows=byDate.get(date)
      let cell
      if(rows){
        const list=add(agenda,"div")
        list.tabIndex=-1
        for(const row of rows) renderEvent(list,row)
        cell=action(days,digits(i+1),()=>list.focus())
        cell.setAttribute("aria-label",display(date)+" · "+rows.map(r=>r.recipient).join(", "))
        count+=rows.length
      } else cell=add(days,"span",digits(i+1))
      if(date===today) cell.setAttribute("aria-current","date")
    }
    if(!count) add(agenda,"p",t("यो महिनामा समारोह छैन।","No ceremonies this month."))
  }
  choose.onchange=draw
  draw()
  for(const row of events) if(!parts(row.date)) renderEvent(box,row)
}

// The portal and encrypted tree render the same server snapshot. No private data is cached here.
export function renderDashboard(root,data,t,actions) {
  root.replaceChildren()
  const today=new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Kathmandu"}).format(new Date())
  const now=new Intl.DateTimeFormat("en-GB",{hour:"2-digit",minute:"2-digit",hourCycle:"h23",timeZone:"Asia/Kathmandu"}).format(new Date())
  const upcoming=[],handover=[],receipts=[]
  const events=[...data.events].sort((a,b)=>a.date.localeCompare(b.date)||(a.starts_at||"").localeCompare(b.starts_at||""))
  for(const event of events) {
    if(event.closed) {
      if(!event.acknowledged) receipts.push(event)
    } else if(event.date>today || (event.date===today && (!event.starts_at || event.starts_at.slice(0,5)>now))) upcoming.push(event)
    else handover.push(event)
  }
  const heading=add(root,"div","","gd-heading")
  add(heading,"h2",t("समुदायको अवस्था","Community overview"))
  add(heading,"time",display(today))
  const stamp=new Date(data.as_of).toLocaleString(t("ne-NP","en-GB"),{timeZone:"Asia/Kathmandu",dateStyle:"medium",timeStyle:"short"})
  add(root,"small",t("पछिल्लो सिङ्क","Last synced")+" · "+stamp+" NPT")
  const stats=add(root,"div","","gd-metrics")
  for(const [label,n] of [[t("सक्रिय परिवार","Active households"),data.active],[t("आगामी समारोह","Upcoming"),upcoming.length],[t("सगुन बाँकी","Awaiting sagun"),data.drafts.length]]) {
    const metric=add(stats,"div")
    add(metric,"strong",String(n))
    add(metric,"span",label)
  }
  function renderEvent(parent,event){
    const card=add(parent,"article")
    add(card,"small",[display(event.date),event.starts_at?.slice(0,5),event.venue].filter(Boolean).join(" · "))
    add(card,"h3",event.recipient)
    add(card,"p",event.host)
    const counts=event.invitations
    const total=Object.values(counts).reduce((n,count)=>n+count,0)
    if(total) {
      const label=t("योगदान दर्ता भएका आमन्त्रित परिवार","Invited households contributing")
      add(card,"p",label+" · "+event.contributed+" / "+total)
      const bar=add(card,"progress")
      bar.max=total
      bar.value=event.contributed
      bar.setAttribute("aria-label",label)
      const follow=(counts.manual||0)+(counts.failed||0)+(counts.unknown||0)
      const sent=counts.sent||0
      const lines=[
        [t("इमेल स्वीकृत","Email accepted"),sent],
        [t("सम्पर्क भयो","Contacted manually"),counts.done||0],
        [t("पठाउन बाँकी","Queued or sending"),(counts.queued||0)+(counts.sending||0)],
        [t("सम्पर्क गर्नुपर्ने","Follow up"),follow],
        [t("बन्द","Closed"),counts.closed||0],
      ]
      add(card,"p",lines.filter(([,value])=>value).map(([label,value])=>label+" "+value).join(" · "))
      add(card,"p",t("आउने","Expected")+" "+event.expected+" · "+t("उपस्थित","Present")+" "+event.present+" · "+t("अनुपस्थित","Absent")+" "+event.absent)
      if(event.outside) add(card,"p",t("सूची बाहिरको योगदान","Contributions outside roster")+" · "+event.outside)
    } else add(card,"p",t("योगदान दर्ता","Contributions recorded")+" · "+event.outside)
    if(event.corrections) add(card,"p",t("सच्याउन बाँकी","Pending corrections")+" · "+event.corrections)
    if(event.closed) add(card,"p",event.acknowledged?t("प्राप्ति पुष्टि भयो","Host confirmed receipt"):t("आयोजकको पुष्टि बाँकी","Awaiting host acknowledgement"))
    const controls=add(card,"div","","gd-controls")
    if(actions.ledger) action(controls,t("खाता खोल्नुहोस्","Open ledger"),()=>actions.ledger(event.id))
    if(event.has_notice && total) action(controls,t("उपस्थिति हेर्नुहोस्","View attendance"),actions.attendanceUrl?.(event.id) ?? (()=>actions.attendance(event.id)))
  }
  if(upcoming.length) {
    const next=add(root,"div","","gd-next")
    add(next,"strong",t("अब हुने समारोह","Next ceremony"))
    renderEvent(next,upcoming[0])
    if(upcoming.length>1) {
      const more=disclosure(root,t("अन्य आगामी समारोह","More upcoming ceremonies"),upcoming.length-1)
      upcoming.slice(1).forEach(event=>renderEvent(more,event))
    }
  }
  const corrections=events.reduce((n,e)=>n+e.corrections,0)
  if(corrections){
    const title=t("सच्याउने अनुरोध","Correction requests")+" · "+corrections
    if(actions.corrections) action(root,title,actions.corrections)
    else add(root,"p",title+" · "+t("पोर्टलमा जाँच्नुहोस्","Review in portal"))
  }
  if(data.drafts.length) {
    const drafts=disclosure(root,t("सगुन पुष्टि गर्न बाँकी","Pending sagun confirmations"),data.drafts.length)
    for(const draft of data.drafts) add(drafts,"p",[draft.recipient,draft.host,display(draft.date)||t("मिति तय हुन बाँकी","Date undecided")].join(" · "))
    action(drafts,t("सगुन दर्ता","Review notices"),actions.notices)
  }
  for(const [label,rows] of [[t("हस्तान्तरण बाँकी","Open handovers"),handover],[t("प्राप्ति पुष्टि बाँकी","Awaiting host acknowledgement"),receipts]]){
    if(!rows.length) continue
    const section=disclosure(root,label,rows.length)
    for(const event of rows) renderEvent(section,event)
  }
  const homes=disclosure(root,t("परिवार र बसोबास","Households by role and area"),data.registered)
  add(homes,"p",t("दर्ता भएका परिवार","Registered households")+" "+data.registered+" · "+t("स्वतन्त्र सहभागी परिवार","Independent participants")+" "+data.active)
  const columns=add(homes,"div","","gd-columns")
  const roles={main:t("मूल परिवार","Main"),cheli:t("चेली","Cheli"),bhanja:t("भान्जा","Bhanja"),bhanji:t("भान्जी","Bhanji"),son:t("अर्को पुस्ताका छोरा","Next-generation sons")}
  const areas={ghormu:t("घोर्मु","Ghormu"),bramrang:t("ब्रमराङ","Bramrang"),arukharka:t("आरुखर्क","Arukharka"),other:t("अन्य","Others"),unknown:t("खुल्न बाँकी","Unknown")}
  for(const [titles,counts] of [[roles,data.roles],[areas,data.areas]]){
    const column=add(columns,"div")
    for(const [key,title] of Object.entries(titles)) {
      const line=add(column,"div",title)
      add(line,"strong",String(counts[key]??0))
    }
  }
  calendar(root,events,t,today,renderEvent)
}
