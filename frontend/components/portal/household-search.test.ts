import { expect, it } from "vitest"
import { householdSearch } from "@/public/recorder/household-search.js"
import { bothNames, suggestName } from "@/public/recorder/names.js"

it("finds one bilingual household in either script and respects corrected spellings", () => {
  expect(suggestName("SUWAS Ghale")).toBe("सुवास घले")
  expect(suggestName("सुवास घले")).toBe("Suwas Ghale")
  expect(bothNames("Suwas", "सुवास")).toBe("Suwas / सुवास")
  const homes = [
    {code:"GH-01",representative:"Suwas Ghale",alternate_name:"सुवास घले"},
    {code:"GH-02",representative:"Suwas",alternate_name:"सुवाश"},
  ]
  const find = householdSearch(homes)
  expect(find("सुवास")).toEqual([homes[0]])
  expect(find("SUWAS gh०१")).toEqual([homes[0]])
  expect(find("सुवाश")).toEqual([homes[1]])
  expect(householdSearch([{representative:"सुवास"}])("suwas")).toHaveLength(1)
})

it("ranks exact household names and codes first and keeps namesakes separate", () => {
  const homes = [
    {code:"GH-01-02",representative:"Dawa Jung",members:["Pema"]},
    {code:"GH-01",representative:"Dawa",aliases:["GH001"]},
    {code:"GH-02",representative:"Dawa",legacy_code:"GH099",branch_name:"Dor"},
  ]
  const find = householdSearch(homes)
  expect(find("gh ०१")).toEqual([homes[1], homes[0]])
  expect(find("Dawa")).toEqual([homes[1], homes[2], homes[0]])
  expect(find("GH००१")).toEqual([homes[1]])
  expect(find("GH०९९")).toEqual([homes[2]])
  expect(find("pema")).toEqual([homes[0]])
  expect(find("dor")).toEqual([homes[2]])
  expect(find("")).toEqual(homes)
})

it("narrows shared names by branch, area or code within the current roster", () => {
  const homes = [{id:1,code:"GH-01"},{id:2,code:"GH-02"}]
  const find = householdSearch(homes, {
    areas:{1:"arukharka",2:"ghormu"},
    search_names:{1:["Maya","Dawa","Lhapen"],2:["Dawa","Dor"]},
  })
  expect(find("Dawa")).toEqual(homes)
  expect(find("Dawa Lhapen")).toEqual([homes[0]])
  expect(find("Dawa GH-०२")).toEqual([homes[1]])
  expect(find("Maya Ghormu")).toEqual([])
  expect(householdSearch(homes)("Maya")).toEqual([])
})
