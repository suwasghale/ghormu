"use client"

import { useState, type FormEvent } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { apiClient, ApiError } from "@/lib/api/client"
import { countNotes, notes, rupees } from "@/public/recorder/cash.js"
import { paise } from "@/public/recorder/exports.js"

type Translate = (ne: string, en: string) => string
type Count = {
  id: number; actor: string; recorded_at: string; reason: string; expected: string; counted: string
  denominations: Record<string, number>; loose: string
}
type Collector = {
  label: string; collector: string; basis: Record<string, number>; expected: string; balanced: boolean; history: Count[]
}
type Report = {
  collectors: Collector[]; finalized_at: string | null; finalized_by: string | null; acknowledged_by: string | null
}
type EventInfo = {
  id: number; date: string; day?: string; recipient: string; gift_cost: string | null; verifier_label?: string
  acknowledged_at?: string | null; received_by_name?: string
}

export function useSettlement(base: string, enabled: boolean) {
  const path = base + "/cash-counts"
  return useQuery({
    queryKey: [path], enabled, retry: false,
    queryFn: () => apiClient.get<Report>(path, { cache: "no-store" }),
  })
}

const stamp = (date: string) => new Date(date).toLocaleString("en-GB", { timeZone: "Asia/Kathmandu" }) + " NPT"
const input = "block min-h-11 w-full rounded border border-current/30 bg-background px-2"
const button = "min-h-11 rounded bg-primary px-4 py-2 text-primary-foreground disabled:opacity-50 print:hidden"

function CountForm({ group, base, t }: { group: Collector; base: string; t: Translate }) {
  const cache = useQueryClient()
  const [values, setValues] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [requestId] = useState(() => crypto.randomUUID())
  const result = countNotes(values, values.other)
  const previous = group.history.at(-1)?.id ?? 0
  const difference = result ? result.total - paise(group.expected) : null
  const entered = Object.values(values).some(v => v.trim() !== "")
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || !result || !entered) return
    const reason = String(new FormData(event.currentTarget).get("reason") ?? "").trim()
    if ((previous || difference !== BigInt(0)) && !reason) {
      setError(t("कारण लेख्नुहोस्।", "Explain the difference or recount."))
      return
    }
    setBusy(true)
    setError("")
    try {
      const path = base + "/cash-counts"
      const report = await apiClient.post<Report>(path, {
        collector: group.collector, basis: group.basis, previous, request_id: requestId,
        denominations: result.denominations, loose: result.loose, reason,
      })
      cache.setQueryData([path], report)
    } catch (cause) {
      setError(cause instanceof ApiError && cause.status === 400
        ? t("विवरण फेरि लोड गरी गणना जाँच्नुहोस्।", "Refresh reconciliation and check the count.")
        : t("पुष्टि भएन। पुनः प्रयास गर्नुहोस्।", "No confirmation. Retry this count or refresh to check."))
    } finally { setBusy(false) }
  }
  function amount(name: string, label: string) {
    return <label key={name}>{label}
      <input className={input} autoComplete="off" inputMode={name === "other" ? "decimal" : "numeric"}
        value={values[name] ?? ""} onChange={e => setValues({ ...values, [name]: e.target.value })} />
    </label>
  }
  return <form className="space-y-3 py-2 print:hidden" onSubmit={submit}>
    <fieldset disabled={busy} className="space-y-3">
      <legend>{t("हरेक दरका नोटको सङ्ख्या", "Number of notes or coins")}</legend>
      <div className="grid grid-cols-3 gap-2">{notes.map(note => amount(String(note), "रु " + note))}</div>
      {amount("other", t("बाँकी नगद वा सिधै जम्मा रकम (रु)", "Other cash or direct total (NPR)"))}
      <p aria-live="polite">{result && difference !== null ?
        t("गनेको", "Counted") + " · NPR " + rupees(result.total) + " · " +
          (difference === BigInt(0) ? t("मिल्यो", "Balanced") :
            (difference < BigInt(0) ? t("कम", "Short") : t("बढी", "Over")) + " · NPR " + rupees(difference < BigInt(0) ? -difference : difference))
        : t("रकम जाँच्नुहोस्।", "Check the quantities and cash.")}</p>
      <label>{t("फरक वा पुनः गणनाको कारण", "Reason for difference or recount")}
        <textarea className={input} name="reason" maxLength={500} required={!!previous || difference !== BigInt(0)} />
      </label>
      <button disabled={!result || !entered || busy} className={button}>{t("गणना सुरक्षित गर्नुहोस्", "Save cash count")}</button>
      {error && <p role="alert">{error}</p>}
    </fieldset>
  </form>
}

export function Settlement({ report, ceremony, base, writable, host, goods, t }: {
  report: Report; ceremony: EventInfo; base: string; writable: boolean; host?: string; goods: string; t: Translate
}) {
  const closed = ceremony.gift_cost !== null
  const total = report.collectors.reduce((sum, group) => sum + paise(group.expected), BigInt(0))
  return <section id="cash-review" className="space-y-3 border-y py-4 [overflow-wrap:anywhere]">
    <h4 className="font-semibold">{t("सङ्कलक अनुसार नगद मिलान", "Cash by recording account")}</h4>
    {!closed && <p>{t("एउटै खाताले चलाएका सबै फोनको नगद सँगै गन्नुहोस्।", "Combine cash from all phones and online entries using the same account. Count before gift expenses.")}</p>}
    {report.collectors.map(group => {
      const latest = group.history.at(-1)
      return <article key={group.collector} className="space-y-2 border-t py-3">
        <p>{group.label} · {Object.keys(group.basis).length} {t("घर","households")} · NPR {group.expected}</p>
        <strong>{group.balanced ? t("मिल्यो", "Balanced") : closed ? t("गणना उपलब्ध छैन", "No count on file") :
          latest ? t("फेरि गन्नुहोस्", "Recount required") : t("गन्न बाँकी", "Count required")}</strong>
        {latest && <details className="print:hidden">
          <summary className="cursor-pointer py-2">{t("गणना इतिहास", "Count history")} · {group.history.length}</summary>
          {[...group.history].reverse().map(row => <div key={row.id} className="my-3 border-l-2 pl-3">
            <p>#{row.id} · {stamp(row.recorded_at)} · {row.actor}</p>
            <p>{Object.entries(row.denominations).map(([n, qty]) => n + " × " + qty).concat([t("अन्य","Other") + " " + row.loose]).join(" · ")}</p>
            <p>{t("अपेक्षित", "Expected")} {row.expected} · {t("गनेको", "Counted")} {row.counted} · Δ NPR {rupees(paise(row.counted) - paise(row.expected))}</p>
            {row.reason && <p>{row.reason}</p>}
          </div>)}
        </details>}
        {!closed && writable && (latest || !group.balanced) && <details open={!group.balanced} key={latest?.id ?? 0}>
          <summary className="cursor-pointer py-2">{latest ? t("फेरि गन्नुहोस्", "Recount") : t("नगद गन्नुहोस्", "Count cash")}</summary>
          <CountForm key={JSON.stringify(group.basis)} group={group} base={base} t={t} />
        </details>}
      </article>
    })}
    {closed && report.finalized_at && <>
      <button type="button" className={button} onClick={() => {
        const sheet = document.getElementById("settlement-sheet")!.cloneNode(true) as HTMLElement
        sheet.id = "settlement-print"
        sheet.hidden = false
        document.body.append(sheet)
        try { window.print() } finally { sheet.remove() }
      }}>{t("द्विभाषिक हस्तान्तरण पत्र छाप्नुहोस्", "Print bilingual handover")}</button>
      <div id="settlement-sheet" hidden>
        <style>{`@media print{body:has(> #settlement-print)>:not(#settlement-print){display:none!important}#settlement-print{color:black;background:white;overflow-wrap:anywhere;font:12pt/1.55 system-ui}#settlement-print p{margin:.7rem 0;break-inside:avoid}}`}</style>
        <h1>समारोह हस्तान्तरण पत्र / Ceremony handover · #{ceremony.id}</h1>
        <p>{base.split("/")[1]} · {host} · {ceremony.recipient} · {ceremony.day ?? ceremony.date}</p>
        <h2>सङ्कलक अनुसार नगद / Cash by recording account (NPR)</h2>
        {report.collectors.map(group => <p key={group.collector}>{group.label} · {group.expected} · {
          group.history.length ? "#" + group.history.at(-1)?.id + " · " + group.history.at(-1)?.counted :
          group.balanced ? "नगद छैन / No cash" : "गणना उपलब्ध छैन / No count on file"}</p>)}
        <p>जम्मा नगद / Gross NPR {rupees(total)} · उपहार खर्च / Gift NPR {ceremony.gift_cost}</p>
        <strong>खुद हस्तान्तरण / Net NPR {rupees(total - paise(ceremony.gift_cost))}</strong>
        <p>जिन्सी / Goods · {goods || "—"}</p>
        <p>प्रमाणित गर्ने / Verifier · {ceremony.verifier_label || "—"}</p>
        <p>हस्तान्तरण गर्ने / Finalized by · {report.finalized_by} · {stamp(report.finalized_at)}</p>
        <p>आयोजकको पुष्टि / Host acknowledgement · {ceremony.acknowledged_at ?
          ceremony.received_by_name + " · " + stamp(ceremony.acknowledged_at) : "बाँकी / Pending"}</p>
        <p>प्रमाणित गर्नेको हस्ताक्षर / Verifier signature __________________</p>
        <p>बुझिलिनेको हस्ताक्षर / Recipient signature __________________</p>
      </div>
      <p>{t("हस्तान्तरण गर्ने","Finalized by")} · {report.finalized_by} · {stamp(report.finalized_at)}</p>
      {report.acknowledged_by && <p>{t("पुष्टि गर्ने खाता","Acknowledging account")} · {report.acknowledged_by}</p>}
    </>}
  </section>
}
