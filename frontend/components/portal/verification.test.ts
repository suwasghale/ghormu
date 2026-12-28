import { expect, it } from "vitest"
import { compareHomes, householdIndex, nameMatch, reviewHouseholds } from "@/public/recorder/verification.js"

type ReviewedHome = { checks: Map<string, unknown[]> }

function register() {
  const families = ["Elder", "Child", "Grandchild"].map((name, i) => ({
    id: i + 1, code: "GH-01-0" + (i + 1), ancestry: 4, representative: name,
    representative_person: name, handover_plan: "plan", verifier_order: [i ? "Elder" : "Child"],
  }))
  const people = families.map((home, i) => ({
    id: home.representative, family: home.id, role: ["cheli", "bhanji", "daughter"][i],
    participation: i === 2 ? "optional" : "independent", married: true, separated: true,
    parents: i ? [families[i - 1].representative] : [],
    lineage_parent: i ? families[i - 1].representative : null,
    exemption_reason: "",
  }))
  const contacts = families.map(home => ({
    family: home.id, recipient: home.representative, residence: "ghormu",
    channel: "manual", phone: "", email: "",
  }))
  return { families, people, contacts, branches: [{ id: 4 }, { id: 5 }] }
}

it("counts households once and accepts manual follow-up, shared members and optional daughters", () => {
  const data = register()
  data.people.push({ ...data.people[1], id: "Sibling", family: 1, participation: "shared", separated: false })
  const rows = reviewHouseholds(data)
  expect(rows).toHaveLength(3)
  for (const row of rows) expect(row.issues.size).toBe(0)
  expect(rows[2].participation).toBe("optional")
  data.people[2].participation = "independent"
  expect(reviewHouseholds(data)[2].issues.has("eligibility")).toBe(true)
})

it("distinguishes an exemption with a reason from missing details and self-verification", () => {
  const data = register()
  data.people[0].participation = "exempt"
  data.people[0].exemption_reason = "Reviewed"
  data.families[1].verifier_order = ["Child", "Unknown"]
  data.contacts[1].channel = "phone"
  data.people[2].parents = []
  const rows = reviewHouseholds(data)
  expect(rows[0].issues.size).toBe(0)
  expect(rows[1].issues).toEqual(new Set(["contact", "handover"]))
  expect(rows[2].issues).toEqual(new Set(["lineage"]))
})

it("flags shared contact details across branches without exposing their values or merging namesakes", () => {
  const data = register()
  data.families[1].representative = " ELDER "
  data.families[2].representative = "Elder"
  data.families[2].ancestry = 5
  data.contacts[1].phone = "+977 980-000-0000"
  data.contacts[2].phone = "९८००००००००"
  const rows = reviewHouseholds(data)
  expect(rows[0].duplicates.get("name")).toEqual(["GH-01-02"])
  expect(rows[2].duplicates.has("name")).toBe(false)
  expect(rows[2].duplicates.get("phone")).toEqual(["GH-01-02"])
  expect(data.families).toHaveLength(3)
})


it("suggests spelling variations within a branch without collapsing namesakes",()=>{
  const data=register()
  data.families[0].representative="Dawa"
  data.families[1].representative="Da wa"
  data.families[2].representative="Dawaa"
  data.families[2].ancestry=5
  expect(nameMatch("Pema","Pmea")).toBe(true)
  expect(nameMatch("Dawa","Dawaa")).toBe(true)
  expect(nameMatch("Dor","Dom")).toBe(false)
  expect(nameMatch("दावा","Dawa")).toBe(false)
  expect(reviewHouseholds(data)[0].duplicates.get("similar")).toEqual(["GH-01-02"])
  expect(data.families).toHaveLength(3)
})

it("finds a family through a partner, parent, former head or Nepali digits",()=>{
  const data=register()
  Object.assign(data.people[0],{name:"Pema"})
  Object.assign(data.people[1],{name:"Dawa",partners:["Grandchild"]})
  Object.assign(data.people[2],{name:"Sarki"})
  const index=householdIndex({...data,changes:[{family:2,previous:"Old name"}]})
  for(const name of ["pema","dawa","sarki","old name","gh-01-02"]) expect(index.get(2)).toContain(name)
})

it("accepts an inherited contribution and flags impossible family links",()=>{
  const data=register()
  Object.assign(data.people[0],{deceased_on:"2025-01-01",participation:"exempt"})
  Object.assign(data.people[1],{role:"bhanja",continued_role:"bhanja",married:false,separated:false})
  expect(reviewHouseholds(data)[1].issues.has("eligibility")).toBe(false)
  data.people[0].parents=["Child"]
  expect(reviewHouseholds(data)[1].issues.has("conflict")).toBe(true)
})

it("previews a recorded split and overlapping ceremonies without modifying either register",()=>{
  const data=register()
  Object.assign(data.families[1],{parent:1})
  const snapshot={...data,contribution_events:{"1":[5,8],"2":[8,9]}}
  const original=structuredClone(snapshot)
  expect(compareHomes(snapshot,1,2)).toEqual({split:true,bothCounted:true,history:{left:2,right:2,overlap:[8]}})
  expect(compareHomes(snapshot,1,1)).toBeNull()
  expect(compareHomes(data,1,2)?.history).toBeNull()
  expect(snapshot).toEqual(original)
})

it("keeps optional parent and email checks separate from eligibility and counts only active homes", () => {
  const data=register()
  data.contacts[1].email="private@example.org"
  const rows=reviewHouseholds(data)
  expect(rows[0].checks.has("cheli")).toBe(true)
  expect(rows[0].checks.has("missingEmail")).toBe(true)
  expect(rows[0].issues.size).toBe(0)
  expect(rows[1].checks.has("emailOff")).toBe(true)
  expect(rows[1].checks.has("missingEmail")).toBe(false)
  expect(rows[2].checks.has("missingEmail")).toBe(false)
  data.people[0].participation="exempt"
  data.people[0].exemption_reason="Reviewed"
  data.contacts[1].channel="email"
  expect(reviewHouseholds(data).every((row:ReviewedHome)=>!row.checks.has("missingEmail") && !row.checks.has("emailOff"))).toBe(true)
})

it("keeps each affected person available when siblings share one household", () => {
  const data=register()
  data.people.push(...["A","B"].map(id=>({...data.people[1],id,family:1,participation:"shared",parents:[]})))
  const rows=reviewHouseholds(data)
  expect(rows.filter((row:ReviewedHome)=>row.checks.has("relationships"))).toHaveLength(1)
  expect(rows[0].checks.get("relationships")).toMatchObject([
    {person:{id:"A"},reason:"linkCheli"},{person:{id:"B"},reason:"linkCheli"},
  ])
})
