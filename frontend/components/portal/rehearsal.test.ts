import { expect, it } from "vitest"
import { splitRoster } from "@/public/recorder/rehearsal.js"

const homes = Array.from({length:110}, (_,i) => ({id:i+1}))
const expected = homes.slice(1).map(h => h.id)
const areas = {2:"other",3:"ghormu",4:"bramrang",5:"arukharka"}
const ceremony = {host:1, readiness:{expected, areas}}

it("gives each invited household one team regardless of download order", () => {
  const groups = splitRoster(ceremony, homes, 4)!
  expect(groups.map(group => group.length)).toEqual([27,27,27,28])
  const ids = groups.flat().map(row => row.home.id)
  expect(ids.slice(0,4)).toEqual([3,4,5,2])
  expect(ids.sort((a,b) => a-b)).toEqual(expected)
  expect(splitRoster({host:1,readiness:{areas,expected:[...expected].reverse()}},
    [...homes].reverse(),4)).toEqual(groups)
})

it("does not assign an incomplete, duplicated or host-inclusive roster", () => {
  for (const list of [null, [], [2,2], [1,2], [111]]) {
    expect(splitRoster({host:1, readiness:{expected:list}},homes,1)).toBeNull()
  }
  for (const count of [0, 2.5, 110]) expect(splitRoster(ceremony,homes,count)).toBeNull()
})
