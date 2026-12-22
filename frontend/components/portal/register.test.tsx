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


it("corrects an open entry and reviews the private audit log", async () => {
  const base = "communities/ghale/ceremonies"
  const path = base + "/7/contributions"
  const data: Record<string, unknown[]> = {
    communities: [{ slug: "ghale", name: "Ghale" }],
    "communities/ghale/families": [{ id: 2, code: "GH002", representative: "Visitor" }],
    [base]: [{ id: 7, recipient: "Host", kind: "marriage", date: "2026-10-14", gift_cost: null }],
    [path]: [{ id: 3, contributor: "Original", family: 2, revision: 0, amount: "100.00" }],
    [base + "/7/audit"]: [],
  }
  vi.spyOn(apiClient, "get").mockImplementation(async url => structuredClone(data[url]))
  const post = vi.spyOn(apiClient, "post").mockImplementation(async () => {
    data[path] = [{ id: 3, contributor: "Original", family: 2, revision: 1, amount: "110.25" }]
    data[base + "/7/audit"] = [{ action: "corrected", actor: "Admin", reason: "Counted again", amount: "110.25",
      previous_amount: "100.00", previous_contributor: "Original", contributor: "Original", family: "GH002", revision: 1 }]
  })
  vi.spyOn(window, "confirm").mockReturnValue(true)
  try {
    render(<Portal english />)
    fireEvent.click(await screen.findByRole("button", { name: "Correct" }))
    fireEvent.change(screen.getByLabelText("Correct amount (NPR)"), { target: { value: "110.25" } })
    fireEvent.change(screen.getByLabelText("Reason for correction"), { target: { value: "Counted again" } })
    fireEvent.click(screen.getByText("Save correction"))
    expect(await screen.findByText("Revision 1")).toBeInTheDocument()
    expect(post).toHaveBeenCalledWith(path + "/3/corrections", expect.objectContaining({
      expected_revision: 0, amount: "110.25", reason: "Counted again", request_id: expect.any(String),
    }))
    fireEvent.click(screen.getByText("Ceremony audit log"))
    expect(await screen.findByText(/Counted again/)).toBeInTheDocument()
  } finally {
    vi.restoreAllMocks()
  }
})
