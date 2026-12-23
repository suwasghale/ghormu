// @vitest-environment jsdom
import { render, screen } from "@testing-library/react"
import { expect, it } from "vitest"
import type { ProjectFinance } from "@/lib/api/content"
import { formatRupees } from "@/lib/i18n/format"
import { ProjectHistory } from "./project-history"

it("totals transactions by year without adding cumulative reports", () => {
  const entry: ProjectFinance = {
    reference: "E1", entry_type: "expense", recorded_on: "2025-10-01",
    amount_npr: 125, source: "Village fund", description: "Pipes", document_url: "",
  }
  render(<ProjectHistory locale="en" entries={[
    entry,
    { ...entry, reference: "E2", amount_npr: 100 },
    { ...entry, reference: "F1", entry_type: "funding", amount_npr: 500 },
    { ...entry, reference: "R1", entry_type: "report", amount_npr: 300, document_url: "/api/media/report.pdf" },
    { ...entry, reference: "E3", recorded_on: "2024-12-01", amount_npr: 75 },
  ]} />)
  expect(screen.getAllByRole("heading", { hidden: true })).toHaveLength(2)
  const totals = [...document.querySelectorAll("dd")].map(item => item.textContent)
  expect(totals).toEqual([500,225,75].map(value => formatRupees("en",value)))
  expect(screen.getByText(/Supporting PDF/)).toHaveAttribute("href","/api/media/report.pdf")
})

it("groups Nepali reports across the Bikram Sambat year boundary", () => {
  const row: ProjectFinance = { reference: "R1", entry_type: "report", recorded_on: "2025-04-15", amount_npr: 0,
    description: "खर्च", source: "समिति", document_url: "" }
  render(<ProjectHistory locale="ne" entries={[row, { ...row, reference: "R2", recorded_on: "2025-04-10" }]} />)
  expect(screen.getByText("२०८२ वि.सं.")).toBeInTheDocument()
  expect(screen.getByText("२०८१ वि.सं.")).toBeInTheDocument()
  expect(document.querySelectorAll("dd")).toHaveLength(0)
})
