import type { ProjectFinance } from "@/lib/api/content"
import type { Locale } from "@/lib/i18n"
import { formatDay, toBikramSambat } from "@/lib/i18n/dates"
import { formatNumber, formatRupees } from "@/lib/i18n/format"

const labels = {
  en: {
    title: "Funding, expenses and reports", funding: "Funding received", expense: "Expenditure",
    report: "Cumulative spending", pdf: "Supporting PDF", source: "Funding source",
    note: "Yearly totals cover the transactions listed here. Cumulative reports and the project summary are shown separately.",
  },
  ne: {
    title: "आम्दानी, खर्च र प्रतिवेदन", funding: "प्राप्त रकम", expense: "खर्च",
    report: "हालसम्मको कुल खर्च", pdf: "सम्बन्धित कागजात (PDF)", source: "रकमको स्रोत",
    note: "वार्षिक जम्मामा यहाँ देखिएका कारोबार मात्र समावेश छन्। हालसम्मको कुल खर्च र परियोजनाको सारांश छुट्टै देखाइएका छन्।",
  },
}

export function ProjectHistory({ entries, locale }: { entries: ProjectFinance[]; locale: Locale }) {
  if (!entries.length) return null
  const t = labels[locale]
  // Older project documents can predate the local conversion table.
  let calendar = locale
  if (locale === "ne") {
    try { entries.forEach(row => toBikramSambat(row.recorded_on)) }
    catch { calendar = "en" }
  }
  const years = new Map<string, ProjectFinance[]>()
  for (const entry of entries) {
    const year = calendar === "ne" ? String(toBikramSambat(entry.recorded_on).year) : entry.recorded_on.slice(0, 4)
    const rows = years.get(year) ?? []
    rows.push(entry)
    years.set(year, rows)
  }

  return <details className="mt-5 border-t border-border text-sm wrap-anywhere">
    <summary className="cursor-pointer py-3 font-semibold text-brand">{t.title}</summary>
    <p className="text-muted-foreground">{t.note}</p>
    {[...years].map(([year, rows]) => <section key={year} className="mt-5">
      <h4 className="font-display text-xl font-semibold">{formatNumber(locale, Number(year), { useGrouping: false })}{locale === "ne" && (calendar === "ne" ? " वि.सं." : " ई.सं.")}</h4>
      <dl className="mt-2 flex flex-wrap gap-x-6 gap-y-2">
        {(["funding", "expense"] as const).map(type => {
          const transactions = rows.filter(row => row.entry_type === type)
          if (!transactions.length) return null
          const sum = transactions.reduce((total, row) => total + BigInt(row.amount_npr), BigInt(0))
          return <div key={type}>
            <dt className="text-muted-foreground">{t[type]}</dt>
            <dd className="font-semibold tabular-nums">{formatRupees(locale, sum)}</dd>
          </div>
        })}
      </dl>
      <ul className="mt-3 divide-y divide-border border-t border-border">
        {rows.map(row => <li className="space-y-1 py-3" key={row.reference}>
          <div className="flex flex-wrap justify-between gap-x-3 font-semibold">
            <span>{t[row.entry_type]}</span><span>{formatRupees(locale, row.amount_npr)}</span>
          </div>
          <p>{row.description}</p>
          <p>{t.source} · {row.source}</p>
          <p className="text-muted-foreground"><time dateTime={row.recorded_on}>{formatDay(calendar, row.recorded_on, {day:"numeric",month:"short",year:"numeric"})}</time> · {row.reference}</p>
          {row.document_url && <a href={row.document_url} className="inline-block py-2 font-medium text-brand underline underline-offset-4" target="_blank" rel="noopener noreferrer">{t.pdf} · {row.reference}</a>}
        </li>)}
      </ul>
    </section>)}
  </details>
}
