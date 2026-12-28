import { expect, it } from "vitest"
import { cashDifference, collectionOverview, fieldReport } from "@/public/recorder/field.js"

it("uses confirmed corrections, counts pending once and excludes disputed cash", () => {
  const ceremony = { readiness: { expected: [1, 2, 3, 4], areas: { 1: "ghormu", 2: "ghormu", 3: "other" } } }
  const received = [{family: 1, amount: "1.12"}, {family: 3, amount: "5.00"}, {family: 9, amount: "0.01"}]
  const report = fieldReport(ceremony, received, [
    {family: 1, amount: "1.00", state: "synced"},
    {family: 2, amount: "0.20", state: "pending"},
    {family: 3, amount: "5.20", state: "review"},
  ])
  expect(report.phone).toBe(BigInt(132))
  expect(report.register).toBe(BigInt(633))
  expect(report.recent.map((r: {family:number}) => r.family)).toEqual([2, 1])
  expect(report.groups.get("ghormu")).toEqual({total: 2, remaining: []})
  expect(report.groups.get("unknown")).toEqual({total: 1, remaining: [4]})
  expect(report.missing).toEqual([4])
})

it("does not attribute an unacknowledged server entry to this phone or invent an invitation list", () => {
  const report = fieldReport({}, [{family: 1, amount: "10.00"}], [{family: 1, amount: "20.00", state: "pending"}])
  expect(report.register).toBe(BigInt(1000))
  expect(report.phone).toBe(BigInt(0))
  expect(report.slips).toHaveLength(1)
  expect(report.missing).toBeUndefined()
})

it("reconciles exact paise in Nepali and Latin digits", () => {
  expect(cashDifference("१०.०१", BigInt(1000))).toBe(BigInt(1))
  expect(cashDifference("9.99", BigInt(1000))).toBe(BigInt(-1))
  expect(cashDifference("10", BigInt(1000))).toBe(BigInt(0))
  for (const input of ["", "-1", "1.222", "1e4"]) expect(cashDifference(input, BigInt(0))).toBeNull()
})

it("summarises remaining homes and keeps units separate across synced and local goods", () => {
  const ceremony = {readiness:{expected:[1,2,3],areas:{1:"ghormu",2:"ghormu",3:"other"}}}
  const rice = (unit: string) => [{name:"Rice",quantity:"1.250",unit}]
  const report = fieldReport(ceremony, [{family:1,amount:"0",items:rice("kg")}], [
    {family:1,amount:"0",state:"pending",items:rice("kg")},
    {family:2,amount:"0",state:"pending",items:rice("bag")},
    {family:3,amount:"0",state:"review",items:rice("kg")},
  ])
  const result = collectionOverview(report, (_: string, en: string) => en)
  expect(result.goods).toBe("Rice × 1.25 kg · Rice × 1.25 bag")
  expect(result.remaining).toBe(1)
  expect(result.groups.map(g=>g.remaining)).toEqual([0,1])
})
