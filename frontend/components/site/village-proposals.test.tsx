// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { apiClient } from "@/lib/api/client"
import { VillageProposals } from "./village-proposals"

const item = {id:"1",title:"Tap",location:"Village",description:"Water supply",decision:"open",support:2}
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  localStorage.clear()
})

it("supports and withdraws an open vote, and keeps private submissions out of storage", async () => {
  vi.stubGlobal("fetch",vi.fn(async () => Response.json([item,{...item,id:"2",title:"School",decision:"approved"}])))
  let supported: string[] = []
  const proposals: unknown[] = []
  vi.spyOn(apiClient,"get").mockImplementation(async () => ({eligible:true,supported,proposals}))
  const post = vi.spyOn(apiClient,"post").mockImplementation(async (path,body) => {
    if (path.endsWith("vote")) supported = (body as {support:boolean}).support ? ["1"] : []
    else proposals.push({...item,id:"3",title:"Unpublished idea",decision:"pending"})
  })
  render(<VillageProposals locale="en" />)
  await screen.findByText("1. Tap")
  fireEvent.click(screen.getByText("Propose or vote"))
  fireEvent.click(await screen.findByRole("button",{name:"Support"}))
  expect(post).toHaveBeenCalledWith("content/proposals/1/vote",{support:true})
  fireEvent.click(await screen.findByRole("button",{name:"Withdraw support"}))
  expect(post).toHaveBeenCalledWith("content/proposals/1/vote",{support:false})
  await screen.findByRole("button",{name:"Support"})
  fireEvent.click(screen.getByText("Suggest a project"))
  for(const [name,value] of [["Project title","Unpublished idea"],["Location","Upper"],["What needs to change and who would benefit?","More taps"]]){
    fireEvent.change(screen.getByLabelText(name),{target:{value}})
  }
  fireEvent.click(screen.getByText("Submit for review"))
  expect(await screen.findByText(/Unpublished idea/)).toBeInTheDocument()
  await waitFor(() => expect(localStorage.getItem("ghormu.proposals.public.v1")).toContain("School"))
  expect(JSON.stringify(localStorage)).not.toContain("Unpublished idea")
})

it("shows saved results with voting disabled offline", async () => {
  localStorage.setItem("ghormu.proposals.public.v1",JSON.stringify([item]))
  vi.stubGlobal("fetch",vi.fn().mockRejectedValue(new Error("offline")))
  render(<VillageProposals locale="en" />)
  await screen.findByText(/Saved public results/)
  expect(screen.getByText("Propose or vote")).toBeDisabled()
  expect(screen.getByText("1. Tap")).toBeInTheDocument()
})

it("shares tied ranks and excludes approved projects from open rankings", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json([
    { ...item, id: "4", title: "Bridge", decision: "approved", support: 5 },
    item,
    { ...item, id: "2", title: "School" },
    { ...item, id: "3", title: "Trail", support: 1 },
  ])))
  render(<VillageProposals locale="en" />)
  await screen.findByText("1. Tap")
  expect(screen.getByText("1. School")).toBeInTheDocument()
  expect(screen.getByText("3. Trail")).toBeInTheDocument()
  expect(screen.getByText("Bridge")).toBeInTheDocument()
})
