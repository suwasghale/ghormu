import { workbook } from "./workbook.js"

export function itemText(items) {
  return (items??[]).map(i=>i.name+" × "+String(i.quantity).replace(/(\.\d*?)0+$/, "$1").replace(/\.$/,"")+" "+i.unit).join(" · ")
}

// Sum thousandths exactly. Never mix different units or infer a cash value.
export function itemTotals(rows) {
  const groups=new Map()
  for(const row of rows) for(const {name,quantity,unit} of row.items??[]) {
    const id=JSON.stringify([name,unit])
    const [whole,part=""]=String(quantity).split(".")
    const value=BigInt(whole)*1000n+BigInt(part.padEnd(3,"0"))
    groups.set(id,{name,unit,value:value+(groups.get(id)?.value??0n)})
  }
  return Array.from(groups.values(),({name,unit,value})=>({
    name,unit,quantity:String(value/1000n)+"."+String(value%1000n).padStart(3,"0")
  }))
}

export function paise(value) {
  const [whole, fraction = ""] = String(value).split(".")
  return BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"))
}

// One contribution per household per ceremony. The same reference works
// for old encrypted history snapshots without a contribution primary key.
export function reference(group, ceremony, row) {
  return group + "-" + ceremony.id + "-" + row.family
}

function kind(t, ceremony) {
  return {
    marriage: t("विवाह", "Marriage"), chhewar: t("छेवर", "Chhewar"),
    gufa_basne: t("गुफा बस्ने", "Gufa Basne"), other: t("अन्य", "Other"),
  }[ceremony.kind] ?? "—"
}

export function receipt(t, group, ceremony, row, families) {
  if (row.state === "review") return
  const pending = row.state === "pending"
  const number = pending ? row.id : reference(group, ceremony, row)
  const name = id => {
    const family = families.find(f => f.id === id)
    return family ? family.code + " · " + family.representative : "#" + id
  }
  const dialog = document.createElement("dialog")
  dialog.id = "gh-receipt"
  dialog.setAttribute("aria-labelledby", "receipt-heading")
  const add = (tag, text) => {
    const node = document.createElement(tag)
    node.textContent = text
    dialog.append(node)
    return node
  }
  add("style", `
    #gh-receipt{position:fixed;inset:0;margin:auto;width:min(92vw,36rem);max-height:92dvh;overflow:auto;box-sizing:border-box;
      padding:clamp(1rem,4vw,2rem);background:#fffdf7;color:#183329;border:1px solid #698276;border-radius:6px;overflow-wrap:anywhere;font:16px/1.5 system-ui,sans-serif}
    #gh-receipt::backdrop{background:#10261dbb}
    #gh-receipt h2{font-size:1.5rem;margin:.3rem 0}#gh-receipt p{margin:.5rem 0}
    #gh-receipt strong{display:block;font-size:1.7rem;margin:1rem 0;border-block:1px solid #b3bcb6;padding:.65rem 0}
    #gh-receipt button{font:inherit;padding:.6rem;margin:.8rem .5rem 0 0;cursor:pointer;border-radius:4px;color:white;background:#214f3d}
    #gh-receipt small{display:block;color:#703112;font-weight:700}
    @media print{body:has(#gh-receipt[open]) > :not(#gh-receipt){display:none!important}
      #gh-receipt[open]{position:static;display:block;width:auto;max-height:none;overflow:visible;break-inside:avoid}
      #gh-receipt button,#gh-receipt::backdrop{display:none!important}
      #gh-receipt small::after{content:attr(data-mark);position:fixed;top:35%;left:12%;transform:rotate(-30deg);font-size:34pt;opacity:.14}}
  `)
  add("p", "Ghormu · " + group)
  add("h2", pending ? t("अस्थायी निस्सा", "Provisional slip") : t("सहयोग रसिद", "Contribution receipt")).id = "receipt-heading"
  const mark = pending ? t("सिङ्क बाँकी · अन्तिम रसिद होइन", "PENDING SYNC · NOT A FINAL RECEIPT") : t("गोप्य", "CONFIDENTIAL")
  add("small", mark).dataset.mark = mark
  add("p", (pending ? t("स्थानीय सङ्केत", "Device reference") : t("रसिद नं.", "Receipt no.")) + " " + number)
  if (row.revision) add("p", t("संशोधन", "Revision") + " " + row.revision)
  add("strong", new Intl.NumberFormat(t("ne-NP", "en-IN"), {
    style: "currency", currency: "NPR", minimumFractionDigits: 2, maximumFractionDigits: 2,
  }).format(Number(row.amount)))
  if(row.items?.length) add("p",itemText(row.items))
  add("p", [ceremony.day??ceremony.date, kind(t, ceremony)].join(" · "))
  add("p", t("आयोजक परिवार", "Host household") + " · " + name(ceremony.host))
  add("p", t("प्राप्तकर्ता", "Recipient") + " · " + ceremony.recipient)
  add("p", t("सहयोगी परिवार", "Contributing household") + " · " + name(row.family))
  add("p", t("रकम बुझाउने", "Handed over by") + " · " + row.contributor)
  add("p", t("रकम बुझ्नेको हस्ताक्षर", "Collector signature") + " ______________")
  const print = add("button", t("छाप्नुहोस् वा PDF राख्नुहोस्", "Print or save PDF"))
  print.onclick = () => window.print()
  add("button", t("बन्द गर्नुहोस्", "Close")).onclick = () => dialog.close()
  dialog.onclose = () => dialog.remove()
  document.body.append(dialog)
  dialog.showModal()
}

// The host copy deliberately omits receipt lines and recorder accounts.
export function printHandover(t, group, ceremony, rows, families) {
  if (ceremony.gift_cost == null || !rows.length || ceremony.collection_only) return
  const total = rows.reduce((sum,row) => sum + paise(row.amount), 0n)
  const cost = paise(ceremony.gift_cost)
  if (cost < 0n || cost > total) return
  const host = families.find(f => f.id === ceremony.host)
  const locale = t("ne-NP","en-GB")
  const stamp = value => new Date(value).toLocaleString(locale, {
    timeZone:"Asia/Kathmandu", dateStyle:"medium", timeStyle:"short",
  }) + " NPT"
  const money = value => t("रु. ","NPR ") + (value / 100n).toLocaleString(t("ne-NP","en-IN")) +
    "." + (value % 100n).toLocaleString(locale, {minimumIntegerDigits:2})
  const sheet = document.createElement("section")
  sheet.id = "ceremonyPrint"
  const add = (tag, text, parent = sheet) => {
    const node = document.createElement(tag)
    node.textContent = text
    parent.append(node)
    return node
  }
  add("style", `
    #ceremonyPrint{display:none}
    @media print {
      @page{margin:16mm}
      body.print-register > :not(#ceremonyPrint){display:none!important}
      body.print-register #ceremonyPrint{display:block;color:#111;background:white;font:11pt/1.5 system-ui;overflow-wrap:anywhere;padding:0;border:0}
      #ceremonyPrint h1{font-size:19pt;margin:4mm 0}
      #ceremonyPrint header{border-bottom:2px solid;padding-bottom:3mm}
      #ceremonyPrint dl{margin:5mm 0}
      #ceremonyPrint dl div{display:flex;justify-content:space-between;gap:6mm;padding:2mm 0;border-bottom:1px solid #aaa;break-inside:avoid}
      #ceremonyPrint dd{margin:0;text-align:right;font-variant-numeric:tabular-nums}
      #ceremonyPrint .net{font-size:14pt;font-weight:bold;border-bottom:2px solid}
      #ceremonyPrint footer{display:grid;grid-template-columns:1fr 1fr;gap:10mm;break-inside:avoid;padding-top:18mm}
      #ceremonyPrint footer div{border-top:1px solid;padding-top:2mm}
      #ceremonyPrint footer span{display:block;margin-top:6mm}
    }`)
  const head = add("header", group + " · #" + ceremony.id + " · " + t("गोप्य","Confidential"))
  add("h1", t("समारोह हस्तान्तरण पत्र","Ceremony handover statement"), head)
  add("div", [kind(t,ceremony),ceremony.recipient,ceremony.day || ceremony.date].join(" · "),head)
  add("div", t("आयोजक परिवार","Host household") + " · " +
    (host ? host.code + " · " + host.representative : "#" + ceremony.host),head)
  const list = add("dl","")
  const line = (label,value) => {
    const row = add("div","",list)
    add("dt",label,row)
    add("dd",value,row)
    return row
  }
  line(t("योगदान दिने घर","Contributing households"),new Set(rows.map(r=>r.family)).size.toLocaleString(locale))
  line(t("सङ्कलित नगद","Cash collected"),money(total))
  line(t("कटौती गरिएको उपहार खर्च","Gift cost deducted"),money(cost))
  line(t("हस्तान्तरण रकम","Net cash handed over"),money(total-cost)).className = "net"
  const goods = itemTotals(rows)
  for (const item of goods) line(t("जिन्सी","Goods") + " · " + item.name,
    item.quantity.replace(/\.?0+$/, "") + " " + item.unit)
  if (!goods.length) line(t("जिन्सी","Goods"),t("दर्ता छैन","None recorded"))
  line(t("प्रमाणित गर्ने","Verified by"),ceremony.verifier_label || t("दर्ता छैन","Not recorded"))
  if (ceremony.finalized_at) line(t("अन्तिम दर्ता","Finalized"),stamp(ceremony.finalized_at))
  line(t("आयोजकको पुष्टि","Host acknowledgement"),ceremony.acknowledged_at ?
    [ceremony.received_by_name,stamp(ceremony.acknowledged_at)].filter(Boolean).join(" · ") :
    t("पुष्टि बाँकी","Pending"))
  const footer = add("footer","")
  for (const title of [t("बुझाउने प्रतिनिधिको हस्ताक्षर","Representative signature"),t("बुझिलिने व्यक्तिको हस्ताक्षर","Recipient signature")]) {
    const side = add("div",title,footer)
    add("span",t("नाम","Name") + " __________________",side)
    add("span",t("मिति","Date") + " __________________",side)
  }
  printSheet(sheet)
}

// A separate print surface keeps the entry form, conflicts and unrelated
// household histories out of the ceremony PDF, including on long registers.
export function printRegister(t, group, ceremony, rows, families) {
  const sheet = document.createElement("section")
  sheet.id = "ceremonyPrint"
  const add = (tag, text) => {
    const node = document.createElement(tag)
    node.textContent = text
    sheet.append(node)
    return node
  }
  const names = new Map(families.map(f => [f.id, f.code + " · " + f.representative]))
  const format = amount => t("रु. ", "NPR ") + amount / 100n + "." + String(amount % 100n).padStart(2, "0")
  add("div", t("गोप्य", "CONFIDENTIAL") + " · " + group).className = "watermark"
  add("style", "@media print{body.print-register> :not(#ceremonyPrint){display:none!important}#ceremonyPrint{color:#111;background:white;font:12pt/1.55 system-ui;overflow-wrap:anywhere}#ceremonyPrint p{break-inside:avoid}}")
  add("h1", [group, kind(t, ceremony), ceremony.day??ceremony.date].join(" · "))
  add("p", [t("आयोजक", "Host"), names.get(ceremony.host), t("प्राप्तकर्ता", "Recipient"), ceremony.recipient].join(" · "))
  add("strong", t("सिङ्क भएको सहयोग मात्र", "Synced contributions only"))
  let total = 0n
  for (const row of rows) {
    const amount = paise(row.amount)
    total += amount
    add("p", [reference(group, ceremony, row), names.get(row.family), row.contributor, format(amount), itemText(row.items)].filter(Boolean).join(" · "))
  }
  add("h2", t("जम्मा सङ्कलन", "Collected") + " · " + format(total))
  const totals=itemTotals(rows)
  if(totals.length) {
    add("h2",t("जिन्सी सामग्री","Goods received"))
    for(const item of totals) add("p",itemText([item]))
  }
  if (ceremony.gift_cost == null) add("p", t("हस्तान्तरण बाँकी", "Handover open"))
  else {
    const cost = paise(ceremony.gift_cost)
    add("p", [t("उपहार खर्च", "Gift cost"), format(cost), t("खुद हस्तान्तरण", "Net handover"), format(total - cost)].join(" · "))
    if(ceremony.verifier_label) add("p",t("जाँच गर्ने व्यक्ति","Verified by")+" · "+ceremony.verifier_label)
    if(ceremony.acknowledged_at) add("p",t("बुझिलिने व्यक्ति","Receipt confirmed by")+" · "+ceremony.received_by_name+" · "+new Date(ceremony.acknowledged_at).toLocaleString(t("ne-NP","en-GB"),{timeZone:"Asia/Kathmandu"})+" NPT")
    add("p", t("प्राप्तकर्ताको हस्ताक्षर", "Recipient signature") + " ______________")
  }
  printSheet(sheet)
}

function printSheet(sheet) {
  document.getElementById("ceremonyPrint")?.remove()
  document.body.append(sheet)
  document.body.classList.add("print-register")
  function cleanup() {
    window.removeEventListener("afterprint", cleanup)
    if (!sheet.isConnected) return
    document.body.classList.remove("print-register")
    sheet.remove()
  }
  window.addEventListener("afterprint", cleanup)
  try { window.print() } catch (error) { cleanup(); throw error }
}

export function save(sheets, filename) {
  const url = URL.createObjectURL(workbook(sheets))
  const link = document.createElement("a")
  link.href = url
  link.download = filename + ".xlsx"
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60000)
}

export function exportLedger(t, group, families, records, selection = null) {
  const names = new Map(families.map(f => [f.id, f.code + " · " + f.representative]))
  const label = id => names.get(id) ?? "#" + id
  const eventHeaders = [t("समारोह नं.", "Ceremony ID"), t("मिति (ई.सं.)", "Date (AD)"), t("समारोह", "Ceremony"),
    t("आयोजक", "Host household"), t("प्राप्तकर्ता", "Recipient")]
  const entries = [[t("रसिद नं.", "Receipt no."), ...eventHeaders, t("सहयोगी परिवार", "Giving household"),
    t("रकम बुझाउने", "Handed over by"), t("सहयोग (रु.)", "Amount (NPR)"), t("संशोधन", "Revision"),t("जिन्सी सामग्री","Goods")]]
  const handovers = [[...eventHeaders, t("जम्मा (रु.)", "Collected (NPR)"), t("उपहार खर्च (रु.)", "Gift cost (NPR)"),
    t("खुद हस्तान्तरण (रु.)", "Net handover (NPR)"), t("स्थिति", "Status")]]
  let given = 0n, received = 0n
  for (const { ceremony: c, rows } of records) {
    const event = [String(c.id), c.date, kind(t, c), label(c.host), c.recipient]
    let total = 0n
    for (const row of rows) {
      if (row.state && row.state !== "synced") continue
      const amount = paise(row.amount)
      total += amount
      entries.push([reference(group, c, row), ...event, label(row.family), row.contributor, amount, String(row.revision ?? 0),itemText(row.items)])
      if (selection?.id === row.family) given += amount
      if (selection?.id === c.host) received += amount
    }
    // Never subtract a whole ceremony's gift from a filtered exchange.
    if (selection && (selection.peer || selection.id !== c.host)) continue
    const cost = c.gift_cost == null ? null : paise(c.gift_cost)
    handovers.push([...event, total, cost, cost === null ? null : total - cost,
      cost === null ? t("खुला", "Open") : t("हस्तान्तरण भयो", "Finalized")])
  }
  const summary = [
    ["Ghormu · " + group, t("गोप्य विवरण", "Confidential register")],
    [t("निर्यात समय (UTC)", "Exported (UTC)"), new Date().toISOString()],
    [t("समावेश", "Includes"), t("सिङ्क भएको सहयोग मात्र", "Synced contributions only")],
  ]
  if (selection) {
    summary.push([t("परिवार", "Household"), label(selection.id)],
      [t("वर्ष र परिवार", "Year and households"), selection.filter],
      [t("विवरण समय", "History snapshot"), selection.asOf],
      [t("दिएको (रु.)", "Given (NPR)"), given || null],
      [t("खर्चअघिको प्राप्ति (रु.)", "Received before costs (NPR)"), received || null])
  }
  const sheets = [[t("सारांश", "Summary"), summary], [t("सहयोग", "Contributions"), entries]]
  if (handovers.length > 1) sheets.push([t("हस्तान्तरण", "Handovers"), handovers])
  save(sheets, "ghormu-" + group + (selection ? "-family-" + selection.id : "-ceremony-" + records[0].ceremony.id))
}
