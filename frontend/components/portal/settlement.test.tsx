// @vitest-environment jsdom
import { expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { apiClient } from "@/lib/api/client"
import { countNotes } from "@/public/recorder/cash.js"
import { Settlement } from "./settlement"

const group = { label: "Desk", collector: "A", basis: {"1": 0}, expected: "105.50", balanced: false, history: [] }
const report = { collectors: [group], finalized_at: null, finalized_by: null, acknowledged_by: null }
const ceremony = { id: 4, date: "2026-12-12", recipient: "Host", gift_cost: null }
const props = { report, ceremony, host: "GH-01", goods: "Rice", base: "communities/ghale/ceremonies/4", writable: true, t: (_: string, en: string) => en }

it("accepts Nepali quantities and rejects partial notes or fractional paise", () => {
  expect(countNotes({50: "२"}, "५.५०")?.total).toBe(BigInt(10550))
  expect(countNotes({50: "1.5"}, "")).toBeNull()
  expect(countNotes({}, "1.001")).toBeNull()
})

it("requires a reason for a shortage and submits the exact receipt basis", async () => {
  const post = vi.spyOn(apiClient, "post").mockResolvedValue(report)
  try {
    render(<QueryClientProvider client={new QueryClient()}><Settlement {...props} /></QueryClientProvider>)
    fireEvent.change(screen.getByLabelText("रु 100"), { target: { value: "१" } })
    expect(screen.getByText(/Short · NPR 5.50/)).toBeVisible()
    const save = screen.getByText("Save cash count")
    fireEvent.click(save)
    expect(post).not.toHaveBeenCalled()
    fireEvent.change(screen.getByLabelText(/Reason for difference/), {target:{value:"Recheck envelope"}})
    fireEvent.click(save)
    await waitFor(() => expect(post).toHaveBeenCalledWith(props.base + "/cash-counts", expect.objectContaining({
      previous: 0, basis: {"1":0}, collector:"A", denominations: {"100":1}, reason:"Recheck envelope",
    })))
  } finally { post.mockRestore() }
})

it("prints bilingual totals and leaves an unacknowledged host pending", () => {
  const print = vi.spyOn(window, "print").mockImplementation(() => {
    const sheet = document.getElementById("settlement-print")!
    expect(sheet).toHaveTextContent("खुद हस्तान्तरण / Net NPR 100.50")
    expect(sheet).toHaveTextContent("बाँकी / Pending")
    expect(sheet).toHaveTextContent("जिन्सी / Goods · Rice")
  })
  try {
    render(<Settlement {...props} ceremony={{...ceremony, gift_cost:"5.00"}}
      report={{...report, finalized_at:"2026-12-12T10:00:00Z"}} />)
    fireEvent.click(screen.getByText("Print bilingual handover"))
    expect(print).toHaveBeenCalledOnce()
    expect(document.getElementById("settlement-print")).toBeNull()
  } finally { print.mockRestore() }
})
