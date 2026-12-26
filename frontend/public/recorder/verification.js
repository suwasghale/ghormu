import { display } from "./sagun.js"

const normalize=value=>(value??"").normalize("NFC").trim().replace(/\s+/g," ").toLowerCase()
const digits=value=>value.replace(/[०-९]/g,d=>String(d.charCodeAt(0)-2406))

// Use the synced roster only. A match is a prompt for review, never a merge.
export function reviewHouseholds(data){
  const people=new Map(data.people.map(p=>[p.id,p]))
  const homes=new Map(data.families.map(f=>[f.id,[]]))
  for(const person of data.people) homes.get(person.family)?.push(person)
  const contacts=new Map(data.contacts.map(c=>[c.family,c]))
  const branches=new Map(data.branches.map(b=>[b.id,b]))
  const matches=new Map()
  const indexes=new Map()
  const rows=data.families.map(home=>{
    const members=homes.get(home.id)
    const branch=branches.get(home.ancestry)
    const contact=contacts.get(home.id)
    const issues=new Set()
    const duplicates=new Map()
    const keys=[]
    indexes.set(home.id,keys)
    function index(kind,value){
      if(!value) return
      const key=kind+":"+value
      if(!matches.has(key)) matches.set(key,[])
      matches.get(key).push(home)
      keys.push([kind,key])
    }
    if(!branch) issues.add("branch")
    if(!members.some(p=>p.id===home.representative_person)) issues.add("representative")
    if(!contact?.residence || (contact.residence==="other"&&!normalize(contact.place))) issues.add("address")
    if(!normalize(contact?.recipient) || !["manual","phone","email"].includes(contact?.channel)
       || (contact.channel!=="manual"&&!normalize(contact[contact.channel]))) issues.add("contact")
    const name=normalize(home.representative)
    if(name) index("name",(branch?.id??"none")+":"+name)
    index("email",normalize(contact?.email))
    index("phone",digits(contact?.phone??"").replace(/\D/g,"").replace(/^977(?=\d{10}$)/,""))
    const verifiers=(home.verifier_order??[]).map(id=>people.get(id))
      .filter(p=>p && homes.has(p.family) && p.family!==home.id)
    if(!home.handover_plan || !verifiers.length) issues.add("handover")

    const active=members.filter(p=>["independent","optional"].includes(p.participation))
    if(active.length>1 || (!active.length && !members.some(p=>p.participation==="exempt"))) issues.add("eligibility")
    let focus
    for(const p of members){
      if(!p.role || p.role==="unset" || !p.participation || p.participation==="review"){
        issues.add("profile")
        focus??=p
      }
      const child=p.role==="bhanja"||p.role==="bhanji"
      const descendant=p.role==="son"||p.role==="daughter"
      const parent=people.get(p.lineage_parent)
      if(child||descendant){
        if(!parent || !p.parents?.includes(parent.id) ||
           !(child ? parent.role==="cheli" : ["bhanja","bhanji"].includes(parent.role))){
          issues.add("lineage")
          focus??=p
        }
        if(active.includes(p) && (!p.married || !p.separated || parent?.family===home.id)){
          issues.add("eligibility")
          focus??=p
        }
      }
      if((p.participation==="optional" && p.role!=="daughter") ||
         (p.participation==="independent" && p.role==="daughter") ||
         (p.participation==="exempt" && !normalize(p.exemption_reason))){
        issues.add("eligibility")
        focus??=p
      }
    }
    const participation=active[0]?.participation??(members.some(p=>p.participation==="exempt")?"exempt":"review")
    return {home,branch,issues,duplicates,participation,focus:focus??active[0]??members[0],verifiers}
  })
  for(const row of rows){
    for(const [kind,key] of indexes.get(row.home.id)){
      const others=matches.get(key).filter(f=>f.id!==row.home.id)
      if(others.length){
        row.issues.add("duplicate")
        row.duplicates.set(kind,others.map(f=>f.code))
      }
    }
  }
  return rows
}

function printSheet(rows,title,stamp,labels,add,t){
  document.getElementById('verification-sheet')?.remove()
  const sheet=add(document.body,"section")
  sheet.id="verification-sheet"
  add(sheet,"h1",title)
  add(sheet,"p",stamp+" · "+rows.length+" "+t("घर","households"))
  const table=add(sheet,"table")
  const headings=add(add(table,"thead"),"tr")
  for(const text of [t("घर","Household"),t("शाखा","Branch"),t("जाँच गर्नुपर्ने","Check"),t("रुजु / कैफियत","Checked / notes")]) add(headings,"th",text)
  const body=add(table,"tbody")
  for(const {home,branch,issues} of rows){
    const tr=add(body,"tr")
    add(tr,"td",home.code+" · "+home.representative)
    add(tr,"td",branch?branch.clan+" / "+branch.name:"—")
    add(tr,"td",Array.from(issues,key=>labels[key]).join(", ")||"—")
    add(tr,"td","□")
  }
  const clean=()=>sheet.remove()
  window.addEventListener("afterprint",clean,{once:true})
  try { window.print() } catch(error){clean();throw error}
}

export function verification(root,data,{add,field,choice,t,states,branchLabel,pick,openContact,openPlan,when}){
  const box=add(root,"details")
  box.id="verification"
  add(box,"summary",t("घरधुरी विवरण जाँच","Household verification"))
  if(!data.contacts || !data.branches){
    box.open=location.hash==="#verification"
    add(box,"p",t("अनलाइन सिङ्क गर्नुहोस्।","Sync online to update this copy."))
    return
  }
  const labels={
    branch:t("शाखा तोक्नुहोस्","Missing branch"),
    representative:t("प्रतिनिधि जोड्नुहोस्","Unlinked representative"),
    profile:t("नाता वा सहभागिता","Unclassified member"),
    lineage:t("अभिभावकको नाता","Parent relationship"),
    eligibility:t("योगदानको योग्यता","Contribution eligibility"),
    address:t("बसोबास","Missing residence"),
    contact:t("सम्पर्क","Incomplete contact"),
    handover:t("हस्तान्तरण गर्ने व्यक्ति","Missing handover verifier"),
    duplicate:t("दोहोरिएको हुन सक्छ","Possible duplicate"),
  }
  const reasons={name:t("नाम र शाखा","Name and branch"),phone:t("फोन","Phone"),email:t("इमेल","Email")}
  const rows=reviewHouseholds(data)
  const groups=new Map(data.branches.map(b=>[String(b.id),branchLabel(b)]))
  if(rows.some(r=>!r.branch)) groups.set("none",t("शाखा नतोकिएको","Unassigned"))
  const pending=data.pending||data.queue.length||data.contactQueue?.length
  const stamp=t("अन्तिम सिङ्क","Last synced")+" · "+when(data.as_of)+(pending?" · "+t("सिङ्क हुन बाँकी विवरण समावेश छैन।","Pending changes excluded."):"")
  add(box,"small",stamp)
  const complete=rows.filter(r=>!r.issues.size).length
  add(box,"h2",complete+" / "+rows.length+" "+t("घरमा त्रुटि भेटिएन","households with no flags"))
  add(box,"p",t("यो स्वचालित जाँच हो। मिल्दो विवरण भएका घर छुट्टाछुट्टै हुन सक्छन्।","These checks flag records for review. Families may share a name or a contact."))
  const counts=add(box,"div","","verification-counts")
  const filters=add(box,"div","","filters")
  const group=choice(filters,t("शाखा छान्नुहोस्","Review branch"),{all:t("सबै शाखा","All branches"),...Object.fromEntries(groups)},"all")
  const issue=choice(filters,t("जाँचको प्रकार","Review filter"),{
    flagged:t("जाँच बाँकी","Needs attention"),all:t("सबै घर","All households"),clear:t("त्रुटि भेटिएन","No flags"),...labels
  },"flagged")
  const search=field(box,t("कोड वा प्रतिनिधि","Code or representative"),"search",120,false)
  search.autocomplete="off"
  function action(parent,text,task){
    const button=add(parent,"button",text)
    button.type="button"
    button.onclick=task
    return button
  }
  const branchId=row=>String(row.branch?.id??"none")
  for(const [id,title] of groups){
    const subset=rows.filter(r=>branchId(r)===id)
    const n=subset.filter(r=>!r.issues.size).length
    action(counts,title+" · "+n+" / "+subset.length,()=>{
      group.value=id
      issue.value="all"
      search.value=""
      draw()
      group.focus()
    })
  }
  const tools=add(box,"div","","tools")
  const total=add(tools,"strong")
  total.setAttribute("aria-live","polite")
  let visible=[]
  const print=action(tools,t("सूची प्रिन्ट गर्नुहोस्","Print checklist"),()=>{
    const title=data.community+" · "+t("घरधुरी जाँच","Household verification")
    printSheet(visible,title,display(new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Kathmandu"}).format(new Date()))+" · "+stamp,labels,add,t)
  })
  const list=add(box,"div")
  function draw(){
    const q=digits(normalize(search.value))
    visible=rows.filter(row=>{
      if(group.value!=="all" && branchId(row)!==group.value) return false
      const {home,issues}=row
      if(!digits(normalize([home.code,home.legacy_code,home.representative].join(" "))).includes(q)) return false
      return issue.value==="all" || (issue.value==="flagged"?issues.size>0:issue.value==="clear"?!issues.size:issues.has(issue.value))
    })
    total.textContent=t("देखिएका घर","Showing")+" "+visible.length+" / "+rows.length
    print.disabled=!visible.length
    list.replaceChildren()
    if(!visible.length) add(list,"p",t("मिल्दो घर छैन।","No households match this filter."))
    for(const {home,issues,duplicates,focus,participation,verifiers} of visible){
      const item=add(list,"article")
      add(item,"h3",home.code+" · "+home.representative)
      add(item,"small",t("सहभागिता","Participation")+" · "+states[participation])
      if(issues.size) add(item,"p",Array.from(issues,key=>labels[key]).join(" · "))
      for(const [kind,codes] of duplicates) add(item,"p",reasons[kind]+" → "+codes.join(", "))
      if(verifiers.length) add(item,"small",t("हस्तान्तरण","Handover")+" · "+verifiers.map(p=>p.name).join(" → "))
      const links=add(item,"div","","tools")
      if(focus) action(links,t("व्यक्ति हेर्नुहोस्","Review person")+" · "+focus.name,()=>pick(focus))
      if(issues.has("contact")||issues.has("address")||issues.has("duplicate"))
        action(links,t("सम्पर्क हेर्नुहोस्","Review contact"),()=>openContact(home))
      if(data.manage_handover!==false && issues.has("handover") && Array.isArray(home.verifier_order))
        action(links,t("जिम्मेवारी तोक्नुहोस्","Review handover"),()=>openPlan(home))
    }
  }
  group.onchange=issue.onchange=search.oninput=draw
  box.ontoggle=()=>{if(box.open) draw()}
  box.open=location.hash==="#verification"
}
