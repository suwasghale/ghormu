import type { Project } from "@/lib/api/content"
import type { Locale } from "@/lib/i18n/config"
import { formatNumber, formatRupees } from "@/lib/i18n/format"
import { projectFinances } from "@/lib/project-finances"
import { AnnualReports } from "./annual-reports"

export function DevelopmentFinances({ projects, locale }: { projects: Project[]; locale: Locale }) {
  const ne = locale === "ne"
  const summary = projectFinances(projects, locale)
  const number = (n: number) => formatNumber(locale, n)
  const excess = summary.balance < BigInt(0)
  const metrics = [
    { label: ne ? "प्रकाशित बजेट" : "Published budgets", amount: summary.budget, count: summary.budgetCount },
    { label: ne ? "हालसम्मको खर्च" : "Reported spending", amount: summary.spending, count: summary.spendingCount },
    { label: excess ? (ne ? "कुल बजेटभन्दा बढी" : "Net over budget") : (ne ? "खुद बाँकी बजेट" : "Net budget remaining"),
      amount: excess ? -summary.balance : summary.balance, count: summary.matched },
  ]
  return <section className="mt-8 border-y border-border py-6" aria-labelledby="village-finances">
    <div className="flex flex-wrap items-baseline justify-between gap-3">
      <h2 id="village-finances" className="font-display text-2xl font-semibold">{ne ? "गाउँका परियोजनाको हिसाब" : "Village project finances"}</h2>
      <p className="text-sm">{ne ? "सम्पन्न" : "Completed"} · {number(summary.completed)} / {number(projects.length)} ({number(Math.round(summary.completed * 100 / projects.length))}%)</p>
    </div>
    <dl className="my-5 grid gap-4 sm:grid-cols-3">
      {metrics.map(({label, amount, count}) => <div key={label} className="min-w-0">
        <dt className="text-sm text-muted-foreground">{label}</dt>
        <dd className="mt-1 text-xl font-semibold tabular-nums wrap-anywhere">
          {count ? formatRupees(locale, amount) : (ne ? "विवरण छैन" : "Not reported")}
          <span className="mt-1 block text-sm font-normal text-muted-foreground">{number(count)} / {number(projects.length)} {ne ? "परियोजना" : "projects"}</span>
        </dd>
      </div>)}
    </dl>
    <p className="max-w-3xl text-sm text-muted-foreground">
      {ne ? "परियोजनाको खर्च विवरण मिति फरक हुन सक्छ। बजेट र खर्च दुवै खुलेका परियोजनाबाट मात्र खुद रकम निकालिएको छ।" :
        "Reporting dates vary by project. The net figure includes only projects with both a budget and a dated spending total."}
    </p>
    {summary.overBudget > 0 && <p className="mt-2 font-medium text-laliguras">{ne ? "बजेट नाघेका परियोजना" : "Projects over budget"} · {number(summary.overBudget)}</p>}
    {summary.reports.length > 0 && <AnnualReports reports={summary.reports} locale={locale} calendar={summary.calendar} />}
  </section>
}
