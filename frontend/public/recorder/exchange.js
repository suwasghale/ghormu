import { itemText, itemTotals, paise } from "./exports.js"
import { display, parts } from "./sagun.js"

export function yearOptions(events) {
  const sorted = values => [...new Set(values.filter(Boolean))].sort().reverse()
  const bs = sorted(events.map(c => parts(c.date)?.year))
  const ad = sorted(events.map(c => c.date.slice(0, 4)))
  return [
    ...bs.map(y => ["bs-"+y, "वि.सं. "+y.replace(/\d/g, n=>"०१२३४५६७८९"[n])+" · "+y+" BS"]),
    ...ad.map(y => [y, y+" AD"]),
  ]
}

export function inYear(date, year) {
  return year.startsWith("bs-") ? parts(date)?.year===year.slice(3) : date.startsWith(year)
}

export function eventChoices(events, kinds) {
  const unique = new Map(events.map(c=>[c.id,c]))
  return [...unique.values()].sort((a,b)=>b.date.localeCompare(a.date)).map(c=>[
    String(c.id), [display(c.date),kinds[c.kind],c.recipient,"#"+c.id].join(" · ")
  ])
}

const money = (t,n) => t("रु. ","NPR ")+(n/100n).toLocaleString(t("ne-NP","en-IN"))+"."+
  (n%100n).toLocaleString(t("ne-NP","en-IN"),{minimumIntegerDigits:2})
const value = (t,rows) => [money(t,rows.reduce((sum,r)=>sum+paise(r.amount),0n)),itemText(itemTotals(rows))].filter(Boolean).join(" · ")

export function exchangeSummary(t,rows) {
  return [true,false].map(sent=>{
    const subset=rows.filter(r=>r.sent===sent)
    return (sent?t("दिएको","Given"):t("खर्चअघि पाएको","Received before costs"))+
      " ("+subset.length+") · "+(subset.length?value(t,subset):"—")
  })
}

export function earlierExchanges(events, contributions, family, host, before) {
  const index=new Map(events.map(c=>[c.id,c]))
  return contributions.flatMap(row=>{
    const c=index.get(row.ceremony)
    if(!c || c.date>=before || family===host || (row.state && row.state!=="synced")) return []
    const sent=row.family===family && c.host===host
    if(!sent && !(row.family===host && c.host===family)) return []
    return [{...row,sent,event:c}]
  }).sort((a,b)=>b.event.date.localeCompare(a.event.date)||b.event.id-a.event.id)
}

export function referenceLines(t,kinds,rows) {
  if(!rows.length) return [t("यी दुई परिवारबीच पहिलेको योगदान भेटिएन।","No earlier exchanges found for these households.")]
  return [...exchangeSummary(t,rows), ...[false,true].flatMap(sent=>{
    const r=rows.find(row=>row.sent===sent)
    return r?[[sent?t("पछिल्लो पटक दिएको","Last given"):t("पछिल्लो पटक पाएको","Last received"),
      display(r.event.date),kinds[r.event.kind],r.event.recipient,value(t,[r])].join(" · ")]:[]
  }),t("योगदान स्वेच्छिक हो।","Contributions are voluntary.")]
}

// Build a separate sheet from the current selection. Exclude editing controls and other accounts.
export function printStatement(t, title, filter, stamp, rows, kinds, highlights = []) {
  const sheet=document.createElement("section")
  sheet.id="exchangePrint"
  const add=(tag,text,parent=sheet)=>{
    const node=document.createElement(tag)
    node.textContent=text
    parent.append(node)
    return node
  }
  add("style","@media print{body:has(#exchangePrint)>:not(#exchangePrint){display:none!important}#exchangePrint{font:11pt/1.5 system-ui;color:#111;overflow-wrap:anywhere}#exchangePrint article{border-top:1px solid #999;padding:.5rem 0;break-inside:avoid}#exchangePrint p{margin:.25rem 0}}")
  add("small",t("गोप्य · सिङ्क भएका योगदान मात्र","Confidential · Synced contributions only"))
  add("h1",title)
  add("p",filter)
  add("p",stamp)
  if(highlights.length) add("p",t("समारोह सहभागिता","Ceremony participation")+" · "+highlights.join(" · "))
  for(const line of exchangeSummary(t,rows)) add("h3",line)
  for(const r of rows){
    const card=add("article","")
    add("strong",[display(r.event.date),kinds[r.event.kind],r.event.recipient,"#"+r.event.id].join(" · "),card)
    add("p",[r.sent?t("दिएको","Given"):t("पाएको","Received"),r.peer,r.contributor,value(t,[r])].join(" · "),card)
  }
  add("p",t("योगदान स्वेच्छिक हो।","Contributions are voluntary."))
  document.getElementById(sheet.id)?.remove()
  document.body.append(sheet)
  window.addEventListener("afterprint",()=>sheet.remove(),{once:true})
  window.print()
}
