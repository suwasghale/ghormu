import { suggestName } from "./names.js"
import { display } from "./sagun.js"
import { activeRoles } from "./launch.js"

const normalize=value=>(value??"").normalize("NFC").trim().replace(/\s+/g," ").toLowerCase()
const digits=value=>value.replace(/[०-९]/g,d=>String(d.charCodeAt(0)-2406))

// Accept a single typo or transposition in a substantial name. Never equate scripts.
export function nameMatch(left,right){
  const key=value=>normalize(value).replace(/[\s.'’\-]/gu,"")
  const a=Array.from(key(left)), b=Array.from(key(right))
  if(!a.length || !b.length) return false
  if(a.join("")===b.join("")) return true
  if(Math.min(a.length,b.length)<4 || Math.abs(a.length-b.length)>1) return false
  let i=0
  while(i<a.length && a[i]===b[i]) i++
  if(a.length!==b.length){
    const [longer,shorter]=a.length>b.length?[a,b]:[b,a]
    return longer.slice(i+1).join("")===shorter.slice(i).join("")
  }
  return a.slice(i+1).join("")===b.slice(i+1).join("") ||
    (a[i]===b[i+1] && a[i+1]===b[i] && a.slice(i+2).join("")===b.slice(i+2).join(""))
}

export function householdIndex(data){
  const people=new Map(data.people.map(p=>[p.id,p]))
  const homes=new Map(data.families.map(f=>[f.id,[f.code,f.legacy_code,...(f.aliases??[]),f.representative,f.alternate_name||suggestName(f.representative),f.branch_name,f.clan]]))
  for(const p of people.values()){
    const words=homes.get(p.family)
    if(!words) continue
    words.push(p.name,p.alternate_name||suggestName(p.name))
    for(const id of [...(p.parents||[]),...(p.partners||[]),p.lineage_parent]){
      if(id) words.push(people.get(id)?.name,people.get(id)?.alternate_name)
    }
  }
  for(const change of data.changes??[]) homes.get(change.family)?.push(change.previous)
  return new Map(Array.from(homes,([id,words])=>[id,digits(normalize(words.filter(Boolean).join(" ")))]))
}

export function compareHomes(data,left,right){
  const a=data.families.find(f=>f.id===left)
  const b=data.families.find(f=>f.id===right)
  if(!a || !b || a===b) return null
  const ledger=data.contribution_events
  const first=new Set(ledger?.[left]??[])
  const second=new Set(ledger?.[right]??[])
  const split=a.parent===right || b.parent===left
  const counted=id=>data.people.some(p=>p.family===id && ["independent","optional"].includes(p.participation))
  return {
    split, bothCounted:counted(left)&&counted(right),
    history:ledger ? {left:first.size,right:second.size,overlap:[...first].filter(id=>second.has(id))} : null,
  }
}

function hasConflict(person,people){
  const parents=person.parents??[], partners=person.partners??[]
  if(parents.includes(person.id) || partners.includes(person.id)) return true
  for(const id of partners){
    const partner=people.get(id)
    if(!partner || !(partner.partners??[]).includes(person.id)) return true
  }
  const stack=[...parents], seen=new Set()
  while(stack.length){
    const id=stack.pop()
    if(seen.has(id)) continue
    seen.add(id)
    const ancestor=people.get(id)
    if(!ancestor || id===person.id || partners.includes(id) ||
       (person.birth_year && ancestor.birth_year && person.birth_year<=ancestor.birth_year)) return true
    stack.push(...(ancestor.parents??[]))
  }
  return false
}

// Use the synced roster only. A match is a prompt for review, never a merge.
export function reviewHouseholds(data){
  const people=new Map(data.people.map(p=>[p.id,p]))
  const homes=new Map(data.families.map(f=>[f.id,[]]))
  for(const person of data.people) homes.get(person.family)?.push(person)
  const contacts=new Map(data.contacts.map(c=>[c.family,c]))
  const invited=activeRoles(data.people)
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
    if(!members.some(p=>p.id===home.representative_person && !p.deceased_on)) issues.add("representative")
    if(!contact?.residence || (contact.residence==="other"&&!normalize(contact.place))) issues.add("address")
    if(!normalize(contact?.recipient) || !["manual","phone","email"].includes(contact?.channel)
       || (contact.channel!=="manual"&&!normalize(contact[contact.channel]))) issues.add("contact")
    const name=normalize(home.representative)
    if(name) index("name",(branch?.id??"none")+":"+name)
    index("email",normalize(contact?.email))
    index("phone",digits(contact?.phone??"").replace(/\D/g,"").replace(/^977(?=\d{10}$)/,""))
    const verifiers=(home.verifier_order??[]).map(id=>people.get(id))
      .filter(p=>p && !p.deceased_on && homes.has(p.family) && p.family!==home.id)
    if(!home.handover_plan || !verifiers.length) issues.add("handover")

    const active=members.filter(p=>["independent","optional"].includes(p.participation))
    if(active.length>1 || (!active.length && !members.some(p=>p.participation==="exempt"))) issues.add("eligibility")
    // Advisory checks do not change contribution eligibility or the import checks.
    const checks=new Map()
    function check(key,person,reason){
      if(!checks.has(key)) checks.set(key,[])
      checks.get(key).push({person,reason})
    }
    if(invited.has(home.id)){
      if(!normalize(contact?.email)) check("missingEmail")
      else if(contact.channel!=="email") check("emailOff")
    }
    let focus
    for(const p of members){
      if(hasConflict(p,people)){
        issues.add("conflict")
        check("relationships",p,"conflict")
        focus??=p
      }
      if(p.deceased_on){
        if(active.includes(p)) issues.add("eligibility")
        continue
      }
      if((!p.continued_role && (!p.role || p.role==="unset")) || !p.participation || p.participation==="review"){
        issues.add("profile")
        check("profiles",p,"profile")
        focus??=p
      }
      const child=p.role==="bhanja"||p.role==="bhanji"
      const descendant=p.role==="son"||p.role==="daughter"
      const parent=people.get(p.lineage_parent)
      if(p.role==="cheli" && !p.parents?.some(id=>people.has(id) && id!==p.id)){
        check("cheli",p,"parent")
      }
      if(child||descendant){
        if(!parent || !p.parents?.includes(parent.id) ||
           !(child ? parent.role==="cheli" : ["bhanja","bhanji"].includes(parent.role))){
          issues.add("lineage")
          check("relationships",p,child?"linkCheli":"linkChild")
          focus??=p
        }
        if(active.includes(p) && !p.continued_role && (!p.married || !p.separated || parent?.family===home.id)){
          issues.add("eligibility")
          check("profiles",p,"separate")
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
    return {home,branch,issues,checks,duplicates,participation,focus:focus??active[0]??members[0],verifiers}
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
  for(const row of rows){
    const others=rows.filter(other=>other!==row && row.branch && row.branch.id===other.branch?.id &&
      normalize(row.home.representative)!==normalize(other.home.representative) &&
      nameMatch(row.home.representative,other.home.representative))
    if(others.length){
      row.issues.add("duplicate")
      row.duplicates.set("similar",others.map(r=>r.home.code))
    }
  }
  return rows
}

function printSheet(rows,title,stamp,labels,add,t,filter){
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
    add(tr,"td",filter || Array.from(issues,key=>labels[key]).join(", ")||"—")
    add(tr,"td","□")
  }
  const clean=()=>sheet.remove()
  window.addEventListener("afterprint",clean,{once:true})
  try { window.print() } catch(error){clean();throw error}
}

export function verification(root,data,{add,field,choice,t,states,branchLabel,pick,openContact,openPlan,when,merges}){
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
    conflict:t("नाता जाँच्नुहोस्","Relationship conflict"),
    duplicate:t("दोहोरिएको हुन सक्छ","Possible duplicate"),
  }
  const extra={
    relationships:t("सम्बन्ध जाँच","Missing or conflicting links"),
    cheli:t("आमाबुबा नजोडिएका चेली","Cheli without a parent link"),
    profiles:t("अधुरो नाता वा सहभागिता","Incomplete kinship or participation"),
    missingEmail:t("इमेल नभएका घर","Missing email"),
    emailOff:t("इमेल सूचना बन्द","Email invitations off"),
  }
  const guidance={
    conflict:labels.conflict,
    parent:t("थाहा भए आमाबुबा जोड्नुहोस्।","Link a parent if known."),
    linkCheli:t("आमाको रूपमा दर्ता भएकी चेली जोड्नुहोस्।","Link the recorded Cheli parent."),
    linkChild:t("भान्जा वा भान्जी अभिभावक जोड्नुहोस्।","Link the Bhanja or Bhanji parent."),
    profile:t("नाता र सहभागिता जाँच्नुहोस्।","Check relationship and participation."),
    separate:t("विवाह र अलग घर जाँच्नुहोस्।","Check marriage and separate household status."),
  }
  const reasons={similar:t("मिल्दो नाम र शाखा","Similar name in branch"),name:t("नाम र शाखा","Name and branch"),phone:t("फोन","Phone"),email:t("इमेल","Email")}
  const rows=reviewHouseholds(data)
  const index=householdIndex(data)
  const groups=new Map(data.branches.map(b=>[String(b.id),branchLabel(b)]))
  if(rows.some(r=>!r.branch)) groups.set("none",t("शाखा नतोकिएको","Unassigned"))
  const pending=data.pending||data.queue.length||data.contactQueue?.length
  const stamp=t("अन्तिम सिङ्क","Last synced")+" · "+when(data.as_of)+(pending?" · "+t("सिङ्क हुन बाँकी विवरण समावेश छैन।","Pending changes excluded."):"")
  add(box,"small",stamp)
  const complete=rows.filter(r=>!r.issues.size).length
  add(box,"h2",complete+" / "+rows.length+" "+t("घरमा त्रुटि भेटिएन","households with no flags"))
  add(box,"p",t("यो स्वचालित जाँच हो। मिल्दो विवरण भएका घर छुट्टाछुट्टै हुन सक्छन्।","These checks flag records for review. Families may share a name or a contact."))
  const dashboard=add(box,"div","","quality-dashboard")
  const counts=add(box,"div","","verification-counts")
  const filters=add(box,"div","","filters")
  const group=choice(filters,t("शाखा छान्नुहोस्","Review branch"),{all:t("सबै शाखा","All branches"),...Object.fromEntries(groups)},"all")
  const issue=choice(filters,t("जाँचको प्रकार","Review filter"),{
    flagged:t("जाँच बाँकी","Needs attention"),all:t("सबै घर","All households"),clear:t("त्रुटि भेटिएन","No flags"),...labels,...extra
  },"flagged")
  const search=field(box,t("कोड वा प्रतिनिधि","Code or representative"),"search",120,false)
  search.autocomplete="off"
  add(box,"small",t("सदस्य, पति वा पत्नी, आमाबुबा वा पुरानो प्रतिनिधिको नाम पनि खोज्नुहोस्।","Also searches household members, partners, parents and former representatives."))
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
  add(dashboard,"h3",t("घरको अभिलेख जाँच","Household data quality"))
  add(dashboard,"small",t("शाखा अनुसार घर गनिन्छ। एउटै घर धेरै सूचीमा देखिन सक्छ। इमेल जाँच स्वतन्त्र घरका लागि मात्र हो।",
    "Counts follow the selected branch. A household can appear in several lists. Email checks cover independent households only."))
  const queues=add(dashboard,"div","","quality-links")
  const buttons=new Map()
  const matchesIssue=(row,key)=>row.issues.has(key)||row.checks.has(key)
  for(const key of ["duplicate","relationships","cheli","profiles","eligibility","handover","missingEmail","emailOff"]){
    const button=action(queues,extra[key]??labels[key],()=>{
      issue.value=issue.value===key?"flagged":key
      search.value=""
      draw()
      issue.focus({preventScroll:true})
      filters.scrollIntoView({block:"start"})
    })
    buttons.set(key,{button,count:add(button,"strong")})
  }
  add(dashboard,"small",t("अभिभावक वा इमेल नभएकै कारण सहभागिता बदलिँदैन। अनुमति लिएर मात्र इमेल सूचना खोल्नुहोस्।",
    "Missing parent links or emails do not change eligibility. Enable email only with permission."))
  const comparison=add(box,"details")
  add(comparison,"summary",t("दुई घर तुलना गर्नुहोस्","Compare two households"))
  add(comparison,"small",t("यो पूर्वावलोकनले दर्ता वा भुक्तानी परिवर्तन गर्दैन।","Read-only preview. Both codes and all payments stay unchanged."))
  const choices=add(comparison,"div","","filters")
  const options={"":t("छान्नुहोस्","Select a household"),...Object.fromEntries(rows.map(({home})=>[home.id,home.code+" · "+home.representative]))}
  const left=choice(choices,t("पहिलो घर","First household"),options,"")
  const right=choice(choices,t("दोस्रो घर","Second household"),options,"")
  const preview=add(comparison,"div")
  preview.setAttribute("aria-live","polite")
  const persons=new Map(data.people.map(p=>[p.id,p.name]))
  const canMerge=data.manage_handover===true && !!merges
  function confirmChange(parent,row,reversing){
    const form=add(parent,"form")
    const reason=field(form,t("कारण","Reason"),"textarea",300)
    const code=field(form,t("पुष्टि गर्न कोड लेख्नुहोस्","Type the code to confirm")+" · "+row.source_code,"text",32)
    code.autocomplete="off"
    const title=reversing?t("घर पुनः छुट्याउनुहोस्","Reverse merge"):t("गाभ्न स्वीकृत गर्नुहोस्","Approve merge")
    add(form,"button",title).type="submit"
    form.onsubmit=e=>{
      e.preventDefault()
      if(code.value.trim()!==row.source_code || !reason.value.trim()){
        code.setCustomValidity(t("कोड र कारण जाँच्नुहोस्।","Check the code and reason."))
        code.reportValidity()
        return
      }
      if(!window.confirm(title+"? "+row.source_code+(reversing?" ← ":" → ")+row.target_code)) return
      merges({action:reversing?"reverse":"approve",source:row.source,target:row.target,
        record:row.id,ticket:row.ticket,confirm:code.value.trim(),reason:reason.value.trim()})
    }
    form.oninput=()=>code.setCustomValidity("")
  }
  function approval(parent,source,target){
    if(!canMerge) return
    add(parent,"p",t("पहिलो घर कायम राखेर दोस्रो घर गाभ्नुहोस्।","Keep the first household and merge the second into it."))
    const details=add(parent,"div")
    action(parent,t("अनलाइन जाँच","Check merge online"),()=>merges({action:"preview",source,target},row=>{
      details.replaceChildren()
      add(details,"strong",[row.source_code,row.source_name].filter(Boolean).join(" · ")+" → "+[row.target_code,row.target_name].filter(Boolean).join(" · "))
      if(row.blockers.length){
        const reasons={
          branch:t("फरक शाखा","Different branches"),overlap:t("दुवैको योगदान एउटै समारोहमा छ","Overlapping contributions"),
          host:t("आयोजक र योगदानकर्ता एउटै हुने","Host and contributor conflict"),
          lineage:t("पारिवारिक सम्बन्ध वा पहिले छुट्टिएको घर","Lineage, prior merge or recorded split"),
          recorders:t("दर्ता गरिरहेका फोन बन्द गर्नुहोस्","Finish all recording phones first"),
          familyaccess:t("परिवारको खाता जोडिएको छ","Household account history"),
          ceremonyinvitation:t("निमन्त्रणा जोडिएको छ","Invitation history"),
          family:t("छुट्टिएको घर","Linked household"), householdchange:t("घर परिवर्तनको इतिहास","Household change history"),
          familyproposal:t("योगदान सच्याउने निवेदन","Correction request"), sagunnotice:t("सगुनको अभिलेख","Sagun notice"),
          handovermember:t("हस्तान्तरण जिम्मेवारी","Handover responsibility"), verificationgrant:t("प्रतिनिधि अधिकार","Verifier delegation"),
          treasuryentry:t("कोषको अभिलेख","Treasury record"),welfarerequest:t("सहायता अभिलेख","Assistance record"),
          meetingattendance:t("बैठक उपस्थिति","Meeting attendance"),resolution:t("बैठकको निर्णय","Assigned decision"),
          ceremony:t("आयोजकको अभिलेख","Hosted ceremony"),handover:t("हस्तान्तरण सूची","Handover plan"),
        }
        add(details,"p",t("गाभ्न मिल्दैन","Merge blocked")+" · "+row.blockers.map(k=>reasons[k]||k).join(", "))
        return
      }
      add(details,"p",t("सर्ने सदस्य","Members to move")+" · "+(row.people.join(", ")||"—"))
      add(details,"p",t("सर्ने योगदान","Contributions to move")+" · "+row.payments)
      add(details,"p",t("पहिलो घरको सम्पर्क र प्रतिनिधि कायम रहन्छ। दोस्रो कोड खोज्न मिल्छ।","The first household keeps its contact and representative. The second code remains searchable."))
      if(row.share_profile) add(details,"strong",t("दोस्रो घरको योगदान अब साझा हुनेछ।","The second contribution profile will become shared."))
      confirmChange(details,{...row,source,target},false)
    }))
  }
  if(canMerge){
    const history=add(box,"details")
    add(history,"summary",t("गाभिएका घरको इतिहास","Household merge history"))
    const content=add(history,"div")
    action(history,t("इतिहास हेर्नुहोस्","Load merge history"),()=>merges(null,logs=>{
      content.replaceChildren()
      if(!logs.length) add(content,"p",t("कुनै घर गाभिएको छैन।","No recorded merges."))
      for(const log of logs){
        const item=add(content,"section")
        add(item,"strong",log.source_code+" → "+log.target_code)
        add(item,"small",t("सदस्य","Members")+" · "+log.moved_people+" / "+t("योगदान","Contributions")+" · "+log.moved_payments)
        add(item,"p",[when(log.approved_at),log.reason,log.approved_by].join(" · "))
        if(log.reversed_at) add(item,"p",[t("उल्टाइएको","Reversed"),when(log.reversed_at),log.reversal_reason,log.reversed_by].join(" · "))
        else {
          const undo=add(item,"details")
          add(undo,"summary",t("परिवर्तन नभए मात्र उल्टाउनुहोस्","Reverse if records are unchanged"))
          confirmChange(undo,log,true)
        }
      }
    }))
  }
  function compare(){
    preview.replaceChildren()
    if(!left.value || !right.value) return
    const a=Number(left.value), b=Number(right.value)
    const result=compareHomes(data,a,b)
    if(!result) return add(preview,"p",t("फरक घर छान्नुहोस्।","Select two different households."))
    const pair=add(preview,"div","","filters")
    for(const id of [a,b]){
      const {home,branch,participation}=rows.find(r=>r.home.id===id)
      const side=add(pair,"section")
      add(side,"strong",home.code+" · "+home.representative)
      add(side,"p",[branch && branchLabel(branch),states[participation]].filter(Boolean).join(" · "))
      if(home.aliases?.length) add(side,"small",t("पुराना कोड","Merged codes")+" · "+home.aliases.join(", "))
      if(home.legacy_code) add(side,"small",t("पुरानो कोड","Former code")+" · "+home.legacy_code)
      for(const person of data.people.filter(p=>p.family===id)){
        const line=add(side,"p",[person.name,person.birth_year,person.deceased_on && t("दिवंगत","Deceased")].filter(Boolean).join(" · "))
        for(const [key,title] of [["parents",t("आमाबुबा","Parents")],["partners",t("पति वा पत्नी","Partners")]]){
          const names=(person[key]??[]).map(pk=>persons.get(pk)).filter(Boolean)
          if(names.length) add(line,"small",title+" · "+names.join(", ")).style.display="block"
        }
      }
      if(result.history) add(side,"strong",t("योगदान भएका समारोह","Ceremonies contributed to")+" · "+(id===a?result.history.left:result.history.right))
    }
    if(result.split) add(preview,"p",t("यी घर छुट्टिएका हुन्। छुट्टाछुट्टै राख्नुहोस्।","These households have a recorded split. Keep their codes separate."))
    if(result.bothCounted) add(preview,"p",t("दुवै घरको छुट्टै योगदान विवरण छ।","Both households have their own contribution profile."))
    if(!result.history) add(preview,"p",t("योगदानको तुलना उपलब्ध छैन। मालिकले अनलाइन सिङ्क गरी जाँच्नुहोस्।","Contribution comparison unavailable. Ask an owner to sync and check."))
    else if(result.history.overlap.length){
      add(preview,"p",t("दुवै घरले योगदान गरेका समारोह","Both households contributed to the same ceremony")+" · "+result.history.overlap.map(id=>"#"+id).join(", "))
      add(preview,"strong",t("दुवै रसिद जाँच्नुहोस्। यी भुक्तानी नमिलाउनुहोस्।","Check both receipts. Keep these payments separate."))
    } else add(preview,"p",t("एउटै समारोहमा दुवैको योगदान भेटिएन। नाता र मूल दर्ता जाँच्नुहोस्।","No shared contribution events in this copy. Verify relationships and the original register."))
    if(!result.split && !result.history?.overlap.length) approval(preview,b,a)
  }
  left.onchange=right.onchange=compare
  function comparePair(a,b){
    left.value=String(a)
    right.value=String(b)
    comparison.open=true
    compare()
    left.focus()
    comparison.scrollIntoView({block:"start"})
  }
  const tools=add(box,"div","","tools")
  const total=add(tools,"strong")
  total.setAttribute("aria-live","polite")
  let visible=[]
  const print=action(tools,t("सूची प्रिन्ट गर्नुहोस्","Print checklist"),()=>{
    const title=data.community+" · "+t("घरधुरी जाँच","Household verification")
    printSheet(visible,title,display(new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Kathmandu"}).format(new Date()))+" · "+stamp,labels,add,t,extra[issue.value])
  })
  const list=add(box,"div")
  function draw(){
    const q=digits(normalize(search.value))
    const scoped=rows.filter(row=>group.value==="all" || branchId(row)===group.value)
    for(const [key,{button,count}] of buttons){
      count.textContent=scoped.filter(row=>matchesIssue(row,key)).length.toLocaleString(t("ne-NP","en-NP"))
      button.setAttribute("aria-pressed",String(issue.value===key))
    }
    visible=scoped.filter(row=>{
      const {home,issues}=row
      if(!index.get(home.id)?.includes(q)) return false
      return issue.value==="all" || (issue.value==="flagged"?issues.size>0:issue.value==="clear"?!issues.size:matchesIssue(row,issue.value))
    })
    total.textContent=t("देखिएका घर","Showing")+" "+visible.length+" / "+rows.length
    print.disabled=!visible.length
    list.replaceChildren()
    if(!visible.length) add(list,"p",t("मिल्दो घर छैन।","No households match this filter."))
    for(const {home,issues,checks,duplicates,focus,participation,verifiers} of visible){
      const item=add(list,"article")
      add(item,"h3",home.code+" · "+home.representative)
      if(home.aliases?.length) add(item,"p",t("पुराना कोड","Merged codes")+" · "+home.aliases.join(", "))
      add(item,"small",t("सहभागिता","Participation")+" · "+states[participation])
      if(issues.size) add(item,"p",Array.from(issues,key=>labels[key]).join(" · "))
      for(const [kind,codes] of duplicates) add(item,"p",reasons[kind]+" → "+codes.join(", "))
      if(verifiers.length) add(item,"small",t("हस्तान्तरण","Handover")+" · "+verifiers.map(p=>p.name).join(" → "))
      const links=add(item,"div","","tools")
      for(const code of new Set([...duplicates.values()].flat())){
        const other=rows.find(row=>row.home.code===code)
        if(other) action(links,t("तुलना","Compare with")+" "+code,()=>comparePair(home.id,other.home.id))
      }
      const problems=checks.get(issue.value)??[]
      const affected=new Set()
      for(const {person,reason} of problems){
        if(!person) continue
        affected.add(person)
        add(item,"p",person.name+" · "+guidance[reason])
      }
      if(!affected.size && focus && !extra[issue.value]) affected.add(focus)
      for(const focus of affected) action(links,t("व्यक्ति हेर्नुहोस्","Review person")+" · "+focus.name,()=>pick(focus))
      if(checks.has("missingEmail")||checks.has("emailOff")||issues.has("contact")||issues.has("address")||issues.has("duplicate"))
        action(links,t("सम्पर्क हेर्नुहोस्","Review contact"),()=>openContact(home))
      if(data.manage_handover!==false && issues.has("handover") && Array.isArray(home.verifier_order))
        action(links,t("जिम्मेवारी तोक्नुहोस्","Review handover"),()=>openPlan(home))
    }
  }
  group.onchange=issue.onchange=search.oninput=draw
  box.ontoggle=()=>{if(box.open) draw()}
  box.open=location.hash==="#verification"
  return {rows,labels,open(key){
    group.value="all"
    issue.value=key
    search.value=""
    box.open=true
    draw()
    issue.focus()
    box.scrollIntoView()
  }}
}
