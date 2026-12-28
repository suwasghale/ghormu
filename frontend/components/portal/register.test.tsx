// @vitest-environment jsdom
import { fireEvent, render, screen, within } from "@testing-library/react"
import { expect, it, vi } from "vitest"
import { renderReadiness } from "@/public/recorder/readiness.js"
import Portal from "./register"
import { apiClient } from "@/lib/api/client"
import { printHandover, printRegister } from "@/public/recorder/exports.js"
import { assignmentCoverage } from "./preparation"
import { commonAmounts } from "@/public/recorder/cash.js"
import { inYear } from "@/public/recorder/exchange.js"

it("switches BS years on Baisakh 1 while keeping the AD year selectable", () => {
  expect(inYear("2026-04-13", "bs-2082")).toBe(true)
  expect(inYear("2026-04-14", "bs-2082")).toBe(false)
  expect(inYear("2026-04-14", "bs-2083")).toBe(true)
  expect(inYear("2026-04-14", "2026")).toBe(true)
})

it("compares only earlier exchanges between the selected household and host without setting a price", async () => {
  const base = "communities/ghale"
  const current = { id: 3, host: 1, date: "2026-09-02", kind: "marriage", recipient: "New", readiness:{invitations:{sent:2},areas:{2:"ghormu"},search_names:{2:["Maya"]},requests:0,expected:[2,3]}, gift_cost: null }
  const sources: Record<string, unknown> = {
    communities: [{ slug: "ghale", name: "Ghale" }],
    [base + "/accounts"]: { accounts: [], requests: [] },
    [base + "/families"]: [1, 2, 3, 4, 5].map(id => ({ id, code: "GH0"+id, representative: "House "+id })),
    [base + "/ceremonies"]: [current],
    [base + "/ceremonies/3/contributions"]: [4,5].map(id=>({id, family:id, contributor:"Person "+id, amount:"250.50",revision:1})),
    [base + "/ceremonies/3/cash-counts"]: { collectors: [] },
    [base + "/history"]: {
      ceremonies: [current, { ...current, id: 1, date: "2025-05-02", host: 2 }, { ...current, id: 2, date: "2025-09-04" }],
      contributions: [
        { ceremony: 1, family: 1, amount: "100.50" },
        { ceremony: 2, family: 2, amount: "0", items: [{ name: "Rice", unit: "kg", quantity: "2.000" }] },
        { ceremony: 3, family: 2, amount: "999.00" },
        { ceremony: 1, family: 3, amount: "777.00" },
      ],
    },
  }
  vi.spyOn(apiClient, "get").mockImplementation(async path => structuredClone(path.endsWith("/devices") ? [{id:7,label:"North",synced_at:null,finished_at:null},{id:8,label:"South",synced_at:"2026-12-10T10:00:00Z",finished_at:"2026-12-10T10:03:00Z"}] : sources[path]))
  try {
    render(<Portal english />)
    const summary = await screen.findByText(/Collection dashboard/)
    expect(summary).toHaveTextContent("2 homes left")
    fireEvent.click(summary)
    const dashboard = within(summary.parentElement!)
    expect(await dashboard.findByText(/Still open/)).toHaveTextContent("1 / 2")
    expect(dashboard.getByText(/Last sync · Not confirmed/)).toBeVisible()
    expect(dashboard.getByText(/Last sync · .*15:45 NPT/)).toBeVisible()
    fireEvent.click(dashboard.getByText(/Ghormu · 1 \/ 1 remaining/))
    expect(dashboard.getByText("GH02 · House 2")).toBeVisible()
    fireEvent.click(await screen.findByText("Add contribution online"))
    fireEvent.change(screen.getByLabelText("Find contributing household"), { target: { value: "GH04" } })
    expect(screen.getByText("Already recorded. Check the receipt.")).toBeVisible()
    fireEvent.change(screen.getByLabelText("Find contributing household"), { target: { value: "Maya Ghormu" } })
    expect(within(screen.getByLabelText("Contributing family")).queryByText(/House 3/)).toBeNull()
    fireEvent.click(screen.getByRole("button",{name:/GH02.*Maya/}))
    expect(screen.getByLabelText("Contributing family")).toHaveValue("2")
    fireEvent.click(screen.getByRole("button",{name:/Use representative/}))
    expect(screen.getByLabelText("Contributor name")).toHaveValue("House 2")
    expect(await screen.findByText(/Last received/)).toHaveTextContent("100.50")
    expect(screen.getByText(/Last given/)).toHaveTextContent("Rice × 2 kg")
    expect(screen.queryByText(/999.00|777.00/)).toBeNull()
    const cash = screen.getByLabelText("Cash received (NPR)")
    expect(cash).toHaveValue(null)
    fireEvent.click(screen.getByRole("button",{name:"NPR 250.50"}))
    expect(cash).toHaveValue(250.5)
    fireEvent.change(cash, { target:{value:"500"} })
    fireEvent.click(screen.getByRole("button",{name:"Families"}))
    expect(cash).not.toBeVisible()
    expect(screen.getByRole("link", {name:"Register related households"})).toBeVisible()
    expect(screen.getByText("Import households")).not.toBeVisible()
    fireEvent.click(screen.getByText("Family setup, import and checks"))
    expect(screen.getByText("Import households")).toBeVisible()
    fireEvent.change(screen.getByLabelText("Find a family"), { target:{value:"GH०२"} })
    expect(screen.getByRole("link",{name:/House 2/})).toHaveAttribute("href",expect.stringContaining("#2"))
    expect(screen.queryByRole("link",{name:/House 3/})).toBeNull()
    fireEvent.click(screen.getByRole("button",{name:"Events"}))
    expect(cash).toBeVisible()
    expect(cash).toHaveValue(500)
    fireEvent.click(screen.getByText(/Ceremony preparation/))
    fireEvent.click(screen.getByRole("button",{name:"Review phones and assignments"}))
    expect(await screen.findByRole("button",{name:"Assign households"})).toBeVisible()
    fireEvent.click(screen.getByRole("button",{name:/^Receipts/}))
    expect(cash).toHaveValue(500)
  } finally {
    vi.restoreAllMocks()
  }
})

it("keeps the linked community and ceremony across email review, collection and settlement", async () => {
  const base="communities/tamang"
  const event={id:42,host:1,kind:"marriage",recipient:"Second",date:"2027-01-16",gift_cost:null}
  const sources:Record<string,unknown>={
    communities:[{slug:"ghale",name:"Ghale"},{slug:"tamang",name:"Tamang",role:"owner"}],
    [base+"/accounts"]:{accounts:[],requests:[]},
    [base+"/families"]:[{id:1,code:"TM01",representative:"Parent"},{id:2,code:"TM02",representative:"Child"}],
    [base+"/ceremonies"]:[{...event,id:1,recipient:"First"},event],
    [base+"/ceremonies/42/contributions"]:[{id:4,family:2,revision:1,amount:"50.00",contributor:"Child"}],
    [base+"/ceremonies/42/cash-counts"]:{collectors:[]},
    [base+"/dashboard"]:{as_of:"2027-01-14T12:00:00Z",active:2,registered:2,roles:{},areas:{},drafts:[],
      events:[{...event,has_notice:true,host:"Parent",starts_at:"10:30:00",venue:"Hall",
        invitations:{sent:7,manual:1,failed:2,unknown:1,queued:3,sending:2},contributed:1,corrections:0}]},
  }
  const prior=window.location.href
  window.history.replaceState(null,"","/portal?community=tamang&event=42&lang=en")
  vi.spyOn(apiClient,"get").mockImplementation(async path=>structuredClone(path.endsWith("/devices")?[]:sources[path]))
  try {
    render(<Portal english/>)
    const notice=await screen.findByRole("button",{name:"Sagun & email"})
    expect(screen.getByLabelText("Choose ceremony")).toHaveValue("42")
    fireEvent.click(screen.getByRole("button", {name:"नेपाली"}))
    expect(window.location.search).toBe("?community=tamang&event=42&lang=ne")
    fireEvent.click(screen.getByRole("button", {name:"English"}))
    expect(screen.getByLabelText("Choose ceremony")).toHaveValue("42")
    expect(screen.getByText("Start ceremony-day recording")).toHaveAttribute("href",expect.stringContaining("community=tamang&event=42"))
    expect(screen.getByText("Check offline readiness")).toHaveAttribute("href","/recorder/index.html?community=tamang&lang=en&event=42#offline-check")
    const preparation = await screen.findByText(/Ceremony preparation/)
    fireEvent.click(preparation)
    const checklist = within(preparation.parentElement!)
    expect(await checklist.findByText("Notice confirmed.")).toBeVisible()
    expect(checklist.getByText(/Email accepted 7/)).toHaveTextContent("Queued 5 · Check contacts 4")
    expect(checklist.getByText("Review priority")).toHaveAttribute("href","/recorder/tree.html?community=tamang&lang=en&host=1#handover-plan")
    expect(checklist.getByText("Test this phone")).toHaveAttribute("href","/recorder/index.html?community=tamang&lang=en&event=42#offline-check")
    expect(notice).toBeVisible()
    fireEvent.click(checklist.getByText("Review notice"))
    const panel=within(await screen.findByRole("region",{name:"Sagun and invitations"}))
    expect(await panel.findByText("10:30 NPT · Hall")).toBeVisible()
    expect(panel.getByText("Pending").parentElement).toHaveTextContent("5")
    expect(panel.getByText("Needs review").parentElement).toHaveTextContent("4")
    expect(panel.getByText("View invitation details")).toHaveAttribute("href","/recorder/tree.html?community=tamang&lang=en&event=42#sagun")
    fireEvent.click(panel.getByText("View receipts"))
    fireEvent.click(screen.getByText("Review settlement and handover"))
    expect(screen.getByRole("region",{name:"Handover checklist"})).toBeVisible()
  } finally {
    window.history.replaceState(null,"",prior)
    vi.restoreAllMocks()
  }
})

it("does not substitute another community when a saved ceremony link loses access",async()=>{
  const prior=window.location.href
  window.history.replaceState(null,"","/portal?community=tamang&event=42")
  const get=vi.spyOn(apiClient,"get").mockResolvedValue([{slug:"ghale",name:"Ghale"}])
  try {
    render(<Portal english/>)
    expect(await screen.findByText("This community is unavailable.")).toBeVisible()
    expect(get.mock.calls.map(([path])=>path)).toEqual(["communities"])
  } finally {
    window.history.replaceState(null,"",prior)
    vi.restoreAllMocks()
  }
})

it("prints a Nepali settlement with exact goods totals separate from cash", () => {
  const print = vi.spyOn(window, "print").mockImplementation(() => {})
  const rice = (quantity: string, unit: string) => ({ name: "चामल", quantity, unit })
  const rows = [
    { family: 2, amount: "100.50", items: [rice("0.125", "kg")] },
    { family: 3, amount: "0", items: [rice("0.250", "kg"), rice("1", "bag")] },
  ]
  try {
    printRegister((ne: string) => ne, "ghale", {
      id: 1, host: 1, day: "२ माघ २०८३", kind: "marriage", recipient: "Host",
      gift_cost: "20.25", verifier_label: "Verifier", received_by_name: "Receiver",
      acknowledged_at: "2027-01-16T10:00:00Z",
    }, rows, [])
    const report = document.getElementById("ceremonyPrint")
    for (const text of ["२ माघ २०८३", "चामल × 0.375 kg", "चामल × 1 bag", "80.25", "Verifier", "Receiver"]) {
      expect(report).toHaveTextContent(text)
    }
    expect(print).toHaveBeenCalledOnce()
  } finally {
    window.dispatchEvent(new Event("afterprint"))
    print.mockRestore()
  }
})

it.each([false,true])("finalizes the reviewed amount with delegation %s", async delegated => {
  const event = { id: 8, recipient: "Host", kind: "chhewar", host: 2, date: "2026-12-04", gift_cost: null as string | null,
    requires_verifier:true, verifier_label:"",
    verifiers:[{id:9,priority:1,name:"First",code:"GH002"},{id:10,priority:2,name:"Second",code:"GH003"},{id:10,priority:2,name:"Helper",code:"GH004",principal:"Second",grant:"test-grant"}] }
  const base = "communities/ghale"
  const events = base + "/ceremonies"
  const ledger = events + "/8/contributions"
  const data: Record<string, unknown> = {
    communities: [{ slug: "ghale", name: "Ghale", nepali_name: "घले", code_prefix: "GH" }],
    [base + "/families"]: [{ id: 2, code: "GH001", representative: "Host" }],
    [events]: [event],
    [events + "/8/cash-counts"]: { collectors: [{ label:"Account", collector:"a", basis:{"1":0}, expected:"1250.50", balanced:true, history:[] }] },
    [ledger]: [{ id: 1, family: 2, contributor: "Representative", amount: "1250.50" }],
  }
  vi.spyOn(apiClient, "get").mockImplementation(async path => structuredClone(path.endsWith("/devices") ? [] : path.endsWith("/accounts") ? { accounts: [], requests: [] } : data[path]))
  const post = vi.spyOn(apiClient, "post").mockImplementation(async () => {
    event.gift_cost = "100.00"
    event.verifier_label=(delegated ? "Helper · GH004 → " : "")+"Second · GH003 (#2)"
  })
  vi.spyOn(window, "confirm").mockReturnValue(true)
  try {
    render(<Portal english />)
    fireEvent.click(await screen.findByRole("button",{name:"Handover"}))
    const storageKey = "ghormu.ceremony-recorder.v1"
    localStorage.setItem(storageKey, JSON.stringify({ pendingFor: ledger }))
    fireEvent(window, new Event("storage"))
    expect(await screen.findByText("Sync and review this device’s offline entries before handover.")).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Finalize handover" })).toBeNull()
    localStorage.removeItem(storageKey)
    fireEvent(window, new Event("storage"))
    const cost = await screen.findByLabelText("Collective gift cost (NPR)")
    fireEvent.change(screen.getByLabelText("Handover verifier"),{target:{value:delegated?"10/test-grant":"10"}})
    fireEvent.click(screen.getByLabelText(/selected person is present/))
    const count = screen.getByLabelText(/Cash counted before gift costs/)
    fireEvent.change(count, { target: { value: "1250" } })
    fireEvent.click(screen.getByLabelText(/All devices synced/))
    fireEvent.change(cost, { target: { value: "1250.51" } })
    expect(screen.getByText("Gift cost exceeds the collection.")).toBeInTheDocument()
    expect(cost).toBeInvalid()
    fireEvent.change(cost, { target: { value: "100.00" } })
    expect(screen.getByText("Cash to hand over · NPR 1150.50")).toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: "Finalize handover" }))
    expect(post).not.toHaveBeenCalled()
    expect(screen.getByText("Cash does not match the register.")).toBeInTheDocument()
    fireEvent.change(count, { target: { value: "1250.50" } })
    fireEvent.click(screen.getByRole("button", { name: "Finalize handover" }))
    const print = vi.spyOn(window, "print").mockImplementation(() => {})
    const copy = await screen.findByRole("button", { name: "Print handover" })
    expect(copy).toBeEnabled()
    fireEvent.click(copy)
    const sheet = document.getElementById("ceremonyPrint")
    expect(sheet).toHaveTextContent(event.verifier_label)
    expect(sheet).toHaveTextContent("NPR 1,150.50")
    expect(sheet).not.toHaveTextContent("Account")
    expect(print).toHaveBeenCalledOnce()
    window.dispatchEvent(new Event("afterprint"))
    expect(post).toHaveBeenCalledWith(events + "/8/handover", { expected_total: "1250.50", gift_cost: "100.00", verifier:"10", present:"true", ...(delegated?{grant:"test-grant"}:{}) })
    expect(screen.getByText(/Verified by/)).toHaveTextContent(delegated?"Helper · GH004 → Second":"Second · GH003")
    expect(screen.getByText("Ask the host to confirm receipt.")).toBeInTheDocument()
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
  vi.spyOn(apiClient, "get").mockImplementation(async url => structuredClone(url.endsWith("/accounts") ? { accounts: [], requests: [] } : data[url]))
  const post = vi.spyOn(apiClient, "post").mockImplementation(async () => {
    data[path] = [{ id: 3, contributor: "Original", family: 2, revision: 1, amount: "110.25" }]
    data[base + "/7/audit"] = [{ action: "corrected", actor: "Admin", reason: "Counted again", amount: "110.25",
      previous_amount: "100.00", previous_contributor: "Original", contributor: "Original", family: "GH002", revision: 1 }]
  })
  vi.spyOn(window, "confirm").mockReturnValue(true)
  try {
    render(<Portal english />)
    const search = await screen.findByRole("searchbox",{name:"Search receipts"})
    fireEvent.change(search,{target:{value:"missing"}})
    expect(screen.getByText("No matching receipts.")).toBeVisible()
    expect(screen.queryByRole("button",{name:"Correct"})).toBeNull()
    fireEvent.change(search,{target:{value:"GH००२"}})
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

it("links a verified member, approves a request and revokes household access", async () => {
  const base = "communities/ghale"
  const family = { id: 2, code: "GH002", representative: "Visitor" }
  const account = { id: 8, family, email: "family@example.org" }
  const data: Record<string, unknown> = {
    communities: [{ slug: "ghale", name: "Ghale" }],
    [base + "/families"]: [family],
    [base + "/ceremonies"]: [],
    [base + "/accounts"]: { accounts: [], requests: [] },
  }
  vi.spyOn(apiClient, "get").mockImplementation(async url => structuredClone(data[url]))
  vi.spyOn(window, "confirm").mockReturnValue(true)
  const post = vi.spyOn(apiClient, "post").mockImplementation(async url => {
    const request = { id: 6, access: account, expected_revision: 0, reason: "Cash counted", contributor: "New", amount: "120",
      entry: { family, contributor: "Old", amount: "100", revision: 0, ceremony: { id: 3, date: "2026-11-01", recipient: "Host", closed: false } } }
    data[base + "/accounts"] = { accounts: url.endsWith("revoke") ? [] : [account], requests: url.endsWith("accounts") ? [request] : [] }
  })
  try {
    render(<Portal english />)
    fireEvent.click(await screen.findByRole("button",{name:"More"}))
    fireEvent.click(await screen.findByText(/Family accounts and requests/))
    fireEvent.change(await screen.findByLabelText("Household code"), { target: { value: "2" } })
    fireEvent.change(screen.getByLabelText("Verified account email"), { target: { value: account.email } })
    fireEvent.click(screen.getByText("Grant access"))
    fireEvent.click(await screen.findByText("Approve and correct"))
    expect(post).toHaveBeenCalledWith(base + "/accounts", { family: 2, email: account.email })
    expect(post).toHaveBeenCalledWith(base + "/requests/6/review", { decision: "approved" })
    await vi.waitFor(() => expect(screen.getByText("Revoke access")).toBeEnabled())
    fireEvent.click(screen.getByText("Revoke access"))
    expect(post).toHaveBeenCalledWith(base + "/accounts/8/revoke", {})
    await vi.waitFor(() => expect(screen.queryByText("Revoke access")).toBeNull())
  } finally {
    vi.restoreAllMocks()
  }
})

it("shows synced household progress and opens the BS calendar and correction queue", async () => {
  const base = "communities/ghale"
  const sources: Record<string, unknown> = {
    communities: [{ slug: "ghale", name: "Ghale" }],
    [base + "/accounts"]: { accounts: [], requests: [] },
    [base + "/families"]: [],
    [base + "/ceremonies"]: [],
    [base + "/dashboard"]: {
      as_of: "2026-04-14T00:00:00Z", active: 3, registered: 4, roles: { main: 3 }, areas: { unknown: 3 },
      drafts: [{ recipient: "Draft", host: "House A", date: null }],
      events: [{ id: 3, host: "House B", recipient: "Child", date: "2026-04-14", closed: true,
        acknowledged: false, invitations: { sent: 1, manual: 1 }, expected: 1, present: 1, absent: 0,
        contributed: 1, outside: 1, corrections: 1 }],
    },
  }
  vi.spyOn(apiClient, "get").mockImplementation(async path => structuredClone(path.endsWith("/devices") ? [] : sources[path]))
  const key = "ghormu.ceremony-recorder.v1"
  localStorage.setItem(key, JSON.stringify({ pendingFor: base + "/ceremonies/3/contributions" }))
  try {
    render(<Portal english />)
    fireEvent.click(await screen.findByRole("button",{name:"Overview"}))
    expect(await screen.findByText(/Unsynced recorder/)).toBeInTheDocument()
    fireEvent.click(await screen.findByText("Ceremony calendar"))
    const month = screen.getByLabelText("Calendar month") as HTMLSelectElement
    const baisakh = Array.from(month.options).find(o => o.text.endsWith("२०८३") && o.text.startsWith("वैशाख"))
    fireEvent.change(month, { target: { value: baisakh!.value } })
    expect(screen.getByRole("button", { name: /१ वैशाख २०८३ .*Child/ })).toBeInTheDocument()
    const calendar = within(month.closest("details")!)
    expect(calendar.getByRole("progressbar")).toHaveAttribute("max", "2")
    expect(calendar.getByRole("progressbar")).toHaveAttribute("value", "1")
    fireEvent.click(screen.getByRole("button", { name: /Correction requests.*1/ }))
    expect(document.getElementById("family-accounts")).toHaveAttribute("open")
  } finally {
    localStorage.removeItem(key)
    vi.restoreAllMocks()
  }
})

it("keeps off-list gifts, conflicts and a retried upload out of the invited count", () => {
  const root = document.createElement("div")
  const ceremony = { readiness: { expected: [2,3,4], invitations: {sent:2, manual:1}, present:1, absent:0, attending:2, requests:1 } }
  const synced = [{ family: 2, amount: "90.25" }, { family: 5, amount: "9.75" }]
  const entries = [
    { family: 2, state: "pending", amount: "90.25" },
    { family: 3, state: "pending", amount: "0", items: [{name:"Rice",quantity:"2.500",unit:"kg"}] },
    { family: 4, state: "review", amount: "200" },
  ]
  renderReadiness(root, ceremony, [{id:4,code:"GH04",representative:"Remaining"}], synced, (_ne:string,en:string)=>en, {entries})
  expect(root).toHaveTextContent("2 / 3 invited households recorded")
  expect(root).toHaveTextContent("GH04 · Remaining")
  expect(root).toHaveTextContent("Outside the invitation list · 1")
  expect(root).toHaveTextContent("Provisional total · NPR 100.00 · Rice × 2.5 kg")
  expect(root).toHaveTextContent("Conflicts 1")
  expect(root).toHaveTextContent("Pending family requests · 1")
})

it("counts distinct households and excludes disputed, corrected and item-only receipts", () => {
  const rows = ["500","500.00","200","300","0","0"].map((amount,family)=>({family,amount}))
  const pending = [{family:6,amount:"200",state:"pending"},{family:3,amount:"300",state:"pending"}]
  expect(commonAmounts(rows,pending)).toEqual(["200.00","500.00"])
  expect(commonAmounts(rows,[...pending,{family:0,amount:"500",state:"review"}],[{family:2}])).toEqual([])
})

it("prints a private Nepali copy only after closure and keeps goods separate from cash", () => {
  const print = vi.spyOn(window, "print").mockImplementation(() => {})
  const ne = (text:string) => text
  const rows = [{family:2,contributor:"Private giver",amount:"0.00",items:[{name:"Rice",quantity:"10.000",unit:"kg"}]}]
  const event = {id:7,host:1,recipient:"Host",day:"१ माघ २०८३",kind:"marriage",gift_cost:null}
  try {
    printHandover(ne,"tamang",event,rows,[])
    expect(print).not.toHaveBeenCalled()
    printHandover(ne,"tamang",{...event,gift_cost:"0.00",received_by_name:"Receiver",
      acknowledged_at:"2026-12-10T00:00:00Z"},rows,[])
    const sheet = document.getElementById("ceremonyPrint")
    for (const text of ["tamang","१ माघ २०८३","रु. ०.००","10 kg","Receiver","NPT","बुझाउने प्रतिनिधिको हस्ताक्षर"]) {
      expect(sheet).toHaveTextContent(text)
    }
    expect(sheet).not.toHaveTextContent("Private giver")
    expect(print).toHaveBeenCalledOnce()
  } finally {
    window.dispatchEvent(new Event("afterprint"))
    print.mockRestore()
  }
})

it("checks only outstanding invited homes against open recording phones", () => {
  const phone = {finished_at:null, released:false, assigned_families:[1,2,3]}
  expect(assignmentCoverage([1,2,3,4,5],new Set([1]),[
    phone, {...phone,assigned_families:[2,6]},
    {...phone,finished_at:"2026-12-28",assigned_families:[4]},
    {...phone,released:true,assigned_families:[5]},
  ])).toEqual({open:2,remaining:4,unassigned:2,overlaps:1})
})
