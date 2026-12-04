// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react"
import { expect, it, vi } from "vitest"
import Portal from "./register"
import { apiClient } from "@/lib/api/client"

it("shows the active ceremony and finalizes the amount the admin reviewed", async () => {
  const event = { id: 8, recipient: "Host", kind: "chhewar", host: 2, date: "2026-12-04", gift_cost: null as string | null }
  const base = "communities/ghale"
  const events = base + "/ceremonies"
  const ledger = events + "/8/contributions"
  const data: Record<string, unknown[]> = {
    communities: [{ slug: "ghale", name: "Ghale", nepali_name: "घले", code_prefix: "GH" }],
    [base + "/families"]: [{ id: 2, code: "GH001", representative: "Host" }],
    [events]: [event],
    [ledger]: [{ id: 1, family: 2, contributor: "Representative", amount: "1250.50" }],
  }
  vi.spyOn(apiClient, "get").mockImplementation(async path => structuredClone(data[path]))
  const post = vi.spyOn(apiClient, "post").mockImplementation(async () => {
    event.gift_cost = "100.00"
  })
  vi.spyOn(window, "confirm").mockReturnValue(true)
  try {
    render(<Portal english />)
    const storageKey = "ghormu.ceremony-recorder.v1"
    localStorage.setItem(storageKey, JSON.stringify({ pendingFor: ledger }))
    fireEvent(window, new Event("storage"))
    expect(await screen.findByText("Sync and review this device’s offline entries before handover.")).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Finalize handover" })).toBeNull()
    localStorage.removeItem(storageKey)
    fireEvent(window, new Event("storage"))
    const cost = await screen.findByLabelText("Collective gift cost (NPR)")
    fireEvent.change(cost, { target: { value: "100.00" } })
    fireEvent.click(screen.getByRole("button", { name: "Finalize handover" }))
    expect(await screen.findByRole("button", { name: "Print handover" })).toBeInTheDocument()
    expect(post).toHaveBeenCalledWith(events + "/8/handover", { expected_total: "1250.50", gift_cost: "100.00" })
    expect(screen.getByText(/Net handover/)).toHaveTextContent("1,150.50")
  } finally {
    vi.restoreAllMocks()
  }
})

