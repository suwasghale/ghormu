import { display } from "./sagun.js"

const nepalDay = stamp => new Intl.DateTimeFormat("sv-SE", {timeZone:"Asia/Kathmandu"}).format(new Date(stamp))

// The saved invitation list is authoritative. Never project today's profile onto past ceremonies.
export function participationRows(snapshot, events, byEvent, id, peer, pack) {
  const key = row => row.ceremony + "/" + row.family
  const history = new Map((snapshot.participation ?? []).map(row => [key(row), row]))
  const invites = new Map((snapshot.invitations ?? []).map(row => [key(row), row]))
  const day = nepalDay(snapshot.as_of)
  const rows = []
  for (const event of events) {
    const host = event.host === id
    if (peer && !host && event.host !== peer) continue
    // In a pair comparison check the other household when the selected one hosted.
    const family = host && peer ? peer : id
    const index = event.id + "/" + family
    const saved = history.get(index)
    const invite = invites.get(index)
    const invited = saved?.status === "invited" || !!invite || event.readiness?.expected?.includes(family)
    const confirmed = byEvent.get(event.id)?.some(row => row.family === family)
    const local = Number(pack?.eventId) === event.id ?
      pack.entries.find(row => row.family === family && row.state !== "synced") : null
    let state
    if (host && !peer) state = "host"
    else if (local?.state === "review") state = "review"
    else if (confirmed) state = "recorded"
    else if (local) state = "pending"
    else if (saved?.status === "optional" || saved?.status === "exempt") state = saved.status
    else if (!invited) continue
    else if (event.gift_cost != null) state = "closed"
    else state = event.date > day ? "upcoming" : "open"
    rows.push({event, family, state, saved, followup:invite?.followup})
  }
  return rows
}

export function representativeIndex(snapshot) {
  const index = new Map()
  function remember(id, name) {
    if (!id || !name) return
    if (!index.has(id)) index.set(id, new Set())
    index.get(id).add(name)
  }
  for (const change of snapshot.representatives ?? []) {
    remember(change.family, change.previous)
    remember(change.family, change.representative)
    remember(change.branch, change.branch_head)
  }
  for (const row of snapshot.participation ?? []) remember(row.family, row.representative)
  return index
}

export function participationPanel(root, snapshot, id, peer, rows, {t,add,name,kinds}) {
  const changes = (snapshot.representatives ?? []).filter(c => c.family === id || c.branch === id)
  const family = snapshot.families.find(f => f.id === id)
  const descendants = snapshot.families.filter(f => f.parent === id)
  if (changes.length || descendants.length || family.branch_name) {
    const tree = add(root,"details","","family-context")
    add(tree,"summary",t("घरको नाता र प्रतिनिधि","Household relationships and representatives"))
    add(tree,"p",[family.clan,family.branch_name,name(id)].filter(Boolean).join(" · "))
    for (const child of descendants) add(tree,"p",t("छुट्टिएको घर","Separated household")+" · "+name(child.id))
    for (const change of changes) {
      const date = change.effective_on ? display(change.effective_on) :
        t("दर्ता मिति","Recorded on")+" "+display(nepalDay(change.recorded_at))
      const text = change.branch === id ? t("छुट्टिएको मूल घर","Separated from")+" "+name(change.family)+" · "+change.branch_head :
        [change.previous === change.representative ? change.previous : change.previous+" → "+change.representative,
          change.branch ? t("नयाँ घर","New household")+" · "+name(change.branch) : ""].filter(Boolean).join(" · ")
      add(tree,"p",date+" · "+text)
    }
  }

  const labels = {
    host:t("आयोजक","Hosted"), recorded:t("योगदान दर्ता","Contribution recorded"),
    pending:t("सिङ्क बाँकी","Pending sync"), review:t("विवरण जाँच्नुहोस्","Local conflict"),
    open:t("खुला निमन्त्रणा, दर्ता छैन","Open invitation without entry"),
    upcoming:t("आगामी निमन्त्रणा","Upcoming invitation"),
    closed:t("समारोह सकियो, दर्ता छैन","Closed without entry"),
    exempt:t("छुट","Exempt"), optional:t("ऐच्छिक","Optional"),
  }
  const roles = {main:t("मूल घर","Main family"), cheli:t("चेली","Cheli"), bhanja:t("भान्जा","Bhanja"),
    bhanji:t("भान्जी","Bhanji"), son:t("छोरा","Next generation son"), daughter:t("छोरी","Next generation daughter")}
  const box = add(root,"details","","family-context")
  box.id = "participation"
  const count = key => rows.filter(r => r.state === key).length
  add(box,"summary",t("समारोह सहभागिता","Ceremony participation")+" · "+rows.length)
  add(box,"p",t("निमन्त्रणा वा योगदानको अभिलेख भएका समारोह मात्र। दर्ता नभएको रकम ऋण होइन।",
    "Only documented participation is shown. A missing entry is not a debt."))
  if (!snapshot.participation) add(box,"small",t("नयाँ विवरणका लागि सिङ्क गर्नुहोस्।","Sync to update this older copy."))
  if (!rows.length) return []
  const picker = add(add(box,"label",t("सहभागिता छान्नुहोस्","Filter participation")),"select","")
  picker.add(new Option(t("सबै अभिलेख","All records"),""))
  for (const [key, label] of Object.entries(labels)) {
    if (count(key)) picker.add(new Option(label+" ("+count(key)+")",key))
  }
  const list = add(box,"div","")
  function draw() {
    list.replaceChildren()
    for (const {event, family, state, saved, followup} of rows) {
      if (picker.value && state !== picker.value) continue
      const card = add(list,"article","")
      add(card,"strong",[display(event.date),kinds[event.kind],event.recipient,"#"+event.id].join(" · "))
      add(card,"p",t("आयोजक","Host")+" · "+name(event.host))
      const line = [peer ? name(family) : "",labels[state]]
      if (saved && saved.status !== state && ["optional","exempt"].includes(saved.status)) line.push(labels[saved.status])
      if (saved?.visit === "present") line.push(t("उपस्थित","Present"))
      if (saved?.visit === "absent") line.push(t("अनुपस्थित","Absent"))
      if (state === "open" && followup === "later") line.push(t("पछि सम्पर्क","Follow up later"))
      if (state === "open" && followup === "contacted") line.push(t("सम्पर्क भयो","Contacted"))
      add(card,"p",line.filter(Boolean).join(" · "))
      if (saved?.representative) add(card,"small",[t("सगुनको बेला","At Sagun"),roles[saved.role],saved.representative].filter(Boolean).join(" · "))
    }
  }
  picker.onchange = draw
  draw()
  // The statement excludes private notes, attendance, identity history and device-only entries.
  if (peer) return []
  return ["host","recorded","open","closed","upcoming","optional","exempt"].filter(count)
    .map(key => labels[key]+" · "+count(key))
}
