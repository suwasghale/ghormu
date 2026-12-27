import { expect, it } from "vitest"
import { reviewHandover, sameRegister } from "./handover"

const rows = [{ id: 5, revision: 2, amount: "500.05" }, { id: 6, revision: 0, amount: "0.00" }]
const accounts = [{ basis: {"5":2, "6":0}, expected:"500.05", balanced:true }]
const ready = { rows, accounts, phones: [], requests:0, pending:false, editing:false,
  missingVerifier:false, t: (_:string,en:string) => en }

it("requires matching receipt versions even when the amount is unchanged", () => {
  expect(sameRegister(rows, accounts)).toBe(true)
  expect(sameRegister(rows, [...accounts, ...accounts])).toBe(false)
  expect(sameRegister(rows, [{...accounts[0],expected:"500.50"}])).toBe(false)
  expect(sameRegister(rows, [{...accounts[0],basis:{"5":2}}])).toBe(false)
  expect(reviewHandover({...ready, rows:[rows[0],{...rows[1],revision:1}]}))
    .toMatchObject([{anchor:"refresh-ledger"}])
})

it("shows simultaneous blockers and accepts balanced goods-only registers", () => {
  expect(reviewHandover(ready)).toEqual([])
  expect(reviewHandover({...ready, rows:[rows[1]], accounts:[{basis:{"6":0},expected:"0.00",balanced:true}]})).toEqual([])
  const blocked = reviewHandover({...ready, phones:[{finished_at:null}], requests:2,
    missingVerifier:true, pending:true, editing:true, accounts:[{...accounts[0],balanced:false}]})
  expect(blocked).toHaveLength(6)
  expect(blocked.map(issue=>issue.anchor)).toContain("cash-review")
  expect(reviewHandover({...ready, phones:undefined, accounts:undefined})).toHaveLength(2)
})
