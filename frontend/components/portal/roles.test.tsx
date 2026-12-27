// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"
import { apiClient } from "@/lib/api/client"
import Portal from "./register"

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

it.each(["Collector", "Verifier", "Secretary", "Treasurer", "Auditor"])("limits the %s workspace", async name => {
  const base = "communities/ghale"
  const sources: Record<string, unknown> = {
    communities: [{ slug: "ghale", name: "Ghale", role: name.toLowerCase() }],
    [base + "/families"]: [1, 2, 3].map(id => ({ id, code: "GH0"+id, representative: "House "+id })),
    [base + "/ceremonies"]: [{ id: 1, host: 1, date: "2026-09-02", kind: "marriage", recipient: "Host", gift_cost: null }],
    [base + "/ceremonies/1/contributions"]: [{ id: 1, family: 2, contributor: "Giver", amount: "50.00", revision: 0 }],
    [base + "/ceremonies/1/cash-counts"]: { collectors: [{ label:"Account", collector:"a", basis:{"1":0}, expected:"50.00", balanced:true, history:[] }] },
    [base + "/ceremonies/1/audit"]: [],
  }
  const get = vi.spyOn(apiClient, "get").mockImplementation(async path => structuredClone(path.endsWith("/devices") ? [] : sources[path]))
  render(<Portal english />)
  await screen.findByText("Role · " + name)
  if (name !== "Secretary") await screen.findByText(/Giver/)
  else expect(get.mock.calls.some(([path]) => path.endsWith("/contributions"))).toBe(false)
  expect(get.mock.calls.some(([path]) => path.endsWith("/cash-counts"))).toBe(!["Collector", "Secretary"].includes(name))
  expect(!!screen.queryByText("Start ceremony-day recording")).toBe(["Collector", "Treasurer"].includes(name))
  expect(!!screen.queryAllByText("Record contribution").length).toBe(["Collector", "Treasurer"].includes(name))
  expect(!!screen.queryAllByText("Finalize handover").length).toBe(name === "Verifier")
  expect(!!screen.queryByText("Import households")).toBe(name === "Secretary")
  expect(!!screen.queryByText("Annual reports and comparison")).toBe(["Treasurer", "Auditor"].includes(name))
  expect(screen.queryByText("Community roles and access")).toBeNull()
  expect(screen.queryByText("Backup and recovery")).toBeNull()
})

it("lets an owner grant and revoke a collector for the selected open ceremony", async () => {
  const base = "communities/ghale"
  const path = base + "/roles"
  const event = { id: 1, host: 1, date: "2026-09-02", kind: "marriage", recipient: "Host", gift_cost: null }
  const sources: Record<string, unknown> = {
    communities: [{ slug: "ghale", name: "Ghale", role: "owner" }],
    [base + "/families"]: [{ id: 1, code: "GH01", representative: "Host" }],
    [base + "/ceremonies"]: [{ ...event, id: 2, gift_cost: "10" }, event],
    [base + "/ceremonies/1/contributions"]: [],
    [base + "/ceremonies/1/cash-counts"]: { collectors: [] },
    [base + "/accounts"]: { accounts: [], requests: [] },
    [path]: [],
  }
  const grant = { email: "team@example.com", role: "collector", ceremony: 1 }
  vi.stubGlobal("confirm", () => true)
  vi.spyOn(apiClient, "get").mockImplementation(async url => structuredClone(url.endsWith("/devices") ? [] : sources[url]))
  const post = vi.spyOn(apiClient, "post").mockImplementation(async url => {
    sources[path] = [{ ...grant, id: 5, granted_at: event.date, revoked_at: url === path ? null : event.date }]
    return {}
  })
  render(<Portal english />)
  expect(await screen.findByText("Start ceremony-day recording")).toHaveAttribute("href", "/recorder/index.html?community=ghale&event=1&lang=en&mode=day")
  fireEvent.click(screen.getByRole("button",{name:"More"}))
  fireEvent.click(await screen.findByText("Community roles and access"))
  fireEvent.change(await screen.findByLabelText("Team account email"), { target: { value: grant.email } })
  const select = screen.getByLabelText("Assigned ceremony") as HTMLSelectElement
  expect(select.options).toHaveLength(2)
  fireEvent.change(select, { target: { value: "1" } })
  fireEvent.click(screen.getByText("Grant role"))
  await waitFor(() => expect(post).toHaveBeenCalledWith(path, grant))
  fireEvent.click(await screen.findByText("Revoke role"))
  await waitFor(() => expect(post).toHaveBeenCalledWith(path + "/5/revoke", {}))
  await screen.findByText(/Revoked ·/)
})

it("blocks handover until the owner reconciles an unavailable phone", async () => {
  const base = "communities/ghale"
  const path = base + "/ceremonies/1/devices"
  const sources: Record<string, unknown> = {
    communities: [{ slug: "ghale", name: "Ghale", role: "owner" }],
    [base + "/families"]: [{id:1, code:"GH01", representative:"Host"}, {id:2,code:"GH02",representative:"House"}],
    [base + "/ceremonies"]: [{id:1,host:1,date:"2026-09-02",kind:"marriage", recipient:"Host",gift_cost:null,
      readiness:{expected:[2],invitations:{sent:1},present:0,attending:0,absent:0,requests:0}}],
    [base + "/ceremonies/1/contributions"]: [{id:1,family:2,amount:"100",contributor:"Giver", revision:0}],
    [base + "/accounts"]: { accounts: [], requests: [] },
    [base + "/ceremonies/1/cash-counts"]: { collectors: [{ label:"Account", collector:"a", basis:{"1":0}, expected:"100.00", balanced:true, history:[] }] },
    [path]: [{id:7,label:"Desk",finished_at:null}],
  }
  vi.stubGlobal("prompt", () => "Checked paper receipts")
  vi.stubGlobal("confirm", () => true)
  vi.spyOn(apiClient,"get").mockImplementation(async url => structuredClone(sources[url]))
  const post = vi.spyOn(apiClient,"post").mockImplementation(async () => {
    sources[path] = [{id:7,label:"Desk",finished_at:"2026-09-02T06:00:00Z",released:true}]
    return {}
  })
  render(<Portal english />)
  fireEvent.click(await screen.findByRole("button",{name:"Handover"}))
  await screen.findByText("Awaiting finish · 1 / 1")
  expect(screen.queryByText("Finalize handover")).toBeNull()
  const put = vi.spyOn(apiClient,"put").mockImplementation(async () => {
    sources[path] = [{id:7,label:"Desk",finished_at:null,assigned_families:[2]}]
    return sources[path]
  })
  fireEvent.click(screen.getByText("Household assignments"))
  fireEvent.click(screen.getByText("Assign households"))
  fireEvent.click(screen.getByText("Redistribute across open phones"))
  fireEvent.click(screen.getByText("Save assignments"))
  await screen.findByText("Saved. Sync each phone to receive the list.")
  expect(put).toHaveBeenCalledWith(path,{phones:[{device:7,previous:[],families:[2]}]})
  fireEvent.click(screen.getByText("Release unavailable phone"))
  await screen.findByText("Finalize handover")
  expect(post).toHaveBeenCalledWith(path,{action:"release",device:7,reason:"Checked paper receipts"})
})
