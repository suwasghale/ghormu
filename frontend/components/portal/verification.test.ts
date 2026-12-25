import { expect, it } from "vitest"
import { reviewHouseholds } from "@/public/recorder/verification.js"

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
