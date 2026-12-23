// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"
import type { Project, ProjectFinance } from "@/lib/api/content"
import { projectFinances } from "@/lib/project-finances"
import { DevelopmentFinances } from "./development-finances"

const base: Project = {
  id: "1", title: "Water", stage: "completed", summary: "", funding: "", budget_npr: 100,
  spent_npr: 140, spending_source: "Minutes", spending_as_of: "2025-04-15",
  progress: 100, started_on: null, completed_on: null, image_url: "",
}
const record: ProjectFinance = {
  reference: "A1", source: "Council", recorded_on: "2025-04-15", description: "Water supply",
  entry_type: "funding", amount_npr: 50, document_url: "",
}
const sample = [{...base, finances: [
  record,
  {...record, reference:"A2", source: " Council ", amount_npr: 25},
  {...record, reference:"A3", entry_type:"expense" as const, amount_npr: 15, recorded_on:"2025-04-10"},
  {...record, reference:"A4", entry_type:"report" as const, amount_npr: 200},
  {...record, reference:"B1", recorded_on:"2024-01-02", amount_npr: 100},
]}]

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals() })

it("matches balances only for projects reporting both figures and keeps explicit zero", () => {
  const result = projectFinances([
    base, {...base, budget_npr: null, spent_npr: 500},
    {...base, budget_npr: 1000, spent_npr: null}, {...base, budget_npr: 0, spent_npr: 0},
    {...base, budget_npr: null, spending_as_of: null},
  ], "en")
  expect(result).toMatchObject({budget: BigInt(1100), spending: BigInt(640), matched: 2, balance: BigInt(-40),
    budgetCount: 3, spendingCount: 3, overBudget: 1})
})

it("groups funding by year and source and excludes cumulative spending reports", () => {
  const {reports} = projectFinances(sample, "en")
  expect(reports[0]).toMatchObject({year: 2025, funding: BigInt(75), expense: BigInt(15), sources: [["Council",BigInt(75)]]})
  expect(reports[1].expense).toBeNull()
  const ne = projectFinances(sample, "ne")
  expect(ne.reports[0].year).toBe(2082)
  expect(ne.reports[0].expense).toBeNull()
  expect(ne.reports[1].expense).toBe(BigInt(15))
})

it("prints and downloads only the selected year", async () => {
  const print = vi.spyOn(window,"print").mockImplementation(() => {
    const page = document.querySelector("#annual-print")
    expect(page).toHaveTextContent("B1")
    expect(page).not.toHaveTextContent("A1")
  })
  const save = vi.fn(() => "blob:mock")
  vi.stubGlobal("URL", Object.assign(class extends URL {}, { createObjectURL: save, revokeObjectURL: vi.fn() }))
  const click = vi.spyOn(HTMLAnchorElement.prototype,"click").mockImplementation(() => {})
  render(<DevelopmentFinances projects={sample} locale="en" />)
  fireEvent.change(screen.getByLabelText("View year"), {target:{value:"2024"}})
  fireEvent.click(screen.getByText("Print or save PDF"))
  expect(print).toHaveBeenCalledOnce()
  expect(document.querySelector("#annual-print")).toBeNull()
  fireEvent.click(screen.getByText("Download Excel"))
  expect(click).toHaveBeenCalledOnce()
  const reader = new FileReader()
  const content = new Promise<string>(resolve => { reader.onload = () => resolve(String(reader.result)) })
  reader.readAsText(vi.mocked(URL.createObjectURL).mock.calls[0][0] as Blob)
  const xml = await content
  expect(xml).toContain("<v>100.00</v>")
  expect(xml).toContain(">B1</t>")
  expect(xml).not.toContain(">A1</t>")
})
