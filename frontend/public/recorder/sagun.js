import { lengths } from "./bs-months.js"
import { invitationPlan } from "./launch.js"

export const months = "वैशाख जेठ असार साउन भदौ असोज कात्तिक मंसिर पुस माघ फागुन चैत".split(" ")
const digits = n => String(n).replace(/\d/g, d => "०१२३४५६७८९"[d])
const dayMs = 86400000
export const starts = {}
// BS 2000-01-01. Work in UTC whole days to avoid browser timezone offsets.
let next = Date.UTC(1943, 3, 14)
for (const [year, sizes] of Object.entries(lengths)) {
  starts[year] = sizes.map(size => {
    const start = next
    next += size * dayMs
    return start
  })
}
export function parts(iso) {
  const stamp = Date.parse(iso)
  const year = Object.keys(starts).findLast(y => starts[y][0] <= stamp)
  if (!year || stamp >= next) return null
  const month = starts[year].findLastIndex(start => start <= stamp)
  return {year, month, day: (stamp - starts[year][month]) / dayMs + 1}
}
export function display(iso) {
  const bs = parts(iso)
  return bs ? digits(bs.day)+" "+months[bs.month]+" "+digits(bs.year)+" ("+iso+")" : iso
}

export function bsCalendar(parent,title,initial,{add,choice,t,field}) {
    const bs = parts(initial)
    const group = add(parent,"fieldset")
    add(group,"legend",title+" · वि.सं.")
    const row = add(group,"div")
    row.style.cssText = "display:grid;grid-template-columns:1fr 1.2fr 1fr;gap:.25rem"
    const year = choice(row,t("वर्ष","Year"),Object.fromEntries(Object.keys(lengths).map(y=>[y,digits(y)])),bs?.year)
    const month = choice(row,t("महिना","Month"),{...months},bs?.month)
    const day = field(row,t("गते","Day"),"select")
    const preview = add(group,"small")
    function value() {
      return new Date(starts[year.value][month.value]+(day.value-1)*dayMs).toISOString().slice(0,10)
    }
    function redraw() {
      const count = lengths[year.value]?.[month.value] || 0
      const chosen = Math.min(count,Number(day.value)||bs?.day||1)
      day.replaceChildren()
      for(let d=1;d<=count;d++) day.add(new Option(digits(d),String(d)))
      day.value = String(chosen)
      preview.textContent = count ? "AD · "+value() : t("मिति छान्नुहोस्","Select date")
    }
    year.onchange = month.onchange = redraw
    day.onchange = ()=>{preview.textContent="AD · "+value()}
    redraw()
    return {group,value}
  }

export function sagunRegister(parent, data, {t,add,field,choice,submit,status,dirty,editable,localDraft,update,button,when,contacted}) {
  const box = add(parent,"details")
  box.id = "sagun"
  box.open = location.hash === "#sagun"
  add(box,"summary",t("समारोहको सूचना र सगुन","Ceremony notices and sagun"))
  const families = new Map(data.families.map(f=>[f.id,f.code+" · "+f.representative]))
  const groups=[t("भान्जाभान्जी र छोराहरू","Bhanja, Bhanji and sons"),t("चेली","Cheli"),t("मूल परिवार","Main households")]
  const kinds = {marriage:t("विवाह","Marriage"), chhewar:t("छेवर","Chhewar"), gufa_basne:t("गुफा बस्ने","Gufa Basne"), other:t("अन्य","Other")}
  const today = new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Kathmandu"}).format(new Date())

  const calendar = (parent,title,initial) => bsCalendar(parent,title,initial || today,{add,choice,t,field})
  add(box,"p",t("मौखिक सूचना मस्यौदामा रहन्छ। सगुन प्राप्ति पुष्टि र सिङ्क भएपछि मात्र योगदान दर्ता खुल्छ।",
    "Save verbal news as a draft. Contributions open when the sagun receipt syncs."))
  const drafts = localDraft ? [localDraft] : data.sagun.filter(n=>!n.ceremony)
  if(editable && families.size) {
    const picker = choice(box,t("सूचना","Notice"),{"":t("नयाँ सूचना","New notice"),...Object.fromEntries(drafts.map(n=>[n.id,families.get(n.host)+" · "+n.recipient+" · "+(display(n.date)||"—")]))},"")
    picker.required = false
    if(localDraft) { picker.value=localDraft.id; picker.disabled=true }
    const form = add(box,"form")
    let current = ""
    function edit() {
      if(current!==picker.value && form.dataset.changed && !confirm(t("नसेभ गरेका परिवर्तन हटाउने?","Discard unsaved changes?"))) {
        picker.value=current
        return
      }
      current=picker.value
      delete form.dataset.changed
      form.replaceChildren()
      form.oninput=()=>{dirty();form.dataset.changed="1";previewEmail()}
      const draft=drafts.find(n=>n.id===current)
      const host=field(form,t("आयोजक परिवार","Host household"),"select")
      host.add(new Option(t("परिवार छान्नुहोस्","Select household"),""))
      for(const [id,name] of families) host.add(new Option(name,id))
      host.value=draft?.host??""
      host.disabled=!!draft
      const recipient=field(form,t("समारोह हुने व्यक्तिको नाम","Recipient name"),"text",120)
      recipient.value=draft?.recipient??""
      const kind=choice(form,t("समारोहको प्रकार","Ceremony type"),kinds,draft?.kind??"other")
      const dated=field(form,t("समारोहको मिति थाहा छ","Ceremony date known"),"checkbox",1,false)
      dated.checked=!!draft?.date
      const date=calendar(form,t("समारोहको मिति","Ceremony date"),draft?.date)
      const time=field(form,t("समय (नेपाल)","Time in Nepal"),"time",8,false)
      time.value=draft?.starts_at?.slice(0,5)??""
      const venue=field(form,t("स्थान","Venue"),"text",160,false)
      venue.value=draft?.venue??""
      const official=field(form,t("सगुन प्राप्त भएको पुष्टि गर्छु","I confirm sagun was received"),"checkbox",1,false)
      const receipt=add(form,"fieldset")
      add(receipt,"p",t("सिङ्क भएपछि इमेल रोजेका सहभागी परिवारलाई पालैपालो निमन्त्रणा पठाइन्छ।","After sync, participating households that chose email will receive invitations in priority order."))
      add(receipt,"legend",t("सगुन","Sagun"))
      const receiver=field(receipt,t("सगुन बुझ्ने व्यक्ति","Received by"),"select")
      const hint=add(receipt,"small")
      const received=calendar(receipt,t("सगुन पाएको मिति","Date received"),today)
      const item=field(receipt,t("सगुनको विवरण","Sagun item"),"text",80)
      item.value=t("रक्सी","Raksi")
      const preview=add(receipt,"article")
      const audience=add(receipt,"div")
      let plannedHost, estimate=""
      function recipients(){
        const id=Number(host.value)
        audience.hidden=!id || started() || !data.contacts
        if(audience.hidden || plannedHost===id) return
        plannedHost=id
        audience.replaceChildren()
        const {batches,skipped,total}=invitationPlan(data.people,data.contacts,id)
        estimate=t("इमेल पाउने अनुमानित परिवार","Estimated email recipients")+" · "+(total-skipped.length)+" / "+total
        add(audience,"strong",estimate)
        add(audience,"small",t("पछिल्लो सिंक अनुसार। अन्तिम सूची सिंक हुँदा तय हुन्छ।","Based on synced contacts. The server checks eligibility again at confirmation."))
        if(data.contactQueue?.length) add(audience,"p",t("सम्पर्कमा भएका परिवर्तन पहिले सिंक गर्नुहोस्।","Sync pending contact changes first. They are excluded here."))
        if(skipped.length){
          const review=add(audience,"details")
          add(review,"summary",t("इमेल नजाने परिवार","Without email")+" · "+skipped.length)
          const reasons={
            missing:t("सम्पर्क विवरण छैन","No contact saved"),
            address:t("इमेल ठेगाना छैन","Missing email address"),
            preference:t("इमेल रोजिएको छैन","Email not selected")
          }
          for(const {family,reason} of skipped) add(review,"p",families.get(family)+" · "+reasons[reason])
        }
        batches.forEach((ids,index)=>{
          if(!ids.length) return
          const batch=add(audience,"details")
          add(batch,"summary",(index+1)+". "+groups[index]+" · "+ids.length)
          for(const family of ids) add(batch,"p",families.get(family))
        })
      }
      const started=()=>time.value && Date.parse(date.value()+"T"+time.value+"+05:45")<=Date.now()
      function previewEmail(){
        if(!official.checked) return
        recipients()
        preview.replaceChildren()
        add(preview,"strong",t("इमेल निमन्त्रणाको विवरण","Email invitation preview"))
        add(preview,"p",[families.get(Number(host.value)),recipient.value.trim(),kinds[kind.value]].filter(Boolean).join(" · "))
        add(preview,"p",[display(date.value()),time.value && time.value+" NPT",venue.value.trim()].filter(Boolean).join(" · "))
        add(preview,"small",started()
          ? t("कार्यक्रम सुरु भइसकेकाले इमेल जाँदैन।","The ceremony has already started. No emails will be scheduled.")
          : t("आयोजक बाहेक पहिले भान्जाभान्जी र छोराहरू, त्यसपछि चेली र अन्त्यमा मूल परिवार। कार्यक्रम सुरु हुनुअघि सिंक गर्नुहोस्।","Host excluded. Bhanja, Bhanji and sons first, then Cheli, then main households. Sync before the ceremony starts."))
      }
      form.onchange=previewEmail
      function receivers() {
        const home=data.families.find(f=>f.id===Number(host.value))
        const people=home?.handover_plan ? home.verifier_order.map(id=>data.people.find(p=>p.id===id)) : data.people.filter(p=>!p.deceased_on && p.role==="main")
        receiver.replaceChildren(new Option(t("व्यक्ति छान्नुहोस्","Select person"),""))
        for(const p of people) if(p && p.family!==home?.id) receiver.add(new Option(p.name+" · "+families.get(p.family),p.id))
        hint.textContent=receiver.length===1 ? t("पहिले मुख्य परिवार वा हस्तान्तरण सूची जाँच्नुहोस्।","Check main family profiles or handover priorities first.") : ""
      }
      host.onchange=receivers
      receivers()
      submit(form,"",async()=>{
        const person=data.people.find(p=>p.id===receiver.value)
        const request={
          id:draft?.id??crypto.randomUUID(), owner:data.owner, revision:draft?.revision??0,submission_id:crypto.randomUUID(),
          host:Number(host.value),recipient:recipient.value.trim(),kind:kind.value,date:dated.checked?date.value():null,
          starts_at:time.value||null,venue:venue.value.trim(),confirm:official.checked
        }
        if(!request.recipient) return status(t("नाम लेख्नुहोस्","Enter a name."))
        let summary=[families.get(request.host),request.recipient,kinds[request.kind],display(request.date),time.value,request.venue].filter(Boolean).join(" · ")
        if(official.checked) {
          if(received.value()>today || received.value()>request.date || !request.venue || !item.value.trim())
            return status(t("सगुनको मिति, विवरण र स्थान जाँच्नुहोस्।","Check receipt date, sagun item and venue."))
          Object.assign(request,{received_by:person.id,receiving_family:person.family,received_on:received.value(),item:item.value.trim()})
          summary+="\n"+request.item+" · "+receiver.selectedOptions[0].text+" · "+display(request.received_on)
          if(!confirm(summary+"\n"+(!started() && estimate ? estimate+"\n" : "")+(started()
            ? t("कार्यक्रम सुरु भइसक्यो। इमेल नपठाई अभिलेख पक्का गर्ने?","The ceremony has started. Lock this record without sending invitations?")
            : t("सिङ्क भएपछि आधिकारिक बनाएर इमेल निमन्त्रणा पठाउने? यो विवरण फेरि सम्पादन गर्न मिल्दैन।","Make official and schedule invitation emails on sync? This record will be locked.")))) return status("")
        } else summary=t("मस्यौदा","Draft")+" · "+summary
        await update(request,summary)
      })
      function mode() {
        if(official.checked) dated.checked=true
        dated.disabled=official.checked
        receipt.hidden=receipt.disabled=!official.checked
        previewEmail()
        date.group.hidden=date.group.disabled=!dated.checked
        venue.required=time.required=official.checked
        form.querySelector("button").textContent=official.checked?t("सगुन पुष्टि गर्नुहोस्","Confirm receipt"):t("मस्यौदा राख्नुहोस्","Save draft")
      }
      dated.onchange=official.onchange=mode
      mode()
    }
    picker.onchange=edit
    edit()
  } else add(box,"p",t("पहिले परिवार दर्ता वा सिङ्क गर्नुहोस्।","Register a household and sync pending changes first."))

  const requested=location.hash==="#sagun" && new URLSearchParams(location.search).get("event")
  if(requested && !data.sagun.some(n=>n.ceremony && String(n.ceremony)===requested)){
    const missing=add(box,"p",t("यो समारोहको सूचना भेटिएन। अनलाइन सिंक गरी जाँच्नुहोस्।","This ceremony’s notice is unavailable. Sync online to check again."))
    box.querySelector("summary").after(missing)
  }
  for(const n of data.sagun) {
    if(n.id===localDraft?.id) continue
    const row=add(box,"details")
    add(row,"summary",[n.ceremony?t("आधिकारिक","Official"):t("मस्यौदा","Draft"),families.get(n.host),n.recipient,display(n.date)].filter(Boolean).join(" · "))
    add(row,"p",[kinds[n.kind],n.starts_at?.slice(0,5),n.venue].filter(Boolean).join(" · "))
    if(!n.ceremony) continue
    const url="/portal?"+new URLSearchParams({lang:t("ne","en"),community:data.community,event:n.ceremony})
    if(String(n.ceremony)===requested){
      box.querySelector("summary").after(row)
      row.open=true
    }
    const link=add(row,"a",t("पोर्टलमा समारोह खोल्नुहोस्","Open ceremony in portal"))
    link.href=url
    add(row,"p",[n.item,n.receiver_label,display(n.received_on)].join(" · "))
    if (!n.invitations?.length) {
      add(row,"small",t("निमन्त्रणा तालिका छैन।","No invitation schedule."))
      continue
    }
    const entries=n.invitations
    const states={
      queued:t("पठाउन बाँकी","Scheduled"),sending:t("पठाउँदै","Sending"),sent:t("मेल सर्भरले स्वीकारेको","Email accepted"),
      failed:t("इमेल असफल","Email failed"),unknown:t("पठाएको जाँच्नुहोस्","Check delivery"),manual:t("सम्पर्क गर्न बाँकी","Manual follow-up"),
      done:t("सम्पर्क भयो","Contacted"),closed:t("बन्द","Closed")
    }
    const manual=i=>["manual","failed","unknown"].includes(i.state)
    const emailed=entries.filter(i=>i.state==="sent").length
    const pending=entries.filter(i=>["queued","sending"].includes(i.state)).length
    const attention=entries.filter(manual).length
    add(row,"h3",t("इमेल निमन्त्रणा","Email invitations"))
    add(row,"strong",[
      t("इमेल स्वीकृत","Accepted")+" "+emailed,
      t("बाँकी","Pending")+" "+pending,
      t("जाँच्नुपर्ने","Needs review")+" "+attention
    ].join(" · "))
    add(row,"p",t("इमेल सेवाले स्वीकार गरेको हो। प्राप्तकर्ताले पढेको पुष्टि भएको छैन।","Accepted means the mail service took the message. It does not confirm delivery or reading."))
    if(data.as_of) add(row,"small",t("पछिल्लो विवरण","Last update")+" · "+when(data.as_of))
    const search=field(row,t("निमन्त्रणामा परिवार खोज्नुहोस्","Search invited households"),"search",120,false)
    const filter=choice(row,t("इमेल स्थिति","Email status"),{
      all:t("सबै परिवार","All households")+" ("+entries.length+")",
      review:t("जाँच्नुपर्ने","Needs review")+" ("+attention+")",
      ...Object.fromEntries(Object.entries(states).flatMap(([state,label])=>{
        const count=entries.filter(i=>i.state===state).length
        return count?[[state,label+" ("+count+")"]]:[]
      }))
    },"all")
    const total=add(row,"small")
    total.setAttribute("aria-live","polite")
    const results=add(row,"div")
    const contacts=new Map(data.contacts?.map(c=>[c.family,c]))
    const normalize=value=>value.toLowerCase().replace(/[०-९]/g,d=>String(d.charCodeAt(0)-0x966)).replace(/[\s-]/g,"")
    function renderInvitations(){
      const query=normalize(search.value)
      const matches=entries.filter(i=>{
        const statusMatches=filter.value==="all" || (filter.value==="review"?manual(i):i.state===filter.value)
        return statusMatches && normalize([families.get(i.family),contacts.get(i.family)?.recipient].join(" ")).includes(query)
      })
      total.textContent=matches.length
        ? t("परिवार","Households")+" "+matches.length+" / "+entries.length
        : t("कुनै परिवार भेटिएन।","No matching households.")
      results.replaceChildren()
      groups.forEach((title,index)=>{
        const wave=matches.filter(i=>i.wave===index+1).sort((a,b)=>a.due_at.localeCompare(b.due_at))
        if(!wave.length) return
        const group=add(results,"details")
        group.open=!!query || filter.value!=="all"
        add(group,"summary",(index+1)+". "+title+" · "+wave.length+" · "+t("सम्पर्क बाँकी","Follow up")+" "+wave.filter(manual).length)
        for(const i of wave){
          const card=add(group,"article")
          add(card,"strong",families.get(i.family))
          add(card,"p",states[i.state]+" · "+when(i.completed_at||i.due_at))
          if(i.attempts) add(card,"small",t("इमेल प्रयास","Email attempts")+" "+i.attempts)
          if(!manual(i)) continue
          const c=contacts.get(i.family)
          add(card,"p",[c?.recipient,c?.phone].filter(Boolean).join(" · ")||t("प्रत्यक्ष सम्पर्क गर्नुहोस्","Contact in person"))
          if(i.state==="unknown") add(card,"p",t("फेरि खबर गर्नुअघि इमेल पुगेको जाँच्नुहोस्।","Check whether the email arrived before contacting again."))
          if(contacted) button(card,t("सम्पर्क भयो","Mark contacted"),()=>contacted(i.id,
            n.recipient+" · "+families.get(i.family)+" · "+t("सम्पर्क भयो?","Confirm manual contact?")))
        }
      })
    }
    search.oninput=filter.onchange=renderInvitations
    row.addEventListener("toggle",()=>{if(row.open) renderInvitations()},{once:true})
  }
}
