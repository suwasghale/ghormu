"use client"

import { useRef, useState } from "react"
import type { Locale } from "@/lib/i18n/config"
import { formatNumber, formatRupees } from "@/lib/i18n/format"
import type { YearReport } from "@/lib/project-finances"
import { workbook } from "@/public/recorder/workbook.js"

const labels = {
  en: {
    title: "Annual project accounts", year: "Year", funding: "Funding received", expense: "Expenditure",
    report: "Cumulative spending report", sources: "Funding sources", source: "Source", amount: "Amount (NPR)",
    project: "Project", date: "Date (AD)", description: "Description", reference: "Reference", type: "Type",
    entries: "Published records", pdf: "Print or save PDF", excel: "Download Excel", evidence: "Supporting PDF",
    note: "Totals include published receipts and payments only. Cumulative reports are listed separately from the calculation. A dash means no entries were published.",
    summary: "Summary", empty: "No funding receipts published for this year.", select: "View year",
  },
  ne: {
    title: "परियोजनाको वार्षिक हिसाब", year: "वर्ष", funding: "प्राप्त रकम", expense: "खर्च",
    report: "हालसम्मको खर्च प्रतिवेदन", sources: "रकमका स्रोत", source: "स्रोत", amount: "रकम (रु.)",
    project: "परियोजना", date: "मिति (ई.सं.)", description: "विवरण", reference: "सन्दर्भ", type: "प्रकार",
    entries: "प्रकाशित विवरण", pdf: "छाप्नुहोस् वा PDF राख्नुहोस्", excel: "Excel डाउनलोड गर्नुहोस्", evidence: "सम्बन्धित PDF",
    note: "प्रकाशित प्राप्ति र भुक्तानी मात्र जोडिएका छन्। हालसम्मको खर्च प्रतिवेदन जोडिएको छैन। धर्काले विवरण प्रकाशित नभएको जनाउँछ।",
    summary: "सारांश", empty: "यो वर्ष प्राप्त रकमको विवरण प्रकाशित भएको छैन।", select: "वर्ष छान्नुहोस्",
  },
}

// The shared workbook writer expects money in paise and leaves null cells empty.
const paise = (value: bigint | null) => value === null ? null : value * BigInt(100)

export function AnnualReports({ reports, locale, calendar }: { reports: YearReport[]; locale: Locale; calendar: Locale }) {
  const t = labels[locale]
  const [year, setYear] = useState(reports[0].year)
  const report = reports.find(row => row.year === year) ?? reports[0]
  const printArea = useRef<HTMLDivElement>(null)
  const yearLabel = (value: number) => formatNumber(locale, value, { useGrouping: false }) +
    (locale === "ne" ? calendar === "ne" ? " वि.सं." : " ई.सं." : " AD")
  const money = (amount: bigint | null) => amount == null ? "—" : formatRupees(locale, amount)
  const file = "ghormu-projects-" + (calendar === "ne" ? "bs-" : "ad-") + report.year + "-" + locale
  const title = (locale === "ne" ? "घोर्मु" : "Ghormu") + " · " + t.title + " · " + yearLabel(report.year)

  function download() {
    const blob = workbook([
      [t.summary, [[title, t.amount], [t.funding, paise(report.funding)], [t.expense, paise(report.expense)], [t.note, null]]],
      [t.sources, [[t.source, t.amount], ...report.sources.map(([source, sum]) => [source, paise(sum)])]],
      [t.entries, [[t.date, t.project, t.reference, t.type, t.description, t.source, t.amount, t.evidence],
        ...report.entries.map(row => [row.recorded_on, row.project, row.reference, t[row.entry_type], row.description, row.source,
          paise(BigInt(row.amount_npr)), row.document_url ? new URL(row.document_url, location.origin).href : ""]) ]],
    ])
    const link = document.createElement("a")
    link.href = URL.createObjectURL(blob)
    link.download = file + ".xlsx"
    document.body.append(link)
    link.click()
    link.remove()
    setTimeout(() => URL.revokeObjectURL(link.href), 60000)
  }

  function print() {
    if (!printArea.current) return
    const copy = printArea.current.cloneNode(true) as HTMLElement
    copy.id = "annual-print"
    const previous = document.title
    document.body.append(copy)
    document.title = file
    try { window.print() }
    finally { copy.remove(); document.title = previous }
  }

  return <section className="mt-6 border-t border-border pt-5">
    <style>{`
      #annual-print { display:none }
      @media print {
        body:has(#annual-print) > :not(#annual-print) { display:none!important }
        #annual-print { display:block; background:white; color:black; font-size:11pt }
        #annual-print li, #annual-print tr { break-inside:avoid }
        #annual-print a { color:inherit }
      }
    `}</style>
    <h3 className="font-display text-xl font-semibold">{t.title}</h3>
    <p className="my-2 max-w-3xl text-sm text-muted-foreground">{t.note}</p>
    <table className="w-full table-fixed text-right text-sm tabular-nums wrap-anywhere">
      <thead><tr className="border-b border-border"><th className="w-1/4 py-2 text-left">{t.year}</th><th>{t.funding}</th><th>{t.expense}</th></tr></thead>
      <tbody>{reports.map(row => <tr key={row.year} className="border-b border-border">
        <th scope="row" className="py-3 text-left">{yearLabel(row.year)}</th><td>{money(row.funding)}</td><td>{money(row.expense)}</td>
      </tr>)}</tbody>
    </table>
    <div className="my-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
      <label>{t.select}<select value={report.year} className="ml-2 min-h-11 rounded border border-border bg-background px-3" onChange={e => setYear(Number(e.target.value))}>
        {reports.map(row => <option key={row.year} value={row.year}>{yearLabel(row.year)}</option>)}
      </select></label>
      <button type="button" className="min-h-11 font-medium text-brand underline underline-offset-4" onClick={print}>{t.pdf}</button>
      <button type="button" className="min-h-11 font-medium text-brand underline underline-offset-4" onClick={download}>{t.excel}</button>
    </div>
    <div ref={printArea} className="wrap-anywhere">
      <div className="hidden print:block">
        <h2 className="text-xl font-semibold">{title}</h2>
        <p>{t.funding} · {money(report.funding)}</p><p>{t.expense} · {money(report.expense)}</p>
        <p className="my-3">{t.note}</p>
      </div>
      <h4 className="font-semibold">{t.sources} · {yearLabel(report.year)}</h4>
      {!report.sources.length && <p className="py-2 text-sm">{t.empty}</p>}
      <dl className="max-w-2xl text-sm">{report.sources.map(([source, amount]) =>
        <div className="flex flex-wrap items-center justify-between gap-2 py-2" key={source}>
          <dt>{source}</dt><dd className="font-semibold tabular-nums">{money(amount)}</dd>
        </div>)}</dl>
      <div className="hidden print:block">
        <h3>{t.entries} · {t.date}</h3>
        <ul>{report.entries.map((row, i) => <li className="border-t py-2" key={i}>
          <strong>{row.project} · {row.reference} · {t[row.entry_type]} · {formatRupees(locale, row.amount_npr)}</strong>
          <p>{row.recorded_on} · {row.description} · {row.source}</p>
          {row.document_url && <a href={row.document_url}>{t.evidence} · {row.reference}</a>}
        </li>)}</ul>
      </div>
    </div>
  </section>
}
