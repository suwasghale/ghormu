// Only the encrypted administrator tree holds these private details.
let selectedHome, activeGroup="all", activeMethod="all", term="", coverage="all"
const normalize=value=>String(value??"").toLowerCase().replace(/[०-९]/g,n=>String(n.charCodeAt(0)-2406)).replace(/[\s-]/g,"")
const emailState=c=>!c?.email?.trim()?"missing":c.channel==="email"?"enabled":"off"
export function contactRegister(parent,data,ui) {
  if(!data.contacts || !data.families.length) return
  const {add,field,choice,submit,t,when,button,dirty,status,update,discard,waiting}=ui
  const saved=new Map(data.contacts.map(c=>[c.family,c]))
  const local=new Map((data.contactQueue??[]).map(c=>[c.family,c]))
  const areas={ghormu:t("घोर्मु","Ghormu"),bramrang:t("ब्राम्राङ","Bramrang"),
    arukharka:t("आरुखर्क","Arukharka"),other:t("अन्य","Others")}
  const methods={manual:t("व्यक्तिगत जानकारी","Manual follow-up"),phone:t("फोन","Phone call"),email:t("इमेल","Email")}
  const all=t("सबै","All"),missing=t("दर्ता बाँकी","Not recorded")
  const box=add(parent,"details")
  box.id="contacts"
  box.open=Boolean(selectedHome || local.size || location.hash==="#contacts")
  add(box,"summary",t("बसोबास र सूचना सम्पर्क","Residence and notification contacts"))
  add(box,"small",t("फोन र इमेल तोकिएका प्रशासकले मात्र देख्छन्। सेभ गर्दा सन्देश जाँदैन।",
    "Only assigned administrators see phone numbers and emails. Saving preferences sends no message."))
  const labels={all,missing:t("इमेल छैन","No email"),off:t("इमेल बन्द","Email off"),enabled:t("इमेल चालु","Email on")}
  const tabs=add(box,"div","","contact-tabs")
  const controls=new Map()
  for(const key of Object.keys(labels)){
    const tab=add(tabs,"button")
    tab.type="button"
    tab.onclick=()=>{coverage=key;draw()}
    controls.set(key,tab)
  }
  add(box,"small",t("सिंक हुन बाँकी परिवर्तन पनि गनिएका छन्।","Counts include edits pending sync."))
  const filters=add(box,"div","","filters")
  const group=choice(filters,t("बसोबास क्षेत्र","Residence group"),{all,...areas,missing},activeGroup)
  const method=choice(filters,t("सूचना माध्यम","Notification method"),{all,...methods,missing,pending:waiting},activeMethod)
  const search=field(box,t("घर, स्थान वा सम्पर्क खोज्नुहोस्","Find household, place or contact"),"search",120,false)
  search.autocomplete="off"
  search.value=term
  box.insertBefore(search.parentElement,filters)
  const reset=add(box,"button",t("फिल्टर हटाउनुहोस्","Clear filters"))
  reset.type="button"
  reset.onclick=()=>{
    coverage=group.value=method.value="all"
    search.value=""
    draw()
    search.focus()
  }
  const count=add(box,"small")
  count.setAttribute("aria-live","polite")
  const list=add(box,"div","","list")
  const editor=add(box,"div")
  const title=f=>f.code+" · "+f.representative
  const locationOf=c=>[areas[c.residence],c.place].filter(Boolean).join(" · ")
  function draw(){
    activeGroup=group.value
    activeMethod=method.value
    term=search.value
    const q=normalize(term)
    const counts={all:0,missing:0,off:0,enabled:0}
    reset.hidden=!term && coverage==="all" && activeGroup==="all" && activeMethod==="all"
    list.replaceChildren()
    for(const f of data.families){
      const pending=local.get(f.id)
      const c=pending??saved.get(f.id)
      if(activeGroup!=="all" && activeGroup!==(c?.residence??"missing")) continue
      if(activeMethod==="pending" ? !pending : activeMethod!=="all" && activeMethod!==(c?.channel??"missing")) continue
      const values=[title(f),f.legacy_code,...(f.aliases??[]),f.clan,f.branch_name,...(f.members??[]),c?.place,
        c?.collection_names,c?.recipient,c?.phone,c?.email,c?.backup_name,c?.backup_phone,c?.backup_email]
      if(q&&!values.some(value=>normalize(value).includes(q))) continue
      const state=emailState(c)
      counts.all++
      counts[state]++
      if(coverage!=="all" && coverage!==state) continue
      const row=add(list,"article")
      const open=add(row,"button",title(f))
      open.setAttribute("aria-pressed",String(selectedHome===f.id))
      add(open,"small",[locationOf(c??{}),c?methods[c.channel]:missing,state==="enabled"?"":labels[state],pending?waiting:""].filter(Boolean).join(" · "))
      open.onclick=()=>openHome(f)
    }
    for(const [key,tab] of controls){
      tab.textContent=labels[key]+" "+counts[key]
      tab.setAttribute("aria-pressed",String(coverage===key))
    }
    count.textContent=list.childElementCount+" / "+data.families.length+" · "+waiting+" "+local.size
    if(!list.childElementCount) count.textContent+=" · "+t("परिवार भेटिएन","No matching households")
  }
  function openHome(f){
    if(!ui.canLeave()) return
    box.open=true
    selectedHome=f.id
    draw()
    show(f)
    editor.scrollIntoView({block:"start"})
  }
  function show(f){
    editor.replaceChildren()
    const current=saved.get(f.id)
    const draft=local.get(f.id)
    const c=draft??current??{}
    const conflict=draft && draft.revision!==(current?.revision??0)
    add(editor,"h3",title(f))
    const back=add(editor,"button",t("सूचीमा फर्कनुहोस्","Back to households"))
    back.type="button"
    back.onclick=()=>{
      if(!ui.canLeave()) return
      selectedHome=undefined
      editor.replaceChildren()
      draw()
      search.focus()
    }
    if(draft){
      add(editor,"p",conflict?t("अर्को परिवर्तन भेटियो। पहिले हालको विवरण जाँच्नुहोस्।","Changed elsewhere. Review the server copy before replacing it."):waiting)
      if(conflict && current){
        add(editor,"p",[locationOf(current),methods[current.channel],current.notice_language,current.collection_names,current.recipient,
          current.email,current.phone,current.backup_name,current.backup_email,current.backup_phone].filter(Boolean).join(" · "))
      }
      button(editor,t("स्थानीय सम्पर्क परिवर्तन हटाउनुहोस्","Discard local contact edit"),async()=>{
        if(confirm(t("स्थानीय परिवर्तन मात्र हटाउने?","Discard this local edit? Uploaded changes cannot be undone."))) await discard(f.id)
        else status("")
      })
    }
    const form=add(editor,"form")
    form.autocomplete="off"
    form.oninput=dirty
    const inputs={}
    const pick=(k,name,opts,initial)=>inputs[k]=choice(form,name,opts,c[k]??initial)
    function text(k,name,type="text",limit=120){
      const node=field(form,name,type,limit,false)
      node.value=c[k]??""
      inputs[k]=node
      return node
    }
    const area=pick("residence",t("बसोबास","Residence"),{"":"—",...areas},"")
    const place=text("place",t("गाउँ वा सहर","Village or town"),"text",100)
    const channel=pick("channel",t("रुचाइएको माध्यम","Preferred method"),methods,"manual")
    pick("notice_language",t("सूचनाको भाषा","Notice language"),{ne:"नेपाली",en:"English"},"ne")
    add(form,"small",t("परिवारको प्रतिनिधि र सूचना पाउने व्यक्ति फरक हुन सक्छन्।","The recipient can be someone other than the representative."))
    const recipient=text("recipient",t("सूचना पाउने व्यक्ति","Primary recipient"))
    const email=text("email",t("इमेल","Primary email"),"email",254)
    const phone=text("phone",t("फोन नम्बर","Primary phone"),"tel",32)
    const backup=text("backup_name",t("वैकल्पिक व्यक्ति","Alternate recipient"))
    const mail2=text("backup_email",t("वैकल्पिक इमेल","Alternate email"),"email",254)
    const phone2=text("backup_phone",t("वैकल्पिक फोन","Alternate phone"),"tel",32)
    const alternate=add(form,"details")
    add(alternate,"summary",t("वैकल्पिक सम्पर्क","Alternate contact"))
    alternate.append(backup.parentElement,mail2.parentElement,phone2.parentElement)
    alternate.open=!!(backup.value||mail2.value||phone2.value)
    alternate.addEventListener("invalid",()=>{alternate.open=true},true)
    form.insertBefore(area.parentElement,alternate)
    form.insertBefore(place.parentElement,alternate)
    const shared=text("collection_names",t("सङ्कलकलाई देखाउने नाम","Names for collectors"),"text",240)
    shared.placeholder=t("जस्तै माया, दावा","Maya, Dawa")
    add(form,"small",t("अनुमति भएका नाम मात्र अल्पविरामले छुट्याउनुहोस्। निमन्त्रित घरका यी नाम सङ्कलकको फोनमा सुरक्षित हुन्छन्।","Optional. Separate approved names with commas. These names are shared with collectors for ceremonies inviting this household and saved on their phones."))
    shared.oninput=()=>shared.setCustomValidity("")
    const hint=add(form,"small")
    email.parentElement.after(hint)
    function rules(){
      place.required=area.value==="other"
      email.required=channel.value==="email"
      phone.required=channel.value==="phone"
      recipient.required=email.required||phone.required||!!(email.value||phone.value)
      backup.required=!!(mail2.value||phone2.value)
      hint.textContent=email.required
        ? t("निमन्त्रणा मुख्य इमेलमा मात्र जान्छ।","Invitations use the primary email only.")
        : t("इमेलबाट निमन्त्रणा पाउन सम्पर्क माध्यममा इमेल रोज्नुहोस्।","Choose Email as the preferred method to receive invitations.")
    }
    form.addEventListener("input",rules)
    rules()
    submit(form,t("सम्पर्क सुरक्षित गर्नुहोस्","Save contact"),async()=>{
      const values=Object.fromEntries(Object.entries(inputs).map(([k,v])=>[k,v.value.trim()]))
      if(/[^\p{L}\p{M} ,.'’-]/u.test(values.collection_names)){
        shared.setCustomValidity(t("फोन वा इमेल नराख्नुहोस्।","Use names only. Leave out phones and emails."))
        return shared.reportValidity()
      }
      if([values.phone,values.backup_phone].some(v=>v&&!/^\+?[0-9]{7,15}$/.test(v.replace(/[ ().-]/g,""))))
        return status(t("फोन नम्बर जाँच्नुहोस्।","Check the phone number (7–15 digits)."))
      if(values.backup_name&&!values.backup_email&&!values.backup_phone)
        return status(t("वैकल्पिक फोन वा इमेल चाहिन्छ।","Enter an alternate email or phone."))
      if(conflict&&!confirm(t("सर्भरको विवरण बदल्ने?","Replace the reviewed server contact with this edit?"))) return status("")
      await update({...values,owner:data.owner,family:f.id,revision:current?.revision??0,submission_id:crypto.randomUUID()})
    })
    const history=data.residences.filter(r=>r.family===f.id)
    if(history.length){
      const log=add(editor,"details")
      add(log,"summary",t("बसोबास इतिहास","Residence history"))
      for(const r of history) add(log,"p",locationOf(r)+" · "+when(r.recorded_at))
    }
  }
  search.oninput=group.onchange=method.onchange=draw
  draw()
  const home=data.families.find(f=>f.id===selectedHome)
  if(home) show(home)
  return openHome
}
