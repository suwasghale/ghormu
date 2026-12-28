// Mirror active_households in invitations.py. Never count two roles for one home.
const waves = { bhanja: 1, bhanji: 1, son: 1, cheli: 2, main: 3 }
const areas = ["ghormu", "bramrang", "arukharka", "other", "missing"]

export function activeRoles(people) {
  const active = new Map()
  for (const person of people) {
    if (person.deceased_on || person.participation !== "independent") continue
    const role = person.continued_role || person.role
    if (!Object.hasOwn(waves, role)) continue
    const previous = active.get(person.family)
    if (!previous || waves[role] < waves[previous]) active.set(person.family, role)
  }
  return active
}

export function invitationPlan(people, contacts, host) {
  const active = activeRoles(people)
  active.delete(host)
  const preferences = new Map(contacts.map(c => [c.family, c]))
  const batches = [[], [], []]
  const skipped = []
  for (const [family, role] of active) {
    const contact = preferences.get(family)
    if (contact?.channel === "email" && contact.email?.trim()) {
      batches[waves[role] - 1].push(family)
    } else {
      skipped.push({ family, reason: !contact ? "missing" : contact.channel === "email" ? "address" : "preference" })
    }
  }
  return { batches, skipped, total: active.size }
}

export function launchSummary(rows, people, contacts) {
  const active = activeRoles(people)
  const counts = { main: 0, cheli: 0, bhanja: 0, bhanji: 0, son: 0 }
  const places = new Map(contacts.map(c => [c.family, c.residence]))
  const groups = Object.fromEntries(areas.map(area => [area, { clear: 0, total: 0 }]))
  let invited = 0, clear = 0
  for (const { home, issues } of rows) {
    const role = active.get(home.id)
    if (role) {
      counts[role]++
      invited++
    }
    const place = places.get(home.id)
    const group = groups[areas.includes(place) ? place : "missing"]
    group.total++
    if (!issues.size) {
      group.clear++
      clear++
    }
  }
  return { counts, groups, invited, clear }
}

function action(parent, add, label, click) {
  const button = add(parent, "button", label)
  button.type = "button"
  button.onclick = click
}

const checks=[
  ["branch"],
  ["representative","profile","lineage","eligibility","conflict","duplicate"],
  ["address","contact"],
  ["handover"]
]

export function setupProgress(data,rows){
  const pending=Number(!!data.pending)+(data.queue?.length??0)+(data.contactQueue?.length??0)+(data.attendanceQueue?.length??0)
  const stages=checks.map(keys=>{
    const flagged=rows.filter(row=>keys.some(key=>row.issues.has(key))).length
    const counts=keys.map(key=>[key,rows.filter(row=>row.issues.has(key)).length]).filter(([,n])=>n)
    return {clear:rows.length-flagged,counts}
  })
  const first=stages.flatMap(stage=>stage.counts)[0]?.[0]
  const next=pending?"sync":!data.branches.length?"branches":!rows.length?"register-home":first??"practice"
  return {pending,stages,next}
}

export function launch(root,data,review,ui){
  const {add,t,slug,roles,when}=ui
  const box=add(root,"details")
  root.querySelector("h2").after(box)
  box.id="launch"
  box.open=location.hash==="#launch"
  add(box,"summary",t("प्रशासकको सुरुवाती तयारी","Administrator setup guide"))
  const {rows,labels}=review
  const {counts,groups,invited,clear}=launchSummary(rows,data.people,data.contacts)
  const {pending,stages,next}=setupProgress(data,rows)
  const ghale=slug==="ghale"
  const top=add(box,"div","","setup-overview")
  add(top,"small",t("पछिल्लो सिंक","Last synced")+" · "+when(data.as_of))
  const metrics=add(top,"div","","setup-metrics")
  function metric(label,value){
    const cell=add(metrics,"div")
    add(cell,"strong",String(value))
    add(cell,"span",label)
  }
  metric(t("मूल परिवार","Main households"),counts.main+(ghale?" / 28":""))
  metric(t("दर्ता भएका घर","Registered households"),rows.length+(ghale?" / 110":""))
  if(ghale) add(top,"small",t("२८ मूल घर ११० भित्रै पर्छन्। यी अनुमान हुन्।","The 28 main households are included in the estimate of 110. These counts can change."))
  if(pending) add(top,"p",t("सिंक हुन बाँकी परिवर्तन गनिएका छैनन्।","Pending changes excluded.")+" · "+pending)

  function jump(id){
    let target=document.getElementById(id)
    if(!target) return
    if(target.tagName==="DETAILS") target.open=true
    if(id==="branches" && !data.branches.length && document.getElementById("create-branch")){
      target=document.getElementById("create-branch")
      target.open=true
    }
    const focus=target.querySelector("summary")??target
    focus.focus({preventScroll:true})
    target.scrollIntoView({block:"start"})
  }
  const nextLabels={
    sync:t("सिंक बटनमा जानुहोस्","Go to sync"),
    branches:navigator.onLine?t("पहिलो वंश शाखा थप्नुहोस्","Add the first branch"):t("पहिलो शाखाका लागि अनलाइन जानुहोस्","Connect to add the first branch"),
    "register-home":t("पहिलो घर दर्ता गर्नुहोस्","Register the first household"),
    practice:t("अभ्यास गर्नुहोस्","Try the practice ceremony")
  }
  const suggestion=add(top,"button")
  suggestion.type="button"
  suggestion.textContent=t("अब","Next")+" · "+(nextLabels[next]??labels[next])
  suggestion.disabled=next==="branches" && !navigator.onLine
  suggestion.onclick=()=>{
    if(!nextLabels[next]) return review.open(next)
    const targets={sync:"setup-sync",practice:"setup-practice"}
    jump(targets[next]??next)
  }
  if(rows.length) add(box,"p",clear+" / "+rows.length+" "+t("घरमा समस्या देखिएन","households with no flags"),"setup-progress")
  const names=[t("घोर्मु","Ghormu"),t("ब्राम्राङ","Bramrang"),t("आरुखर्क","Arukharka"),t("अन्य","Others"),t("ठेगाना छैन","Unknown residence")]
  function step(index,title,description){
    const section=add(box,"section","","setup-step")
    add(section,"h3",(index+1)+". "+title)
    if(rows.length) add(section,"small",stages[index].clear+" / "+rows.length+" "+t("घरमा यो समस्या छैन","households without these flags"))
    add(section,"p",description)
    const tools=add(section,"div","","tools")
    for(const [key,count] of stages[index].counts)
      action(tools,add,labels[key]+" ("+count+")",()=>review.open(key))
    return section
  }
  const first=step(0,t("शाखा र घर","Branches and households"),
    t("पहिले अनलाइन वंश शाखा बनाउनुहोस्। सँगै योगदान गर्ने घरको एउटै कोड हुन्छ।","Create branches online first. Give one code to everyone contributing together."))
  add(first,"p",t("शाखा","Branches")+" · "+data.branches.length)
  const links=add(first,"div","","tools")
  action(links,add,t("शाखा खोल्नुहोस्","Manage branches"),()=>jump("branches"))
  if(data.branches.length){
    action(links,add,t("एक घर थप्नुहोस्","Add one household"),()=>jump("register-home"))
    action(links,add,t("सूचीबाट थप्नुहोस्","Household import"),()=>jump("onboarding"))
  }
  const kin=step(1,t("नाता र योगदान","Relationships and eligibility"),
    t("पहिले चेली दर्ता गर्नुहोस्। विवाह गरी छुट्टै बसेका भान्जाभान्जीलाई आमासँग जोड्नुहोस्।","Register Cheli before linking their children. Bhanja and Bhanji contribute separately once married and living apart from their parents."))
  add(kin,"small",t("आयोजक घटाउनुअघि स्वतन्त्र घर","Independent households before excluding a host")+" · "+invited)
  const breakdown=add(kin,"details")
  add(breakdown,"summary",t("नाता अनुसार घर","Households by role"))
  for(const [role,count] of Object.entries(counts)) add(breakdown,"div",roles[role]+" · "+count)
  if(rows.length) action(kin,add,t("परिवार हेर्नुहोस्","Browse household profiles"),()=>jump("profiles"))

  const contact=step(2,t("ठेगाना र इमेल","Residence and email"),
    t("इमेल रोजेका स्वतन्त्र घर मात्र गनिएका छन्। सगुन पुष्टि हुँदा आयोजक हट्छ।","Only independent households that chose email are counted here. The host is excluded at Sagun confirmation."))
  const {skipped,total}=invitationPlan(data.people,data.contacts,null)
  add(contact,"strong",t("इमेल रोजेका घर","Email enabled")+" · "+(total-skipped.length)+" / "+total)
  if(skipped.length){
    const missing=skipped.filter(row=>row.reason!=="preference").length
    add(contact,"p",t("इमेल ठेगाना छैन","Missing email address")+" · "+missing+" · "+t("अन्य माध्यम रोजेका","Other contact method")+" · "+(skipped.length-missing))
  }
  if(rows.length) action(contact,add,t("सम्पर्क जाँच्नुहोस्","Review contacts"),()=>jump("contacts"))
  const area=add(contact,"details")
  add(area,"summary",t("क्षेत्र अनुसार समस्या नभएका घर","Households without flags by area"))
  areas.forEach((key,i)=>add(area,"div",names[i]+" · "+groups[key].clear+" / "+groups[key].total))
  step(3,t("हस्तान्तरण","Handover"),
    t("हरेक आयोजकको लागि योग्य व्यक्तिको प्राथमिकता जाँच्नुहोस्। पहिलो व्यक्ति नभए अर्को योग्य व्यक्तिले गर्न सक्छ।","Check the verifier list for each host. Priority guides the choice. Another listed verifier can hand over if needed."))
  const demo=add(box,"section","","setup-step")
  demo.id="setup-practice"
  demo.tabIndex=-1
  add(demo,"h3",t("५. समारोह अभ्यास","5. Practice ceremony"))
  add(demo,"p",t("अभ्यासको विवरण सुरक्षित हुँदैन। इमेल जाँदैन।","Use the demo households below. Nothing is saved or emailed. Refreshing or syncing clears the exercise."))
  practice(add(demo,"article"),ui)
  const finish=add(box,"section","","setup-step")
  add(finish,"h3",t("६. पहिलो समारोहअघि","6. Before the first ceremony"))
  add(finish,"p",t("सगुन प्राप्त भएपछि मात्र पुष्टि गर्नुहोस्। प्रत्येक फोनमा समारोह डाउनलोड गरी इन्टरनेट बिना खोल्न जाँच्नुहोस्।","Confirm only after receiving Sagun. Download the ceremony on each recording phone and test unlocking it offline."))
  if(data.sagun && rows.length) action(finish,add,t("सगुनको विवरण खोल्नुहोस्","Open Sagun register"),()=>jump("sagun"))
}

// Deliberately receives no registry, persistence or API handles.
function practice(panel, { add, field, t, roles }) {
  function reset() {
    panel.replaceChildren()
    add(panel, "p", t("नमुना घर A आयोजक हो। बाँकी तीन घरले योगदान दिन्छन्।", "Demo A is hosting. The other three households contribute."))
    action(panel, add, t("नमुना सगुन पक्का गर्नुहोस्", "Confirm practice Sagun"), start)
  }

  function start() {
    panel.replaceChildren()
    add(panel, "p", t("सूचना क्रम", "Invitation order") + " · B " + roles.bhanji + " → C " + roles.cheli + " → D " + roles.main)
    const form = add(panel, "form")
    form.autocomplete = "off"
    const entries = ["B", "C", "D"].map(code => {
      const group = add(form, "div", "", "filters")
      const cash = field(group, t("नमुना रकम रु ", "Demo cash NPR ") + code, "number", 9, false)
      cash.min = "0"
      cash.max = "999999999"
      const goods = field(group, t("नमुना जिन्सी ", "Demo goods ") + code, "text", 80, false)
      return { code, cash, goods }
    })
    const message = add(form, "p")
    message.setAttribute("aria-live", "polite")
    add(form, "button", t("नमुना सिङ्क", "Simulate sync")).type = "submit"
    form.onsubmit = event => {
      event.preventDefault()
      const missing = entries.find(({ cash, goods }) => !Number(cash.value) && !goods.value.trim())
      if (missing) {
        message.textContent = t("रकम वा जिन्सी भर्नुहोस् · ", "Enter cash or goods for demo ") + missing.code
        missing.cash.focus()
        return
      }
      const total = entries.reduce((sum, entry) => sum + Number(entry.cash.value), 0)
      form.replaceChildren()
      for (const { code, cash, goods } of entries)
        add(form, "div", [code, "NPR " + Number(cash.value), goods.value.trim()].filter(Boolean).join(" · "))
      add(form, "p", t("नमुना जम्मा · ३ घर", "Simulated total · 3 households") + " · NPR " + total)
      action(form, add, t("जाँचेर नमुना हस्तान्तरण गर्नुहोस्", "Verify and finish practice handover"), () => {
        form.replaceChildren()
        add(form, "p", t("अभ्यास पूरा भयो। वास्तविक खातामा केही थपिएको छैन।", "Practice complete. The real ledger is unchanged."))
      })
    }
    action(panel, add, t("अभ्यास फेरि सुरु गर्नुहोस्", "Reset practice"), reset)
  }
  reset()
}
