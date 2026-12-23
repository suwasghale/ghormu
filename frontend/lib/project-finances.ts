import type { Project, ProjectFinance } from "@/lib/api/content"
import type { Locale } from "@/lib/i18n/config"
import { toBikramSambat } from "@/lib/i18n/dates"

export type AnnualEntry = ProjectFinance & { project: string }
export type YearReport = {
  year: number
  funding: bigint | null
  expense: bigint | null
  sources: [string, bigint][]
  entries: AnnualEntry[]
}

function annualReport(year: number, entries: AnnualEntry[]): YearReport {
  let funding: bigint | null = null
  let expense: bigint | null = null
  const sources = new Map<string, bigint>()
  for (const entry of entries) {
    const amount = BigInt(entry.amount_npr)
    if (entry.entry_type === "expense") expense = (expense ?? BigInt(0)) + amount
    if (entry.entry_type === "funding") {
      funding = (funding ?? BigInt(0)) + amount
      const source = entry.source.trim().replace(/\s+/g, " ").normalize()
      sources.set(source, (sources.get(source) ?? BigInt(0)) + amount)
    }
  }
  return {
    year, funding, expense,
    sources: [...sources].sort((a, b) => a[1] === b[1] ? 0 : a[1] > b[1] ? -1 : 1),
    entries: entries.sort((a, b) => b.recorded_on.localeCompare(a.recorded_on)),
  }
}

export function projectFinances(projects: Project[], locale: Locale) {
  let budget = BigInt(0), spending = BigInt(0), balance = BigInt(0)
  let budgetCount = 0, spendingCount = 0, matched = 0, completed = 0, overBudget = 0
  const entries: AnnualEntry[] = []
  for (const project of projects) {
    if (project.stage === "completed") completed++
    if (project.budget_npr != null) {
      budget += BigInt(project.budget_npr)
      budgetCount++
    }
    if (project.spent_npr != null && project.spending_as_of && project.spending_source?.trim()) {
      const spent = BigInt(project.spent_npr)
      spending += spent
      spendingCount++
      if (project.budget_npr != null) {
        const difference = BigInt(project.budget_npr) - spent
        balance += difference
        if (difference < BigInt(0)) overBudget++
        matched++
      }
    }
    for (const row of project.finances ?? []) entries.push({ ...row, project: project.title })
  }

  // A single calendar across all projects keeps annual comparisons meaningful.
  const dates = new Map<string, number>()
  let calendar = locale
  if (locale === "ne") {
    try {
      for (const {recorded_on: date} of entries) {
        if (!dates.has(date)) dates.set(date, toBikramSambat(date).year)
      }
    } catch { calendar = "en" }
  }
  const years = new Map<number, AnnualEntry[]>()
  for (const row of entries) {
    const year = calendar === "ne" ? dates.get(row.recorded_on)! : Number(row.recorded_on.slice(0, 4))
    const rows = years.get(year) ?? []
    rows.push(row)
    years.set(year, rows)
  }
  const reports = [...years].sort(([a],[b]) => b - a).map(([year, rows]) => annualReport(year, rows))
  return { budget, spending, balance, budgetCount, spendingCount, matched, completed, overBudget, calendar, reports }
}
