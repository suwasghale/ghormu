import { expect, it } from "vitest"
import { participationRows, representativeIndex } from "@/public/recorder/participation.js"

const base = {as_of:"2026-12-26T19:00:00Z"}
const ceremony = {id:1,host:2,date:"2026-12-27",gift_cost:null,readiness:{expected:[1]}}
const states = (rows: {state:string}[]) => rows.map(r=>r.state)

it("separates invitations, exemptions and optional households without guessing past eligibility", () => {
  const snapshot = {...base,participation:[
    {family:1,ceremony:2,status:"exempt"}, {family:1,ceremony:3,status:"optional"},
  ]}
  const events = [ceremony, {...ceremony,id:2}, {...ceremony,id:3}, {...ceremony,id:4,date:"2026-12-28"},
    {...ceremony,id:5,gift_cost:"0"}, {id:6,host:2,date:"2020-01-01"}]
  expect(states(participationRows(snapshot,events,new Map(),1,0,null))).toEqual(["open","exempt","optional","upcoming","closed"])
})

it("uses only the two households in a comparison, including a reverse invitation", () => {
  const events = [ceremony,{...ceremony,id:2,host:1,readiness:{expected:[2]}},{...ceremony,id:3,host:3}]
  const receipts = new Map([[1,[{family:1,amount:"0",items:[{name:"Rice"}]}]]])
  expect(states(participationRows(base,events,receipts,1,2,null))).toEqual(["recorded","open"])
  expect(states(participationRows(base,events,receipts,1,0,null))).toEqual(["recorded","host","open"])
})

it("keeps device-only payments and collisions out of the missing category", () => {
  for (const state of ["pending","review"]) {
    const pack = {eventId:"1",entries:[{family:1,state}]}
    expect(states(participationRows(base,[ceremony],new Map(),1,0,pack))).toEqual([state])
  }
})

it("does not transfer a former representative's name to a separated household", () => {
  const snapshot = {representatives:[{family:1,branch:2,branch_head:"Child",previous:"Elder",representative:"Son"}]}
  expect([...representativeIndex(snapshot).get(2)]).toEqual(["Child"])
  expect([...representativeIndex(snapshot).get(1)]).toEqual(["Elder","Son"])
})
