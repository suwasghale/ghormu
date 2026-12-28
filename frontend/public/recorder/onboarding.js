import { bothNames, pairedInput, suggestName } from "./names.js"
import { nameMatch } from "./verification.js"

const header="ref,branch,representative,role,parent,married,separated,area,place"
const parentRoles=new Map([
  ["bhanja",["cheli"]],["bhanji",["cheli"]],
  ["son",["bhanja","bhanji"]],["daughter",["bhanja","bhanji"]]
])
const normalize=name=>name.normalize("NFC").trim().replace(/\s+/g," ").toLowerCase()

// A spreadsheet row may contain quoted commas and doubled quotes, never embedded newlines.
function fields(line,separator) {
  const cells=[]
  let value="",quoted=false,closed=false
  for(let i=0;i<line.length;i++){
    const c=line[i]
    if(quoted){
      if(c!=='"') value+=c
      else if(line[i+1]==='"'){value+='"';i++}
      else {quoted=false;closed=true}
    } else if(c===separator){
      cells.push(value.trim())
      value=""
      closed=false
    } else if(c==='"' && !value && !closed) quoted=true
    else if(closed || c==='"') return []
    else value+=c
  }
  return quoted ? [] : [...cells,value.trim()]
}

export function reviewSheet(text,data,t) {
  const lines=text.replace(/^\uFEFF/,"").split(/\r\n?|\n/)
  const separator=lines[0].includes("\t")?"\t":","
  const rows=[],errors=[],refs=new Map(),names=new Set()
  const branches=new Map(data.branches.map(b=>[b.number,b]))
  if(lines[0].split(separator).length!==9 || fields(lines[0],separator).join(",")!==header)
    return {rows,errors:[t("शीर्षक मिलेन। नमुना प्रयोग गर्नुहोस्।","Use the template header in the original order.")]}
  for(const [index,line] of lines.entries()){
    if(!index || !line.trim()) continue
    if(rows.length>=200) return {rows:[],errors:[t("बढीमा २०० घर","Maximum 200 households per batch.")]}
    const cells=fields(line,separator)
    const fail=message=>errors.push((index+1)+" · "+message)
    if(cells.length!==9){fail(t("९ वटा स्तम्भ चाहिन्छ।","Expected 9 columns."));continue}
    const [ref,number,representative,role,parent,married,separated,area,place]=cells
    const branch=Number(number),group=branches.get(branch)
    if(!/^[a-zA-Z0-9_-]{1,32}$/.test(ref)||refs.has(ref)) fail(t("सन्दर्भ गलत वा दोहोरियो।","Invalid or repeated ref."))
    if(!/^\d+$/.test(number)||!group) fail(t("शाखा मिलेन।","Unknown branch."))
    if(!representative || representative.length>120) fail(t("नाम जाँच्नुहोस्।","Check the representative name."))
    const name=normalize(representative),key=branch+"/"+name
    if(names.has(key)||data.families.some(f=>(!f.ancestry||f.ancestry===group?.id)&&normalize(f.representative)===name))
      fail(t("प्रतिनिधिको नाम दोहोरियो।","Duplicate representative. Check the register."))
    names.add(key)
    if(!["main","cheli"].includes(role)&&!parentRoles.has(role)) fail(t("नाता मिलेन।","Unknown role."))
    if(![married,separated].every(v=>["yes","no"].includes(v))) fail(t("yes वा no लेख्नुहोस्।","Use yes or no for married and separated."))
    if(!["ghormu","bramrang","arukharka","other"].includes(area)||place.length>100||(area==="other"&&!place))
      fail(t("क्षेत्र र ठाउँ जाँच्नुहोस्।","Check area and place. Other requires a place."))
    const row={ref,branch,representative,role,parent,married:married==="yes",separated:separated==="yes",area,place}
    const alternate=suggestName(representative)
    if(alternate) row.alternate_name=alternate
    refs.set(ref,row)
    rows.push({row,fail})
  }
  for(const {row,fail} of rows){
    const allowed=parentRoles.get(row.role)
    const parent=refs.get(row.parent)
    if(allowed){
      if(!parent||parent.branch!==row.branch||!allowed.includes(parent.role))
        fail(t("यही शाखाको अभिभावकको सन्दर्भ जाँच्नुहोस्।","Check parent ref, branch and role."))
      if(!row.married||!row.separated) fail(t("विवाहित र छुट्टै बस्ने घर मात्र।","Only married descendants living separately qualify."))
    } else if(row.parent) fail(t("अभिभावक खाली छोड्नुहोस्।","Leave parent blank for main and cheli."))
  }
  if(!rows.length&&!errors.length) errors.push(t("घर थप्नुहोस्।","Add at least one household."))
  return {rows:rows.map(item=>item.row),errors}
}

function guidedHousehold(data,{homes,t,add,field,choice,run,branchLabel,roles,dirty,saveBatch,openPlan,openContact}){
  const box=add(homes,"details")
  box.id="register-home"
  add(box,"summary",t("नयाँ घर दर्ता गर्नुहोस्","Register a household"))
  if(data.pending?.guided){
    box.open=true
    return add(box,"p",data.pending.summary+" · "+t("सिंक हुन बाँकी","Pending sync"))
  }
  if(data.pending || data.queue.length)
    return add(box,"p",t("पहिले बाँकी परिवर्तन सिंक गर्नुहोस्।","Sync pending changes first."))
  if(!data.branches.length)
    return add(box,"p",t("पहिले अनलाइन वंश शाखा थप्नुहोस्।","Create an ancestral branch online first."))

  function action(node,label,click){
    const button=add(node,"button",label)
    button.type="button"
    button.onclick=click
    return button
  }
  const byToken=new Map(data.families.map(f=>[f.registration_id,f]))
  const recent=(data.guidedHomes??[]).map(token=>byToken.get(token)).filter(Boolean)
  if(recent.length){
    const results=add(box,"details")
    results.id="guided-results"
    add(results,"summary",t("भर्खर दर्ता भएका घर","Recently registered")+" · "+recent.length)
    add(results,"small",t("प्रत्येक आयोजकको जिम्मेवारी छुट्टै जाँच्नुहोस्। एउटै सूची लागू भए मात्र साझा गर्नुहोस्।",
      "Review priority for each host. Share a list only if the same people are responsible."))
    for(const f of recent){
      const item=add(results,"article")
      add(item,"strong",f.code+" · "+bothNames(f.representative,f.alternate_name))
      const tools=add(item,"div","","tools")
      if(data.manage_handover!==false && Array.isArray(f.verifier_order))
        action(tools,f.verifier_order.length?t("प्राथमिकता हेर्नुहोस्","Review priority"):t("जिम्मेवारी तोक्नुहोस्","Set handover priority"),()=>openPlan(f))
      if(data.contacts) action(tools,t("सम्पर्क हेर्नुहोस्","Review contact"),()=>openContact(f))
    }
  }
  const drafts=[]
  let editing=-1, parentChoice="", serial=0
  const form=add(box,"form")
  form.autocomplete="off"
  form.oninput=dirty
  const titles=[t("घरको विवरण","Household"),t("नाता र बसोबास","Relationship and residence"),t("विवरण जाँच्नुहोस्","Review household")]
  const heading=add(form,"h3")
  heading.tabIndex=-1
  const steps=titles.map(()=>add(form,"fieldset"))
  const [home,relations,review]=steps
  add(home,"p",t("सँगै योगदान गर्ने परिवारको एउटै कोड हुन्छ। पहिले नै दर्ता भएका व्यक्तिका लागि नयाँ घर नथप्नुहोस्।","Use one code for everyone contributing together. For someone already registered, use the existing household record."))
  const name=field(home,t("प्रतिनिधिको नाम","Household representative"),"text",120)
  const alternate=field(home,t("अर्को लिपिमा नाम (जाँचेर सच्याउनुहोस्)","Other spelling (English or नेपाली) · check and edit"),"text",120,false)
  const resetName=pairedInput(name,alternate)
  const branch=field(home,t("वंश शाखा","Family branch"),"select")
  for(const b of data.branches) branch.add(new Option(branchLabel(b),b.id))
  branch.add(new Option("—",""),0)
  branch.value=data.branches.length===1?data.branches[0].id:""
  const role=choice(home,t("पारिवारिक नाता","Family role"),{"":"—",...Object.fromEntries(Object.entries(roles).filter(([k])=>k!=="unset"))},"")
  const hint=add(home,"small",t("पुष्टि गर्नुअघि अर्को घर थप्न सकिन्छ। पुष्टि नभएको विवरण पृष्ठ बन्द गर्दा हराउँछ।",
    "You can add related households before confirming. Unconfirmed details are lost if you close this page."))
  const warning=add(home,"p")
  warning.setAttribute("aria-live","polite")
  function similar(group,value,exclude){
    const matches=data.families.filter(f=>(!f.ancestry||f.ancestry===group?.id) &&
      [f.representative,f.alternate_name,...(f.members??[])].some(n=>nameMatch(n,value)))
    for(const draft of drafts){
      if(draft!==exclude && draft.branch===group?.number && [draft.representative,draft.alternate_name].some(n=>nameMatch(n,value)))
        matches.push({...draft,code:t("नयाँ","New")})
    }
    return matches
  }
  function duplicates(){
    const group=data.branches.find(b=>b.id===Number(branch.value))
    const spellings=[name.value,alternate.value].filter(n=>n.trim()).map(normalize)
    const matches=[...new Set(spellings.flatMap(n=>similar(group,n,drafts[editing])))]
    warning.textContent=matches.length?t("मिल्दो नाम जाँच्नुहोस्","Check similar names")+" · "+matches.map(f=>f.code+" "+f.representative).join(", "):""
    name.setCustomValidity(!name.value.trim() || matches.some(f=>[f.representative,f.alternate_name].some(n=>n && spellings.includes(normalize(n))))
      ? t("नाम र पुरानो दर्ता जाँच्नुहोस्।","Check the name and existing register."):"")
  }
  alternate.oninput=duplicates
  name.oninput=duplicates
  branch.onchange=duplicates
  const parent=field(relations,t("दर्ता भएको आमा वा बुबा","Registered parent"),"select")
  const parentHint=add(relations,"p")
  const married=field(relations,t("विवाहित","Married"),"checkbox",1,false)
  const separate=field(relations,t("आमाबुबाबाट छुट्टै बस्ने","Lives separately from parents"),"checkbox",1,false)
  const eligibility=add(relations,"p")
  eligibility.setAttribute("aria-live","polite")
  const area=choice(relations,t("बसोबास क्षेत्र","Residence area"),{"":"—",ghormu:t("घोर्मु","Ghormu"),bramrang:t("ब्राम्राङ","Bramrang"),arukharka:t("आरुखर्क","Arukharka"),other:t("अन्य","Other")},"")
  const place=field(relations,t("गाउँ वा सहर","Village or town"),"text",100,false)
  function check(){
    const linked=parentRoles.has(role.value)
    const qualifies=!linked || (married.checked && separate.checked)
    eligibility.textContent=!qualifies
      ? t("विवाह गरी छुट्टै बसेपछि मात्र नयाँ घर दर्ता गर्नुहोस्।","Keep the existing household until married and living separately.")
      : role.value==="daughter"?t("योगदान ऐच्छिक","Optional contribution"):t("छुट्टै योगदान गर्ने घर","Independent contributing household")
    place.required=area.value==="other"
    place.setCustomValidity(place.required&&!place.value.trim()?t("ठाउँ लेख्नुहोस्","Enter the place name"):"")
    next.disabled=!qualifies || (linked && !parent.value)
  }
  relations.oninput=check
  function parents(){
    const allowed=parentRoles.get(role.value)
    const previous=parentChoice || parent.value
    parent.replaceChildren(new Option("—",""))
    parent.disabled=parent.parentElement.hidden=!allowed
    parentHint.textContent=""
    if(!allowed) return
    const homesById=new Map(data.families.filter(f=>f.ancestry===Number(branch.value)).map(f=>[f.id,f]))
    for(const p of data.people){
      const family=homesById.get(p.family)
      if(family && allowed.includes(p.role)) parent.add(new Option(p.name+" · "+family.code+" · "+roles[p.role],p.id))
    }
    const number=data.branches.find(b=>b.id===Number(branch.value))?.number
    for(const draft of drafts){
      if(draft!==drafts[editing] && draft.branch===number && allowed.includes(draft.role))
        parent.add(new Option(draft.representative+" · "+roles[draft.role]+" · "+t("नयाँ","New"),draft.ref))
    }
    parentChoice=""
    parent.value=previous
    if(parent.selectedIndex<0) parent.selectedIndex=0
    if(parent.length===1) parentHint.textContent=t("पहिले यही शाखामा दर्ता गर्नुहोस्","Register a parent in this branch first")+" · "+allowed.map(k=>roles[k]).join(" / ")
  }
  const back=add(form,"button",t("अघिल्लो","Back"))
  back.type="button"
  const next=add(form,"button")
  next.type="submit"
  const cancel=action(form,t("सूचीमा फर्कनुहोस्","Return to list"),()=>{
    if(confirm(t("यस घरको नबचाएको परिवर्तन हटाउने?","Discard unsaved changes to this household?"))) show(2)
  })
  let step=0
  function start(draft,linked){
    editing=draft?drafts.indexOf(draft):-1
    name.value=draft?.representative??""
    resetName(draft?.alternate_name)
    role.value=draft?.role??(linked?.role==="main"?"cheli":"")
    const number=draft?.branch??linked?.branch
    if(number) branch.value=String(data.branches.find(b=>b.number===number).id)
    const locked=draft && drafts.some(row=>row.parent===draft.ref)
    branch.disabled=!!locked || !!linked
    role.disabled=!!locked
    for(const option of role.options){
      option.disabled=!!(linked && option.value && (linked.role==="main" ? option.value!=="cheli" :
        !parentRoles.get(option.value)?.includes(linked.role)))
    }
    hint.textContent=locked?t("जोडिएका सन्तान पहिले सच्याउनुहोस्।","Edit linked children first to change this role or branch.") :
      linked?.role==="main" ? t("एउटै शाखा मात्र राखिन्छ। पारिवारिक नाता पछि वंशावलीमा जोड्नुहोस्।",
        "This uses the same branch. Add the exact family relationship in the tree after sync.") :
      linked ? t("अभिभावक","Parent")+" · "+linked.representative : t("नयाँ घर","New household")
    parentChoice=draft?.existing_parent||draft?.parent||(linked?.role!=="main" && linked?.ref)||""
    parent.value=""
    married.checked=!!draft?.married
    separate.checked=!!draft?.separated
    area.value=draft?.area??""
    place.value=draft?.place??""
    name.setCustomValidity("")
    warning.textContent=""
    show(0)
    name.focus()
  }
  function reviewList(){
    review.replaceChildren()
    add(review,"small",t("पुष्टि गरेपछि सिङ्क हुँदा हरेक घरले छुट्टै कोड पाउँछ। इमेल र हस्तान्तरण प्राथमिकता त्यसपछि मिलाउनुहोस्।",
      "Each household gets its own code on sync. Set email and handover priority afterwards."))
    const byRef=new Map(drafts.map(d=>[d.ref,d.representative]))
    for(const draft of drafts){
      const item=add(review,"article")
      const group=data.branches.find(b=>b.number===draft.branch)
      const registered=data.people.find(p=>p.id===draft.existing_parent)
      const ancestor=registered ? [registered.name,data.families.find(f=>f.id===registered.family)?.code].join(" · ") : byRef.get(draft.parent)
      add(item,"strong",[bothNames(draft.representative,draft.alternate_name),roles[draft.role],ancestor && "← "+ancestor].filter(Boolean).join(" · "))
      add(item,"p",[branchLabel(group),Array.from(area.options).find(o=>o.value===draft.area).text,draft.place].filter(Boolean).join(" · "))
      add(item,"p",[draft.married?t("विवाहित","Married"):t("अविवाहित","Unmarried"),
        draft.separated?t("अलग घर","Separate residence"):t("अलग घर छैन","Not living separately")].join(" · "))
      add(item,"p",draft.role==="daughter"?t("ऐच्छिक योगदान","Optional contribution"):t("स्वतन्त्र योगदान","Independent contributing household"))
      const matches=similar(group,draft.representative,draft)
      if(matches.length) add(item,"p",t("मिल्दो नाम जाँच्नुहोस्","Check similar names")+" · "+matches.map(f=>f.code+" "+f.representative).join(", "))
      const tools=add(item,"div","","tools")
      action(tools,t("सच्याउनुहोस्","Edit"),()=>start(draft))
      if(drafts.length>1 && !drafts.some(row=>row.parent===draft.ref))
        action(tools,t("हटाउनुहोस्","Remove"),()=>{
          if(!confirm(t("सूचीबाट हटाउने?","Remove from list?")+" "+draft.representative)) return
          drafts.splice(drafts.indexOf(draft),1)
          show(2)
        })
      if(drafts.length<200 && ["main","cheli","bhanja","bhanji"].includes(draft.role))
        action(tools,draft.role==="main"?t("चेली थप्नुहोस्","Add Cheli"):t("अलग घर भएका सन्तान थप्नुहोस्","Add separated child"),()=>start(null,draft))
    }
    if(drafts.length<200) action(review,t("अर्को घर थप्नुहोस्","Add another household"),()=>start())
  }
  function show(index){
    step=index
    heading.textContent=(step+1)+" / 3 · "+titles[step]
    steps.forEach((node,i)=>{node.hidden=node.disabled=i!==step})
    cancel.hidden=step===2 || !drafts.length
    back.hidden=step===0
    next.disabled=false
    next.textContent=step===2?t("घर दर्ता पक्का गर्नुहोस्","Confirm household"):t("अर्को","Continue")
    if(step===1){parents();check()}
    if(step===2){
      reviewList()
      if(drafts.length>1) next.textContent=t("घरहरू पुष्टि गर्नुहोस्","Confirm households")+" · "+drafts.length
    }
  }
  back.onclick=()=>{
    if(step===2){
      start(drafts.at(-1))
      show(1)
    } else show(0)
    heading.focus()
  }
  form.onsubmit=e=>{
    e.preventDefault()
    if(next.disabled) return
    if(step===0){
      duplicates()
      if(!name.reportValidity()) return
      show(1)
    } else if(step===1){
      const group=data.branches.find(b=>b.id===Number(branch.value))
      const row={ref:drafts[editing]?.ref??"new_"+(++serial),branch:group.number,
        representative:name.value.trim(),alternate_name:alternate.value.trim(),role:role.value,parent:"",married:married.checked,
        separated:separate.checked,area:area.value,place:place.value.trim()}
      if(parentRoles.has(row.role)){
        if(drafts.some(d=>d.ref===parent.value)) row.parent=parent.value
        else row.existing_parent=parent.value
      }
      if(editing<0) drafts.push(row)
      else drafts[editing]=row
      show(2)
    } else {
      const summary=drafts.map(row=>bothNames(row.representative,row.alternate_name)+" · "+roles[row.role]).join(" / ")
      if(!confirm(summary+"\n"+t("स्थायी घर कोड बनाउने?","Create permanent household codes?"))) return
      run(()=>saveBatch({batch:true,guided:true,summary,request:{owner:data.owner,
        rows:drafts.map(row=>({...row,registration_id:crypto.randomUUID()}))}}))
      return
    }
    heading.focus()
  }
  show(0)
}

export function onboarding(root,data,ui){
  const {t,add,button,field,branchLabel,dirty,saveBatch,roles}=ui
  if(!data.branches) return
  guidedHousehold(data,ui)
  const box=add(root,"details")
  box.id="onboarding"
  box.open=location.hash==="#onboarding"||!!data.pending?.batch
  add(box,"summary",t("एकैपटक धेरै घर थप्नुहोस्","Import households"))
  if(data.pending?.batch){
    for(const row of data.pending.request.rows) add(box,"p",[row.ref,row.representative,roles[row.role],row.parent,row.area,row.place].filter(Boolean).join(" · "))
    return
  }
  if(data.pending||data.queue.length) return add(box,"p",t("पहिले बाँकी परिवर्तन सिङ्क गर्नुहोस्।","Sync pending household changes first."))
  if(!data.branches.length) return add(box,"p",t("पहिले अनलाइन शाखा थप्नुहोस्।","Create an ancestral branch online first."))
  add(box,"p",t("प्रति घर एक पङ्क्ति। नयाँ घर मात्र। कोड सिङ्क भएपछि आउँछ।","One row per new contributing household. Codes are assigned at sync."))
  for(const branch of data.branches) add(box,"small",branchLabel(branch)+" • ")
  add(box,"p",t("ref फरक राख्नुहोस्। branch मा माथिको नम्बर राख्नुहोस्। main र cheli को parent खाली राख्नुहोस्। bhanja वा bhanji को parent मा cheli को ref राख्नुहोस्। son वा daughter को लागि bhanja वा bhanji को ref राख्नुहोस्।","Give each row a unique ref and a branch number above. Leave parent blank for main and cheli. For bhanja or bhanji enter the cheli’s ref. For son or daughter enter the bhanja or bhanji’s ref from this sheet."))
  add(box,"p",t("married र separated मा yes वा no राख्नुहोस्। पछिल्लो पुस्ताका छोरीको योगदान ऐच्छिक हो।","Use yes or no for married and separated. Next-generation daughters are optional.")+" area → ghormu, bramrang, arukharka, other")
  const template=add(box,"a",t("CSV नमुना डाउनलोड","Download CSV template"))
  template.download="households.csv"
  template.href="data:text/csv;charset=utf-8,"+encodeURIComponent("\uFEFF"+header+"\r\n")
  const file=add(add(box,"label",t("CSV फाइल","CSV file")),"input")
  file.type="file"
  file.accept=".csv,.tsv,text/csv"
  const input=field(box,t("वा तालिका टाँस्नुहोस्","Or paste spreadsheet rows"),"textarea",150000,false)
  input.placeholder=header
  input.autocomplete="off"
  const result=add(box,"div")
  result.setAttribute("aria-live","polite")
  input.oninput=()=>{dirty();result.replaceChildren()}
  file.onchange=async()=>{
    const source=file.files[0]
    if(!source) return
    input.value=""
    input.oninput()
    if(source.size>500000) return add(result,"p",t("फाइल धेरै ठूलो छ।","File exceeds 500 KB."))
    try {input.value=await source.text();input.oninput()}
    catch {add(result,"p",t("फाइल खुल्न सकेन।","Could not read file."))}
  }
  const preview=button(box,t("आयात जाँच्नुहोस्","Review import"),()=>{
    result.replaceChildren()
    const {rows,errors}=reviewSheet(input.value,data,t)
    if(errors.length){
      for(const error of errors.slice(0,30)) add(result,"p",error)
      return
    }
    add(result,"strong",t("नयाँ घर","New households")+" · "+rows.length)
    const names=new Map(rows.map(r=>[r.ref,r.representative]))
    for(const [i,row] of rows.entries()){
      const branch=data.branches.find(b=>b.number===row.branch)
      const similar=[
        ...data.families.filter(f=>f.ancestry===branch?.id && nameMatch(f.representative,row.representative)).map(f=>f.code+" · "+f.representative),
        ...rows.slice(0,i).filter(r=>r.branch===row.branch && nameMatch(r.representative,row.representative)).map(r=>r.ref+" · "+r.representative)
      ]
      if(similar.length) add(result,"p",t("मिल्दो नाम जाँच्नुहोस्","Check similar names")+" · "+row.ref+" · "+row.representative+" ↔ "+similar.join(", "))
    }
    for(const r of rows) {
      add(result,"p",[r.ref,r.representative,branchLabel(data.branches.find(b=>b.number===r.branch)),roles[r.role],r.parent&&"← "+names.get(r.parent),r.area,r.place].filter(Boolean).join(" · "))
      const spelling=field(result,r.ref+" · "+t("अर्को लिपिमा नाम","Other spelling"),"text",120,false)
      spelling.value=r.alternate_name??""
      spelling.oninput=()=>{r.alternate_name=spelling.value.trim()}
    }
    button(result,t("घर दर्ता गर्नुहोस्","Confirm import"),async()=>{
      const summary=t("नयाँ घर","New households")+" · "+rows.length
      if(!confirm(summary+"\n"+t("सिङ्क भएपछि स्थायी कोड बन्छ। जारी राख्ने?","Sync will create permanent household codes. Continue?"))) return
      await saveBatch({batch:true,summary,request:{owner:data.owner,rows:rows.map(r=>({...r,registration_id:crypto.randomUUID()}))}})
    })
  })
  box.insertBefore(preview,result)
}
