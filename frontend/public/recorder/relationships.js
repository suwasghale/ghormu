// Follow recorded parent links up to a great-grandparent, then down the
// other lines. A partner or a verifier never becomes an inferred parent.
export function relativeHomes(nodes, families, personId) {
  const person = nodes.get(personId)
  if (!person) return []
  const paths = new Map([[personId, [personId]]])
  let ancestors = [[personId]]
  for (let up = 0; up <= 3 && ancestors.length; up++) {
    const higher = []
    for (const path of ancestors) {
      const top = nodes.get(path.at(-1))
      for (const id of top.parents) {
        if (nodes.has(id) && !path.includes(id)) higher.push([...path,id])
      }
      let level = [path]
      // Include siblings, aunts, great-aunts and two generations below each.
      for (let down = 0; down <= 3 && level.length; down++) {
        const next = []
        for (const route of level) {
          const id = route.at(-1)
          if (!paths.has(id) || paths.get(id).length > route.length) paths.set(id,route)
          if (down===3) continue
          for (const child of nodes.get(id).children) {
            if (nodes.has(child) && !route.includes(child)) next.push([...route,child])
          }
        }
        level = next
      }
    }
    ancestors = higher
  }
  for (const id of person.partners) if (nodes.has(id)) paths.set(id,[personId,id])
  const byHome = new Map()
  for (const p of nodes.values()) {
    if (!byHome.has(p.family)) byHome.set(p.family,[])
    byHome.get(p.family).push(p)
  }
  const result = []
  for (const home of families) {
    const members = byHome.get(home.id) ?? []
    const links = members.filter(p => paths.has(p.id)).map(p => ({
      person:p, route:paths.get(p.id).map(id => nodes.get(id)),
    }))
    if (!links.length && home.id !== person.family) continue
    const independent = members.some(p => !p.deceased_on && p.participation === "independent")
    result.push({home,links,independent})
  }
  return result.sort((a,b) => Number(b.home.id === person.family)-Number(a.home.id === person.family) ||
    a.home.code.localeCompare(b.home.code,undefined,{numeric:true}))
}

export function relationshipExplorer(root,data,{t,add,field,graph,roles,states,profile}) {
  const nodes = graph()
  const homes = new Map(data.families.map(f => [f.id,f]))
  const box = add(root,"details")
  box.id = "relationships"
  add(box,"summary",t("पारिवारिक नाता","Family connections"))
  if (!nodes.size) {
    add(box,"p",t("पहिले घर र सदस्य दर्ता गर्नुहोस्।","Register a household and its members first."))
    return
  }
  const search = field(box,t("नाम वा घर कोडबाट छान्नुहोस्","Choose by name or household code"),"search",120,false)
  search.autocomplete = "off"
  const results = add(box,"div","","list")
  const body = add(box,"div")
  const history = []
  const number = n => n.toLocaleString(t("ne-NP","en-NP"))
  const title = f => f.code+" · "+f.representative
  const label = p => [p.name,homes.get(p.family)?.code,roles[p.role]].filter(Boolean).join(" · ")
  const normalize = s => s.normalize("NFC").toLowerCase().replace(/[०-९]/g,d=>String(d.charCodeAt(0)-2406)).replace(/[\s-]/g,"")
  function button(parent,text,click) {
    const node = add(parent,"button",text)
    node.type = "button"
    node.onclick = click
    return node
  }
  function browse() {
    results.replaceChildren()
    const q = normalize(search.value)
    if (!q) return
    for (const p of nodes.values()) {
      const home = homes.get(p.family)
      if (!home || ![p.name,home.code,home.legacy_code,...(home.aliases??[])].some(v=>v && normalize(v).includes(q))) continue
      button(results,label(p),()=>open(p.id))
    }
    if (!results.childElementCount) add(results,"p",t("व्यक्ति भेटिएन।","No matching person."))
  }
  search.oninput = browse
  function open(id,back=false) {
    const current = nodes.get(id)
    const home = homes.get(current?.family)
    if (!home) return
    if (back) history.pop()
    else if (history.at(-1)!==id) history.push(id)
    if (history.length>30) history.shift()
    box.open = true
    search.value = ""
    results.replaceChildren()
    body.replaceChildren()
    const previous = nodes.get(history.at(-2))
    if (previous) button(body,t("फर्कनुहोस्","Back to")+" · "+previous.name,()=>open(previous.id,true))
    const heading = add(body,"h3",label(current))
    heading.tabIndex = -1
    const rows = relativeHomes(nodes,data.families,id)
    add(body,"p",t("सम्बन्धित घर","Connected households")+" · "+number(rows.length)+" · "+
      t("स्वतन्त्र योगदान","Independent")+" "+number(rows.filter(r=>r.independent).length))
    add(body,"small",t("दर्ता भएका नाताबाट तीन पुस्ता माथि र त्यहाँबाट तीन पुस्ता तलसम्म। यो निमन्त्रणा सूची होइन।",
      "Recorded links up to three generations back and three down each line. This is not an invitation list."))
    const handover = add(body,"details")
    add(handover,"summary",t("हस्तान्तरणको जिम्मेवारी","Handover responsibilities"))
    const filters = add(body,"div","","tools")
    const list = add(body,"div")
    const choices = [
      [t("सबै घर","All homes"),()=>true],
      [t("चेली","Cheli"),r=>r.links.some(l=>l.person.role==="cheli")],
      [t("भान्जा भान्जी","Bhanja / Bhanji"),r=>r.links.some(l=>["bhanja","bhanji"].includes(l.person.role))],
      [t("स्वतन्त्र घर","Independent"),r=>r.independent],
    ]
    function draw(index) {
      list.replaceChildren()
      Array.from(filters.children).forEach((b,i)=>b.setAttribute("aria-pressed",String(i===index)))
      for (const row of rows.filter(choices[index][1])) {
        const card = add(list,"article")
        button(card,title(row.home),()=>profile(row.home))
        for (const {person,route} of row.links) {
          const text = [person.name,roles[person.role],person.deceased_on?t("दिवंगत","Deceased"):states[person.participation],
            person.revision===0 && t("सिङ्क बाँकी","Pending sync")].filter(Boolean).join(" · ")
          if (id===person.id) add(card,"strong",text)
          else button(card,text,()=>open(person.id))
          if (route.length>1) {
            const path = route.map((p,i)=>{
              if (!i) return p.name
              const from=route[i-1]
              return (from.parents.has(p.id)?" ↑ ":from.children.has(p.id)?" ↓ ":" ↔ ")+p.name
            })
            add(card,"small",path.join(""))
          }
        }
      }
      if (!list.childElementCount) add(list,"p",t("मिल्ने घर भेटिएन।","No linked household in this group."))
    }
    choices.forEach(([text],i)=>button(filters,text,()=>draw(i)))
    add(body,"small",t("↑ आमाबुबा · ↓ सन्तान · ↔ जीवनसाथी","↑ Parent · ↓ Child · ↔ Partner"))
    draw(0)
    add(handover,"h4",t("यस घरको हस्तान्तरण प्राथमिकता","Handover priority for this home"))
    const order=add(handover,"ol")
    for (const key of home.verifier_order??[]) {
      const p=nodes.get(key)
      if (p && !p.deceased_on && p.family!==home.id) button(add(order,"li"),label(p),()=>open(key))
    }
    if (!order.childElementCount) add(handover,"p",t("सूची उपलब्ध छैन।","No priority list available."))
    const assigned=data.families.filter(f=>f.id!==home.id && f.verifier_order?.includes(id))
    if (assigned.length && !current.deceased_on) {
      add(handover,"h4",current.name+" · "+t("यी घरका लागि जिम्मेवार","Listed for handover"))
      for (const f of assigned) button(handover,title(f)+" · #"+number(f.verifier_order.indexOf(id)+1),()=>profile(f))
    }
    heading.focus()
    heading.scrollIntoView({block:"start"})
  }
  return open
}
