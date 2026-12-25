import { display } from "./sagun.js"

export const recordKey = row => [row.notice,row.invitation,row.section].join("/")
export function currentRecord(data, edit) {
  return data.sagun?.find(n=>n.id===edit.notice)?.records?.find(r=>recordKey(r)===recordKey(edit))
}

let selected = new URLSearchParams(location.search).get("event")
let opened = location.hash==="#attendance", search="", filter="all", area="all"
const normalize = text=>text.toLowerCase().replace(/[०-९]/g,n=>String(n.charCodeAt(0)-2406))

export function attendance(parent,data,{t,add,button,field,choice,submit,dirty,change}) {
  const notices=data.sagun.filter(n=>n.ceremony && n.records)
  const queued=data.attendanceQueue??[]
  if(!notices.length && !opened && !queued.length) return
  const box=add(parent,"details")
  box.id="attendance"
  box.open=opened || !!queued.length
  box.ontoggle=()=>{if(box.isConnected) opened=box.open}
  add(box,"summary",t("समारोहको तयारी र उपस्थिति","Preparation and attendance")+(queued.length?" · "+queued.length:""))
  const families=new Map(data.families.map(f=>[f.id,f.code+" · "+f.representative]))
  const contacts=new Map(data.contacts?.map(c=>[c.family,c]))
  const labels={
    contacted:t("सम्पर्क भयो","Contacted"),later:t("पछि सम्पर्क","Follow up later"),clear:t("बाँकी","Pending"),
    acknowledged:t("निमन्त्रणा पाएको","Acknowledged"),attending:t("आउने","Attending"),absent:t("अनुपस्थित","Absent"),
    undecided:t("अनिश्चित","Undecided"),present:t("उपस्थित","Present"),unchecked:t("जाँच बाँकी","Unchecked")
  }
  const checklist={venue:t("स्थान तयार","Venue ready"),supplies:t("सामग्री तयार","Supplies ready"),travel:t("यातायात मिलाइएको","Travel arranged"),
    recorder:t("अफलाइन रेकर्डर जाँचिएको","Offline recorder tested"),handover:t("हस्तान्तरण प्रतिनिधि तय","Handover representative confirmed")}
  const describe=r=>r?.section==="checklist"?r.checks.map(k=>checklist[k]).join(", "):[labels[r?.answer],r?.representative].filter(Boolean).join(" · ")
  const pending=add(box,"details")
  pending.hidden=!queued.length
  add(pending,"summary",t("सिङ्क बाँकी","Pending sync")+" · "+queued.length)
  const conflicts=new Set()
  for(const edit of queued) {
    const notice=notices.find(n=>n.id===edit.notice)
    const server=currentRecord(data,edit)
    const conflict=!notice || notice.closed || (server?.revision??0)!==edit.revision
    if(conflict) {
      pending.open=true
      conflicts.add(recordKey(edit))
    }
    const card=add(pending,"article")
    const family=notice?.invitations.find(i=>i.id===edit.invitation)?.family
    add(card,"strong",[notice?.recipient,families.get(family),conflict?t("परिवर्तन जाँच्नुहोस्","Review conflict"):t("सिङ्क बाँकी","Pending sync")].filter(Boolean).join(" · "))
    add(card,"p",t("यो फोन","This phone")+" · "+(describe(edit)||"—"))
    if(conflict) add(card,"p",t("सर्भर","Server")+" · "+(describe(server)||"—"))
    button(card,t("स्थानीय परिवर्तन हटाउनुहोस्","Discard local attendance edit"),async()=>{
      if(confirm(t("फोनको यो परिवर्तन हटाउने?","Discard only this device edit?"))) await change(edit,true)
    })
  }
  if(!notices.length) return add(box,"p",t("पहिले सगुन पुष्टि गरेर सिङ्क गर्नुहोस्।","Confirm sagun and sync first."))
  const picker=field(box,t("समारोह छान्नुहोस्","Choose ceremony"),"select")
  picker.add(new Option(t("समारोह छान्नुहोस्","Select ceremony"),""))
  for(const n of notices) picker.add(new Option(n.recipient+" · "+display(n.date)+" · "+families.get(n.host),n.ceremony))
  picker.value=selected??notices[0].ceremony
  const body=add(box,"div")
  function draw() {
    body.replaceChildren()
    const n=notices.find(item=>String(item.ceremony)===picker.value)
    if(!n) return add(body,"p",t("यो समारोहको सगुन विवरण छैन।","No sagun record for this ceremony."))
    selected=picker.value
    const records=new Map([...n.records,...queued.filter(q=>q.notice===n.id && !conflicts.has(recordKey(q)))].map(r=>[recordKey(r),r]))
    const get=(invitation,section)=>records.get(recordKey({notice:n.id,invitation,section}))
    const paid=new Set(n.contributed)
    const aliases=new Map()
    for(const person of data.people) aliases.set(person.family,(aliases.get(person.family)??"")+" "+person.name)
    const rows=n.invitations.map(i=>({
      ...i,followup:get(i.id,"followup"),reply:get(i.id,"reply"),visit:get(i.id,"visit"),home:families.get(i.family),
      area:contacts.get(i.family)?.residence??"unknown",paid:paid.has(i.family)
    }))
    const expected=r=>r.reply?.answer==="attending"
    const present=r=>r.visit?.answer==="present"
    const unchecked=r=>!r.visit || r.visit.answer==="unchecked"
    const unpaid=r=>present(r)&&!r.paid
    const remote=r=>!present(r)&&r.paid
    add(body,"p",[n.venue,n.starts_at?.slice(0,5)+" NPT",n.closed?t("बन्द","Closed"):""].filter(Boolean).join(" · "))
    const totals=add(body,"dl")
    for(const [title,count] of [
      [t("निमन्त्रित परिवार","Invited households"),rows.length],
      [t("आउने","Expected"),rows.filter(expected).length],
      [t("उपस्थित","Present"),rows.filter(present).length],
      [labels.absent,rows.filter(r=>r.visit?.answer==="absent").length],
      [labels.unchecked,rows.filter(unchecked).length],
      [t("योगदान दर्ता","Contributions recorded"),rows.filter(r=>r.paid).length]
    ]) {
      const group=add(totals,"div")
      add(group,"dt",title)
      add(group,"dd",count)
    }
    const areas={ghormu:t("घोर्मु","Ghormu"),bramrang:t("ब्रमराङ","Bramrang"),arukharka:t("आरुखर्क","Arukharka"),other:t("अन्य","Others"),unknown:t("ठेगाना खुल्न बाँकी","Unknown")}
    const stats=add(body,"details")
    add(stats,"summary",t("क्षेत्रअनुसार उपस्थिति","Attendance by area"))
    add(stats,"small",t("निमन्त्रित · आउने · उपस्थित","Invited · Expected · Present"))
    for(const [id,title] of Object.entries(areas)){
      const group=rows.filter(r=>r.area===id)
      add(stats,"p",title+" — "+[group.length,group.filter(expected).length,group.filter(present).length].join(" · "))
    }
    const outside=[...paid].filter(id=>!rows.some(r=>r.family===id))
    if(outside.length) add(body,"p",t("सूची बाहिरको योगदान","Contributions outside roster")+" · "+outside.map(id=>families.get(id)).join(", "))
    const save=(invitation,section,values)=>change({
      notice:n.id,invitation,section,owner:data.owner,revision:get(invitation,section)?.revision??0,
      submission_id:crypto.randomUUID(),...values
    })
    const plan=add(body,"details")
    const checks=get(null,"checklist")?.checks??[]
    add(plan,"summary",t("तयारी सूची","Preparation checklist")+" · "+checks.length+"/5")
    const form=add(plan,"form")
    form.oninput=dirty
    const inputs=Object.entries(checklist).map(([key,title])=>{
      const input=field(form,title,"checkbox",1,false)
      input.checked=checks.includes(key)
      input.disabled=n.closed
      return [key,input]
    })
    if(!n.closed && !conflicts.has(recordKey({notice:n.id,invitation:null,section:"checklist"}))) submit(form,t("तयारी सेभ गर्नुहोस्","Save checklist"),()=>save(null,"checklist",{checks:inputs.filter(([,input])=>input.checked).map(([k])=>k)}))
    if(!rows.length) return add(body,"p",t("निमन्त्रित परिवार छैनन्।","No invited households on this notice."))
    add(body,"small",t("योगदान पछिल्लो सिङ्कअनुसार देखिन्छ।","Contributions reflect the last server sync."))
    const find=field(body,t("नाम वा परिवार कोड","Search attendance by name or code"),"search",120,false)
    find.value=search
    const tools=add(body,"div","","filters")
    const region=choice(tools,t("क्षेत्र","Area"),{all:t("सबै","All"),...areas},area)
    const filters={all:()=>true,outstanding:r=>!r.paid,later:r=>!r.paid&&r.followup?.answer==="later",unchecked,present,expected,unpaid,remote,waiting:r=>!r.reply,absent:r=>r.visit?.answer==="absent"}
    const show=choice(tools,t("देखाउनुहोस्","Show households"),{
      all:t("सबै","All"),unchecked:labels.unchecked,present:labels.present,absent:labels.absent,expected:labels.attending,
      outstanding:t("योगदान दर्ता बाँकी","No contribution recorded")+" ("+rows.filter(r=>!r.paid).length+")",later:labels.later,
      waiting:t("जवाफ बाँकी","No reply"),unpaid:t("उपस्थित, योगदान दर्ता छैन","Present without contribution")+" ("+rows.filter(unpaid).length+")",
      remote:t("योगदान छ, उपस्थिति छैन","Contribution without check-in")+" ("+rows.filter(remote).length+")"
    },filter)
    const list=add(body,"div")
    function results(){
      list.replaceChildren()
      search=find.value
      area=region.value
      filter=show.value
      const matches=rows.filter(r=>(area==="all"||area===r.area)&&filters[filter](r)&&
        normalize([r.home,r.reply?.representative,r.visit?.representative,contacts.get(r.family)?.recipient,
          aliases.get(r.family)].join(" ")).includes(normalize(search.trim())))
      add(list,"p",matches.length+" / "+rows.length)
      for(const r of matches) {
        const card=add(list,"article")
        add(card,"strong",r.home)
        add(card,"p",[areas[r.area],describe(r.reply)||t("जवाफ बाँकी","No reply"),describe(r.visit)||labels.unchecked,
          r.paid?t("योगदान दर्ता भयो","Contribution recorded"):t("योगदान दर्ता छैन","No contribution recorded")].join(" · "))
        if(n.closed || ["visit","reply","followup"].some(section=>conflicts.has(recordKey({notice:n.id,invitation:r.id,section})))) continue
        if(!r.paid && !conflicts.has(recordKey({notice:n.id,invitation:r.id,section:"followup"}))) {
          const follow=add(card,"details")
          add(follow,"summary",t("योगदानबारे सम्पर्क","Contribution follow-up")+" · "+(describe(r.followup)||labels.clear))
          const c=contacts.get(r.family)
          if(c?.phone) add(follow,"p",[c.recipient,c.phone].join(" · "))
          for(const answer of ["contacted","later","clear"]) button(follow,labels[answer],()=>save(r.id,"followup",{answer}))
        }
        if(!present(r)) button(card,t("उपस्थित जनाउनुहोस्","Mark present")+(r.reply?.representative?" · "+r.reply.representative:""),()=>save(r.id,"visit",{answer:"present",representative:r.reply?.representative||""}))
        const details=add(card,"details")
        add(details,"summary",t("जवाफ वा प्रतिनिधि दर्ता","Reply or representative"))
        details.ontoggle=()=>{
          if(!details.open||details.querySelector("form")) return
          for(const section of ["reply","visit"]){
            const reply=section==="reply"
            const f=add(details,"form")
            f.oninput=dirty
            const keys=reply?["acknowledged","attending","absent","undecided"]:["unchecked","present","absent"]
            const answer=choice(f,reply?t("निमन्त्रणाको जवाफ","Invitation reply"):t("वास्तविक उपस्थिति","Actual attendance"),
              Object.fromEntries(keys.map(k=>[k,labels[k]])),r[section]?.answer??keys[0])
            const person=field(f,reply?t("आउने प्रतिनिधि","Expected representative"):t("आएका प्रतिनिधि","Attending representative"),"text",120,false)
            person.value=r[section]?.representative??""
            answer.onchange=()=>{person.parentElement.hidden=answer.value!==(reply?"attending":"present")}
            answer.onchange()
            submit(f,reply?t("जवाफ सेभ गर्नुहोस्","Save reply"):t("उपस्थिति सेभ गर्नुहोस्","Save attendance"),
              ()=>save(r.id,section,{answer:answer.value,representative:person.parentElement.hidden?"":person.value.trim()}))
          }
        }
      }
    }
    find.oninput=region.onchange=show.onchange=results
    results()
  }
  picker.onchange=()=>{area=filter="all";search="";draw()}
  draw()
}
