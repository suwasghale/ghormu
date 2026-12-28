import { earlierExchanges, eventChoices, inYear, printStatement, referenceLines, yearOptions } from "./exchange.js"
import { display } from "./sagun.js"
import { archive } from "./history.js"
import { derive, session } from "./device.js"
import { paise, receipt, itemText, itemTotals } from "./exports.js"

const english = new URLSearchParams(location.search).get("lang") === "en"
const t = (ne, en) => english ? en : ne
const el = id => document.getElementById(id)
const { api, identity } = session(t)
const base = "communities/my/households"
const slot = "households"
const status = message => { el("status").textContent = message }
const kinds = { marriage: t("विवाह", "Marriage"), chhewar: t("छेवर", "Chhewar"), gufa_basne: t("गुफा बस्ने", "Gufa Basne"), other: t("अन्य", "Other") }
const decisions = { pending: t("समीक्षामा", "Pending review"), approved: t("स्वीकृत", "Approved"), declined: t("अस्वीकृत", "Declined") }
const labels = {
  accessHint: t("आफ्नो परिवारको विवरण हेर्नुहोस्। निजी फोनमा अफलाइन प्रतिलिपि राख्न सक्नुहुन्छ।","Open your linked household records. On a private phone, you can save an encrypted copy for offline use."),
  totalsHint: t("रसिद छान्न रकममा थिच्नुहोस्।","Tap a total to filter receipts."),
  clear: t("हटाउनुहोस्","Clear"),
  settlementLabel:t("हस्तान्तरण","Handovers"),
  inviteLabel:t("निमन्त्रणा","Invitations"),
  title: t("मेरो परिवारको पासबुक","My household passbook"),
  historyLabel: t("समारोह योगदान","Ceremony history"),
  aidLabel: t("प्राप्त सहायता","Assistance received"),
  requestsLabel: t("सच्याउने अनुरोध","Correction requests"),
  back: t("पोर्टल", "Portal"), language: t("English", "नेपाली"),
  view: t("अनलाइन हेर्नुहोस्", "View online"),
  unlockLabel: t("गोप्य वाक्यांश", "Device passphrase"), open: t("सुरक्षित प्रति खोल्नुहोस्", "Unlock saved copy"),
  sync: t("अद्यावधिक गर्नुहोस्", "Refresh"), lock: t("बन्द गर्नुहोस्", "Lock"),
  houseLabel: t("मेरो परिवार", "My household"), find: t("परिवार, कोड वा व्यक्ति", "Family, code or person"),
  peerLabel: t("अर्को परिवार", "Other household"),
  eventLabel:t("समारोह छान्नुहोस्","Specific ceremony"), printStatement:t("पारिवारिक विवरण छाप्नुहोस्","Print family statement"),
  yearLabel: t("वर्ष", "Year"), kindLabel: t("समारोह", "Ceremony"),
  givenLabel: t("दिएको जम्मा", "Total given"), receivedLabel: t("पाएको जम्मा", "Total received"),
  saveLabel: t("अफलाइन हेर्न राख्नुहोस्", "Save for offline use"),
  newLabel: t("नयाँ गोप्य वाक्यांश (कम्तीमा १० अक्षर)", "New passphrase (at least 10 characters)"),
  warning: t("निजी उपकरणमा मात्र राख्नुहोस्। सबै जोडिएका घरको योगदान, प्राप्त सहायता र सच्याउने अनुरोध सुरक्षित हुन्छन्। पहुँच हटेपछि पनि अद्यावधिक नगरेसम्म हेर्न मिल्छ।","Use a private device. This saves invitations, contributions, assistance receipts and correction requests for all linked households. Offline copies remain readable until refreshed after access ends."),
  store: t("सुरक्षित गर्नुहोस्", "Save encrypted copy"), remove: t("फोनबाट हटाउनुहोस्", "Remove saved copy"),
}
document.documentElement.lang = t("ne","en")
document.title = labels.title + " · Ghormu"
for (const [id, text] of Object.entries(labels)) {
  if (id === "find") {
    el(id).placeholder = text
    el(id).setAttribute("aria-label",text)
  } else el(id).textContent = text
}
el("views").setAttribute("aria-label",labels.title)
function connection() {
  el("connection").textContent = navigator.onLine ? t("अनलाइन","Online") : t("अफलाइन","Offline")
  el("connection").classList.toggle("offline",!navigator.onLine)
}
connection()
window.addEventListener("online",connection)
window.addEventListener("offline",connection)
el("back").href = "/portal?lang=" + t("ne","en")
el("language").href = "?lang=" + t("en","ne")

let data, key, salt, busy = false, ready = false
const household = () => data.households.find(h => String(h.id) === el("house").value)
const money = value => "NPR " + (value / 100n).toLocaleString("en-IN") + "." + String(value % 100n).padStart(2, "0")
const name = family => family.code + " · " + family.representative
function add(parent, tag, text) {
  const node = document.createElement(tag)
  node.textContent = text
  parent.append(node)
  return node
}
function options(id, rows) {
  const select = el(id)
  const previous = select.value
  select.replaceChildren(...rows.map(([value, label]) => new Option(label, value)))
  if (rows.some(([value]) => String(value) === previous)) select.value = previous
}
const queued = () => data?.queue ?? []
const waiting = t("पठाउन बाँकी","Pending sync")
const conflict = t("विवरण फेरिएको वा बन्द भएको छ। जाँच्नुहोस्।","Check the latest entry. It changed, closed or already has a request.")
function panel(id) {
  for (const node of document.querySelectorAll(".views button")) {
    const section = node.getAttribute("aria-controls")
    node.setAttribute("aria-pressed", String(section === id))
    el(section).hidden = section !== id
  }
}
for (const node of document.querySelectorAll(".views button")) node.onclick = () => {
  panel(node.getAttribute("aria-controls"))
  el("views").scrollIntoView({block:"start"})
}

function assistance(account) {
  const area = el("assistance")
  area.replaceChildren()
  const link = add(area,"a",t("सहायता निवेदन हेर्नुहोस्","View assistance requests"))
  link.href = "./welfare.html?lang="+t("ne","en")
  const rows = account.assistance
  if (!rows) return add(area,"p",t("अनलाइन हुँदा अद्यावधिक गर्नुहोस्।","Refresh online to add assistance to this saved copy."))
  if (!rows.length) return add(area,"p",t("सहायता प्राप्त भएको छैन।","No assistance payments recorded."))
  const total = rows.reduce((sum,r) => r.reversed_on ? sum : sum+paise(r.amount),0n)
  add(area,"h2",labels.aidLabel+" · "+money(total))
  for (const row of rows) {
    const item = add(area,"article","")
    add(item,"strong",display(row.date)+" · "+money(paise(row.amount)))
    add(item,"p",row.reference)
    if (row.reversed_on) add(item,"small",t("उल्टाइएको मिति","Reversed on")+" · "+row.reversed_on)
  }
}

function corrections(account) {
  const area=el("requests")
  area.replaceChildren()
  const local=queued().filter(q=>!q.invitation && !q.settlement && q.link===account.id)
  for (const request of [...local,...account.requests]) {
    const entry=account.entries.find(r=>r.id===request.contribution)
    const item=add(area,"article","")
    add(item,"strong",request.decision ? decisions[request.decision] : waiting)
    if (entry) add(item,"p",display(entry.ceremony.date)+" · "+kinds[entry.ceremony.kind]+" · "+entry.ceremony.recipient)
    add(item,"p",request.contributor+" · "+money(paise(request.amount))+" · "+request.reason)
    if (request.created_at) add(item,"small",new Date(request.created_at).toLocaleString(t("ne-NP","en-GB"),{timeZone:"Asia/Kathmandu"})+" NPT")
    if (!request.decision) {
      if (request.blocked) add(item,"p",conflict)
      add(item,"button",t("स्थानीय अनुरोध हटाउनुहोस्","Discard local copy")).onclick = () => run(async ()=>{
        if (!confirm(t("उपकरणबाट मात्र हटाउने?","Discard this local copy? This cannot cancel an already submitted request."))) return
        await persist({...data,queue:queued().filter(q=>q.submission_id!==request.submission_id)})
        render()
        status("")
      })
    }
  }
  if (!area.children.length) add(area,"p",t("अनुरोध छैन।","No correction requests."))
  const help=add(area,"button",t("रसिदबाट सच्याउन अनुरोध गर्नुहोस्","Find a receipt to correct"))
  help.onclick=()=>{
    resetFilters()
    renderHistory()
    panel("history")
    el("find").focus()
    status(t("खुला समारोहको रसिदमा सच्याउन अनुरोध छान्नुहोस्।","Choose Request correction on an open ceremony receipt."))
  }
  el("requestsLabel").textContent=labels.requestsLabel+(local.length ? " ("+local.length+")" : "")
}

async function persist(next) {
  await archive("save",key,next,slot,salt)
  data=next
}
function send(link,id,{contributor,amount,reason,expected_revision,submission_id}) {
  return api(base+"/"+link+"/entries/"+id+"/requests",{contributor,amount,reason,expected_revision,submission_id})
}
function proposal(article, account, row) {
  if (queued().some(q=>q.link===account.id && q.contribution===row.id)) {
    add(article,"p",waiting)
    return
  }
  const last = account.requests.find(r => r.contribution === row.id)
  if (last) add(article, "p", decisions[last.decision] + " · " + last.contributor + " · NPR " + last.amount + " · " + last.reason)
  if (row.ceremony.closed || last?.decision === "pending") return
  const details = add(article, "details", "")
  add(details, "summary", t("सच्याउन अनुरोध गर्नुहोस्", "Request correction"))
  const form = add(details, "form", "")
  function field(label, value, attrs) {
    const input = add(add(form, "label", label), "input", "")
    return Object.assign(input, { required: true, value, ...attrs })
  }
  const who = field(t("रकम बुझाउने व्यक्ति", "Contributor"), row.contributor, { maxLength: 120 })
  const amount = field(t("सही रकम", "Correct amount (NPR)"), row.amount, { type: "number", step: "0.01", min: "0.01", max: "9999999999.99" })
  const reason = field(t("कारण", "Reason"), "", { maxLength: 500 })
  const feedback = add(form,"p",key ? t("इन्टरनेट नभए अनुरोध यहीँ सुरक्षित हुन्छ।","Offline requests stay encrypted on this device until sync.") : t("अफलाइनका लागि पहिले पासबुक सुरक्षित गर्नुहोस्।","Save the passbook first to request corrections offline."))
  let submission_id = crypto.randomUUID()
  form.oninput = () => { submission_id=crypto.randomUUID() }
  feedback.setAttribute("role", "status")
  add(form, "button", t("पठाउनुहोस्", "Send request")).type = "submit"
  form.onsubmit = event => {
    event.preventDefault()
    if (!who.value.trim() || !reason.value.trim() || (who.value.trim() === row.contributor && Number(amount.value) === Number(row.amount))) {
      feedback.textContent = t("नाम वा रकम सच्याएर कारण दिनुहोस्।", "Change the name or amount and give a reason.")
      return
    }
    run(async () => {
      const payload={submission_id,contributor:who.value.trim(),amount:amount.value,expected_revision:row.revision,reason:reason.value.trim()}
      if (key) {
        await persist({...data,queue:[...queued(),{...payload,link:account.id,contribution:row.id}]})
        render()
        status(waiting)
        if (navigator.onLine) await refresh()
        return
      }
      try {
        if (await identity() !== data.owner) throw Error()
        const request = await send(account.id,row.id,payload)
        account.requests.unshift(request)
        render()
      } catch {
        feedback.textContent = t("अनुरोध पुष्टि भएन। अनलाइन विवरण जाँच्नुहोस्।", "Request unconfirmed. Refresh online to check the entry.")
      }
    })
  }
}
function acknowledge({link,settlement,owner,name,received,finalized_at}) {
  return api(base+"/"+link+"/settlements/"+settlement+"/acknowledge",{owner,name,received,finalized_at})
}

function settlements(account) {
  const panel=el("settlements")
  panel.replaceChildren()
  const local=queued().filter(q=>q.link===account.id && q.settlement)
  el("settlementLabel").textContent=labels.settlementLabel+(local.length?" ("+local.length+")":"")
  for(const item of local) {
    const row=add(panel,"article","")
    add(row,"p",[item.title,item.name,item.blocked?t("हस्तान्तरण जाँच्नुहोस्","Review handover"):waiting].join(" · "))
    add(row,"button",t("स्थानीय पुष्टि हटाउनुहोस्","Discard local acknowledgement")).onclick=()=>run(async()=>{
      if(!confirm(t("यो फोनको पुष्टि हटाउने?","Discard this local acknowledgement?"))) return
      await persist({...data,queue:queued().filter(q=>q.submission_id!==item.submission_id)})
      show()
      status("")
    })
  }
  for(const event of account.settlements??[]){
    const row=add(panel,"article","")
    const title=event.recipient+" · "+event.day
    add(row,"strong",title)
    const entries=account.entries.filter(e=>e.ceremony.id===event.id)
    const total=entries.reduce((sum,e)=>sum+paise(e.amount),0n)
    add(row,"p",t("सङ्कलन","Collected")+" · "+money(total))
    add(row,"p",t("उपहार खर्च","Gift cost")+" · "+money(paise(event.gift_cost)))
    add(row,"h3",t("खुद हस्तान्तरण","Net handover")+" · "+money(total-paise(event.gift_cost)))
    const items=itemTotals(entries)
    if(items.length) add(row,"p",itemText(items))
    if(event.verifier_label) add(row,"p",t("जाँच गर्ने व्यक्ति","Verified by")+" · "+event.verifier_label)
    if(event.acknowledged_at) {
      add(row,"p",t("बुझिलिने व्यक्ति","Receipt confirmed by")+" · "+event.received_by_name+" · "+new Date(event.acknowledged_at).toLocaleString(t("ne-NP","en-GB"),{timeZone:"Asia/Kathmandu"})+" NPT")
      continue
    }
    if(local.some(q=>q.settlement===event.id)) continue
    const form=add(row,"form","")
    const person=add(add(form,"label",t("बुझिलिनेको नाम","Receiver name")),"input","")
    person.maxLength=120
    person.required=true
    add(form,"button",t("प्राप्ति पुष्टि गर्नुहोस्","Confirm receipt")).type="submit"
    form.onsubmit=e=>{
      e.preventDefault()
      const name=person.value.trim()
      if(!name || !confirm(title+" · "+name+"\n"+money(total-paise(event.gift_cost))+" · "+itemText(items)+"\n"+
        t("उल्लेखित रकम र सामग्री परिवारले प्राप्त गरेको पुष्टि गर्नुहुन्छ? यो परिवर्तन गर्न सकिँदैन।","Has your household received the listed cash and goods? This confirmation is permanent."))) return
      run(async()=>{
        const edit={link:account.id,settlement:event.id,title,name,received:true,owner:data.owner,submission_id:crypto.randomUUID(),finalized_at:event.finalized_at}
        if(key) {
          await persist({...data,queue:[...queued(),edit]})
          show()
          status(waiting)
          if(navigator.onLine) await refresh()
        } else {
          if(await identity()!==data.owner) throw Error()
          Object.assign(event,await acknowledge(edit))
          render()
          status(t("प्राप्ति पुष्टि भयो।","Receipt confirmed."))
        }
      })
    }
  }
  if(!panel.children.length) add(panel,"p",t("हस्तान्तरण विवरण छैन।","No finalized handovers for this household."))
}

function invitations(account) {
  const panel=el("invites")
  panel.replaceChildren()
  const local=queued().filter(q=>q.link===account.id && q.invitation)
  el("inviteLabel").textContent=labels.inviteLabel+(local.length?" ("+local.length+")":"")
  const options={acknowledged:t("निमन्त्रणा पाएँ","Acknowledged"),attending:t("आउने","Attending"),absent:t("आउन नसक्ने","Absent"),undecided:t("अनिश्चित","Undecided")}
  for(const q of local) {
    const row=add(panel,"article","")
    add(row,"p",[q.title,options[q.answer],q.representative,q.blocked?t("जवाफ परिवर्तन भयो वा समारोह बन्द भयो।","Reply changed or ceremony closed."):waiting].filter(Boolean).join(" · "))
    add(row,"button",t("स्थानीय जवाफ हटाउनुहोस्","Discard local reply")).onclick=()=>run(async()=>{
      if(!confirm(t("यो फोनको जवाफ हटाउने?","Discard this device reply?"))) return
      await persist({...data,queue:queued().filter(item=>item.submission_id!==q.submission_id)})
      show()
      status("")
    })
  }
  for(const i of account.invitations??[]) {
    const row=add(panel,"article","")
    const title=i.recipient+" · "+kinds[i.kind]+" · "+i.day
    add(row,"strong",title)
    add(row,"p",[name(i.host),i.venue,i.starts_at.slice(0,5)+" NPT"].join(" · "))
    if(i.date) {
      const history=add(row,"details","")
      add(history,"summary",t("आयोजकसँगको अघिल्लो लेनदेन","Previous exchanges with host"))
      const events=account.entries.map(r=>({...r.ceremony,host:r.ceremony.host.id}))
      const entries=account.entries.map(r=>({...r,ceremony:r.ceremony.id,family:r.family.id}))
      const earlier=earlierExchanges(events,entries,account.family.id,i.host.id,i.date)
      for(const line of referenceLines(t,kinds,earlier)) add(history,"p",line)
    }
    if(i.reply) add(row,"p",[t("जवाफ","Reply"),options[i.reply.answer],i.reply.representative].filter(Boolean).join(" · "))
    if(local.some(q=>q.invitation===i.id)) continue
    const form=add(row,"form","")
    const answer=add(add(form,"label",t("निमन्त्रणाको जवाफ","Invitation reply")),"select","")
    for(const [key,text] of Object.entries(options)) answer.add(new Option(text,key))
    answer.value=i.reply?.answer??"acknowledged"
    const person=add(add(form,"label",t("आउने प्रतिनिधि","Expected representative")),"input","")
    person.maxLength=120
    person.value=i.reply?.representative??""
    answer.onchange=()=>{person.parentElement.hidden=answer.value!=="attending"}
    answer.onchange()
    add(form,"button",t("जवाफ सेभ गर्नुहोस्","Save reply")).type="submit"
    form.onsubmit=e=>{
      e.preventDefault()
      run(async()=>{
        const edit={owner:data.owner,notice:i.notice,invitation:i.id,submission_id:crypto.randomUUID(),
          section:"reply",revision:i.reply?.revision??0,answer:answer.value,representative:answer.value==="attending"?person.value.trim():""}
        if(key) {
          await persist({...data,queue:[...queued(),{...edit,link:account.id,title}]})
          show()
          status(waiting)
          if(navigator.onLine) await refresh()
        } else {
          if(await identity()!==data.owner) throw Error()
          i.reply=await api(base+"/"+account.id+"/reply",edit)
          render()
          status(t("जवाफ सेभ भयो।","Reply saved."))
        }
      })
    }
  }
  if(!panel.children.length) add(panel,"p",t("आगामी निमन्त्रणा छैन।","No upcoming invitations."))
}

let direction = ""
// Reuse forms during local searches so hiding a receipt never erases a draft.
// Drop the entire cache on refreshed data, account changes or access removal.
const cards = new Map()
const filterIds = ["peer","year","kind","event"]
const normalize = text => text.normalize("NFC").toLowerCase()
  .replace(/[०-९]/g, n => String(n.charCodeAt(0) - 2406)).replace(/[\s–—-]/g,"")
function render() {
  cards.clear()
  const account = household()
  settlements(account)
  invitations(account)
  assistance(account)
  corrections(account)
  renderHistory()
}
function renderHistory() {
  const account = household()
  const raw = el("find").value.trim()
  const query = normalize(raw)
  const count = filterIds.filter(id=>el(id).value).length
  el("filtersLabel").textContent = t("थप फिल्टर","More filters") + (count ? " ("+count+")" : "")
  el("clear").hidden = !count && !raw && !direction
  el("sent").setAttribute("aria-pressed",String(direction==="sent"))
  el("incoming").setAttribute("aria-pressed",String(direction==="incoming"))
  const year = el("year").value
  const kind = el("kind").value
  const list = el("entries")
  list.replaceChildren()
  const rows=[]
  let given = 0n, received = 0n
  for (const row of account.entries) {
    const c = row.ceremony
    const sent = row.family.id === account.family.id
    const peer = sent ? c.host : row.family
    if (el("peer").value && String(peer.id) !== el("peer").value) continue
    const text = [name(peer), c.recipient, row.contributor].filter(Boolean).map(normalize)
    if (!text.some(value=>value.includes(query)) || !inYear(c.date,year) || (kind && kind !== c.kind)) continue
    if (el("event").value && String(c.id)!==el("event").value) continue
    if(row.family.id===c.host.id) continue
    if (sent) given += paise(row.amount)
    else received += paise(row.amount)
    if (direction && (direction==="sent") !== sent) continue
    rows.push({...row,peer:name(peer),event:c,sent})
    if (cards.has(row.id)) {
      list.append(cards.get(row.id))
      continue
    }
    const article = add(list, "article", "")
    cards.set(row.id,article)
    add(article, "small", display(c.date) + " · " + kinds[c.kind] + " · " + c.recipient)
    add(article, "h2", (sent ? t("दिएको", "Given") : t("पाएको", "Received")) + " · " + money(paise(row.amount)))
    if(row.items?.length) add(article,"p",itemText(row.items))
    add(article, "p", name(peer) + " · " + row.contributor)
    const actions=add(article,"div","")
    actions.className="entry-actions"
    add(actions, "button", t("रसिद", "Receipt")).onclick = () =>
      receipt(t, account.community, { ...c, host: c.host.id }, { ...row, family: row.family.id }, [row.family, c.host])
    proposal(actions, account, row)
  }
  if (!list.children.length) add(list, "p", t("कुनै विवरण भेटिएन।", "No matching contributions."))
  const side = direction==="sent" ? t("दिएको","Given") : direction==="incoming" ? t("पाएको","Received") : t("सबै","All")
  el("resultCount").textContent = side + " · " + rows.length + " " + t("रसिद",rows.length===1?"receipt":"receipts")
  const summary=el("goodsSummary")
  summary.replaceChildren()
  for(const sent of [true,false]) {
    const items=itemTotals(rows.filter(r=>r.sent===sent))
    if(items.length) add(summary,"p",(sent?t("दिएको जिन्सी","Goods given"):t("पाएको जिन्सी","Goods received"))+" · "+itemText(items))
  }
  const statement=el("printStatement")
  statement.hidden=!rows.length
  statement.onclick=()=>{
    const selected=["peer","year","kind","event"].map(key=>el(key).selectedOptions[0].text)
    printStatement(t,account.community+" · "+name(account.family),[...selected,raw,side].filter(Boolean).join(" · "),el("stamp").textContent,rows,kinds)
  }
  el("given").textContent = money(given)
  el("received").textContent = money(received)
}
function filters() {
  const account = household()
  const peers = new Map()
  for (const entry of account.entries) {
    const peer = entry.family.id === account.family.id ? entry.ceremony.host : entry.family
    peers.set(peer.id, name(peer))
  }
  options("peer", [["", t("सबै परिवार", "All households")], ...[...peers].sort((a,b) => a[1].localeCompare(b[1]))])
  const events=account.entries.map(r=>r.ceremony)
  options("year", [["", t("सबै वर्ष", "All years")], ...yearOptions(events)])
  options("event",[["",t("सबै समारोह","All ceremonies")],...eventChoices(events,kinds)])
  options("kind", [["", t("सबै समारोह", "All ceremonies")], ...Object.entries(kinds)])
  render()
}
function show() {
  document.getElementById("gh-receipt")?.close()
  el("gate").hidden = !!data?.households.length
  el("desk").hidden = !el("gate").hidden
  el("unlock").hidden = !salt
  if (el("desk").hidden) {
    cards.clear()
    direction = ""
    el("resultCount").textContent = el("stamp").textContent = ""
    for (const id of ["inviteLabel","settlementLabel","requestsLabel"]) el(id).textContent=labels[id]
    el("year").replaceChildren()
    el("kind").replaceChildren()
    el("filtersLabel").textContent=""
    el("entries").replaceChildren()
    el("event").replaceChildren()
    el("goodsSummary").replaceChildren()
    el("printStatement").onclick=null
    document.getElementById("exchangePrint")?.remove()
    el("requests").replaceChildren()
    el("assistance").replaceChildren()
    el("invites").replaceChildren()
    el("settlements").replaceChildren()
    panel("history")
    el("house").replaceChildren()
    el("peer").replaceChildren()
    el("find").value = ""
    el("given").textContent = el("received").textContent = ""
    if (data) status(t("परिवारको पहुँचका लागि समुदायका प्रशासकलाई सम्पर्क गर्नुहोस्।", "Ask your community administrator to link your household."))
    return
  }
  el("download").hidden = !ready || !!salt
  if (salt) el("download").open=false
  el("remove").hidden = !key
  el("remove").disabled = !!queued().length
  el("stamp").textContent = t("पछिल्लो विवरण", "Last updated") + " · " + new Date(data.as_of).toLocaleString(t("ne-NP","en-GB"), { timeZone:"Asia/Kathmandu" }) + " NPT"
  const prior = el("house").value
  options("house", data.households.map(h => [h.id, h.community + " · " + name(h.family)]))
  if (el("house").value!==prior) resetFilters()
  filters()
}
async function refresh() {
  const owner = await identity()
  if (data && data.owner !== owner) throw Error()
  const latest = await api(base)
  if (latest.owner !== owner) throw Error()
  if (!key) {
    data = latest
    show()
    if (data.households.length) status("")
    return
  }
  if (!latest.households.length) {
    data = latest
    show()
    await archive("remove",key,null,slot)
    key = salt = undefined
    show()
    return
  }
  // Reconcile the server copy first. Never send a correction for revoked
  // access, or apply an old proposal to an entry that has since changed.
  const byLink = new Map(latest.households.map(h=>[h.id,h]))
  latest.queue = queued().filter(item => {
    const account = byLink.get(item.link)
    if(item.settlement) {
      const event=account?.settlements?.find(s=>s.id===item.settlement)
      return account && !event?.acknowledged_at
    }
    if(item.invitation) {
      const invite=account?.invitations?.find(i=>i.id===item.invitation)
      return account && invite?.reply?.submission_id!==item.submission_id
    }
    return account && !account.requests.some(r=>r.submission_id===item.submission_id)
  })
  await persist(latest)
  show()
  if (!latest.queue.length) return status("")
  for (const item of latest.queue) {
    const account=byLink.get(item.link)
    if(item.settlement) {
      const event=account.settlements?.find(s=>s.id===item.settlement)
      if(!event || event.finalized_at!==item.finalized_at){
        item.blocked=true
        continue
      }
      try {
        Object.assign(event,await acknowledge(item))
        data.queue=data.queue.filter(q=>q.submission_id!==item.submission_id)
      } catch(error) {
        if(error.status===400 || error.status===404) item.blocked=true
        else break
      }
      continue
    }
    if(item.invitation) {
      const invite=account.invitations?.find(i=>i.id===item.invitation)
      if(!invite || (invite.reply?.revision??0)!==item.revision){
        item.blocked=true
        continue
      }
      try {
        const {owner,notice,invitation,submission_id,section,revision,answer,representative}=item
        invite.reply=await api(base+"/"+item.link+"/reply",{owner,notice,invitation,submission_id,section,revision,answer,representative})
        data.queue=data.queue.filter(q=>q.submission_id!==item.submission_id)
      } catch(error) {
        if(error.status===400 || error.status===404) item.blocked=true
        else break
      }
      continue
    }
    const row=account.entries.find(r=>r.id===item.contribution)
    if (!row || row.ceremony.closed || row.revision!==item.expected_revision ||
        account.requests.some(r=>r.contribution===item.contribution && r.decision==="pending")) {
      item.blocked=true
      continue
    }
    try {
      const result=await send(item.link,item.contribution,item)
      if (result.submission_id!==item.submission_id) throw Error()
      account.requests.unshift(result)
      data.queue=data.queue.filter(q=>q.submission_id!==item.submission_id)
    } catch (error) {
      if (error.status===400 || error.status===404) item.blocked=true
      else break
    }
  }
  await persist(data)
  show()
  if(queued().some(q=>q.invitation && q.blocked)) return status(t("निमन्त्रणा जाँच्नुहोस्।","Review the pending invitation reply."))
  status(queued().some(q=>q.blocked) ? conflict : queued().length ? waiting : "")
}
async function run(task) {
  if (busy) return
  busy = true
  document.querySelector("main").inert = true
  try { await task() }
  catch {
    status(t("अद्यावधिक भएन। इन्टरनेट, खाता वा फोनको भण्डारण जाँच्नुहोस्।", "Update failed. Check your connection, account and device storage."))
  } finally {
    busy = false
    document.querySelector("main").inert = false
  }
}
function resetFilters() {
  direction = ""
  el("advanced").open = false
  for (const id of ["find",...filterIds]) el(id).value = ""
}
el("house").onchange = () => {
  resetFilters()
  filters()
}
el("clear").onclick = () => {
  resetFilters()
  renderHistory()
  el("find").focus()
}
for (const id of ["sent","incoming"]) el(id).onclick = () => {
  direction = direction===id ? "" : id
  renderHistory()
}
el("find").oninput = renderHistory
for (const id of filterIds) el(id).onchange = renderHistory
el("view").onclick = el("sync").onclick = () => run(refresh)
el("unlock").onsubmit = event => {
  event.preventDefault()
  run(async () => {
    const candidate = await derive(el("pass").value, salt)
    el("pass").value = ""
    try {
      const saved = await archive("load", candidate, null, slot)
      if (!saved) throw Error()
      data = saved
      key = candidate
    } catch { return status(t("गोप्य वाक्यांश वा प्रति जाँच्नुहोस्।", "Check the passphrase or saved copy.")) }
    status(t("सुरक्षित प्रति", "Saved copy"))
    show()
    if (navigator.onLine) await refresh()
  })
}
el("save").onsubmit = event => {
  event.preventDefault()
  run(async () => {
    const nextSalt = crypto.getRandomValues(new Uint8Array(16))
    const nextKey = await derive(el("newPass").value, nextSalt)
    el("newPass").value = ""
    await archive("save", nextKey, data, slot, nextSalt)
    key = nextKey
    salt = nextSalt
    show()
    status(t("अफलाइन प्रति सुरक्षित भयो।", "Saved for offline use."))
  })
}
el("remove").onclick = () => run(async () => {
  if (queued().length) return status(waiting)
  if (!confirm(t("फोनबाट प्रति हटाउने?", "Remove this device copy?"))) return
  await archive("remove", key, null, slot)
  location.reload()
})
el("lock").onclick = () => location.reload()
window.addEventListener("online", () => {
  if (data && ![...cards.values()].some(card=>card.querySelector("details[open]"))) run(refresh)
})
let hiddenAt
document.addEventListener("visibilitychange", () => {
  if (document.hidden) hiddenAt = Date.now()
  else if (data && Date.now() - hiddenAt > 60000) location.reload()
})
window.addEventListener("pageshow", event => { if (event.persisted) location.reload() })

async function start() {
  try {
    let registration = await navigator.serviceWorker.getRegistration(location.href)
    if (!registration?.active || new URL(registration.scope).pathname !== "/recorder/" || !(await caches.match("/recorder/family.html"))) {
      registration = await navigator.serviceWorker.register("./worker.js")
      // The site-wide worker may already be ready while this shell is installing.
      const worker = registration.installing ?? registration.waiting
      if (worker) await new Promise(resolve => {
        const check = () => {
          if (["activated", "redundant"].includes(worker.state)) resolve()
        }
        worker.addEventListener("statechange", check)
        check()
      })
    }
    ready = !!(await caches.match("/recorder/family.html"))
  } catch { /* Existing encrypted copies remain usable without updates. */ }
  try { salt = await archive("salt", null, null, slot) }
  catch { ready = false }
  show()
}
if (navigator.locks) navigator.locks.request("household-passbook", {ifAvailable:true},async lock=>{
  if (!lock) return status(t("अर्को पासबुक ट्याब बन्द गरी फेरि खोल्नुहोस्।","Close the other passbook tab and reload."))
  await start()
  await new Promise(resolve=>window.addEventListener("pagehide",resolve,{once:true}))
})
else start()
