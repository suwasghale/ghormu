import { expect, it } from "vitest"
import { launchSummary } from "@/public/recorder/launch.js"

it("counts each invited home once using the earliest wave and the inherited role", () => {
  const rows = [1, 2, 3, 4, 5].map(id => ({
    home: { id }, issues: new Set(id === 2 ? [] : ["profile"]),
  }))
  const person = (family: number, role: string) => ({ family, role, participation: "independent" })
  const people = [
    person(1, "main"), person(1, "bhanja"),
    { ...person(2, "son"), continued_role: "cheli" },
    { ...person(3, "daughter"), participation: "optional" },
    { ...person(4, "main"), deceased_on: "2026-01-01" },
    { ...person(5, "bhanji"), participation: "shared" },
    person(6, "main"),
  ]
  const summary = launchSummary(rows, people, [
    { family: 1, residence: "arukharka" }, { family: 2, residence: "arukharka" },
  ])
  expect(summary.invited).toBe(2)
  expect(summary.counts).toEqual({ main: 0, cheli: 1, bhanja: 1, bhanji: 0, son: 0 })
  expect(summary.groups.arukharka).toEqual({ total: 2, clear: 1 })
  expect(summary.groups.missing).toEqual({ total: 3, clear: 0 })
  expect(summary.clear).toBe(1)
})

it("starts a new community with zero registered and eligible households", () => {
  expect(launchSummary([], [], [])).toMatchObject({ invited: 0, clear: 0, counts: { main: 0 } })
})
