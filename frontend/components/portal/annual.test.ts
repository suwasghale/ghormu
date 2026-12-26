import { expect, it } from "vitest"
import { annualTotals, reportYear } from "@/public/recorder/annual.js"

it("changes fiscal and calendar years on different BS boundaries", () => {
  expect(reportYear("2026-04-13", "bs")).toBe(2082)
  expect(reportYear("2026-04-14", "bs")).toBe(2083)
  expect(reportYear("2026-07-16", "fy")).toBe(2082)
  expect(reportYear("2026-07-17", "fy")).toBe(2083)
  expect(reportYear("2026-07-17", "ad")).toBe(2026)
})

const snapshot = {
  as_of: "2026-07-18T18:20:00Z",
  families: [{id: 1}, {id: 2}, {id: 3}],
  ceremonies: [
    {id: 1, host: 1, date: "2026-07-17", gift_cost: "20.05"},
    {id: 2, host: 2, date: "2026-07-19", gift_cost: null},
    {id: 3, host: 3, date: "2026-07-20", gift_cost: null},
  ],
  contributions: [
    {ceremony: 1, family: 2, amount: "50.15", items: [{name:"Rice", unit:"kg", quantity:"1.005"}]},
    {ceremony: 2, family: 1, amount: "0", items: [{name:"Rice", unit:"kg", quantity:"2.995"}]},
    {ceremony: 2, family: 3, amount: "0.10", items: [{name:"Rice", unit:"bag", quantity:"1"}]},
  ],
  assistance: [
    {family: 1, date: "2026-07-16", amount: "200.55", reversed: false},
    {family: 1, date: "2026-07-17", amount: "200.55", reversed: true},
  ],
  invitations: [
    {ceremony: 1, family: 3}, {ceremony: 2, family: 1}, {ceremony: 2, family: 2},
    {ceremony: 2, family: 3}, {ceremony: 3, family: 1},
  ],
}

it("keeps finalized cash, open ceremonies, distinct goods units and assistance separate", () => {
  const report = annualTotals(snapshot,"fy",2083)
  expect(report.cash).toBe(BigInt(5025))
  expect(report.net).toBe(BigInt(3010))
  expect(report.homes.get(2)?.given).toBe(BigInt(5015))
  expect(report.homes.get(2)?.received).toBe(BigInt(10))
  expect(report.goods).toEqual([{name:"Rice",unit:"kg",quantity:"4.000"},{name:"Rice",unit:"bag",quantity:"1.000"}])
  expect(report.paid - report.reversed).toBe(BigInt(-20055))
  expect(annualTotals(snapshot,"fy",2082).paid).toBe(BigInt(20055))
  expect(annualTotals(snapshot,"bs",2083).paid).toBe(BigInt(20055))
  expect(report.followups).toEqual([])
})

it("includes only missing open contributions through the Nepal snapshot date", () => {
  const data = {...snapshot, contributions: snapshot.contributions.slice(0,2)}
  expect(annualTotals(data,"fy",2083).followups).toEqual([{ceremony:2,family:3}])
})
