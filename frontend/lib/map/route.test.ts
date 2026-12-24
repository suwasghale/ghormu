import { describe, expect, it } from "vitest"

import { ghormu } from "@/config/place"
import savedLine from "@/content/route-line.json"

import { clearPitch, measureRoute, pointTowards, routePath, type LngLat } from "./route"

const line = savedLine as LngLat[]

describe("the road to Ghormu", () => {
  const route = measureRoute(line)

  it("is about the 80 km the travel guide gives, ending in the village", () => {
    expect(route.total / 1000).toBeGreaterThan(78)
    expect(route.total / 1000).toBeLessThan(84)
    const [longitude, latitude] = route.pointAt(route.total)
    expect(longitude).toBeCloseTo(ghormu.longitude, 2)
    expect(latitude).toBeCloseTo(ghormu.latitude, 2)
  })

  it("has no jump between two points", () => {
    for (let i = 1; i < line.length; i++) expect(measureRoute([line[i - 1], line[i]]).total).toBeLessThan(1000)
  })
})

describe("measureRoute", () => {
  const route = measureRoute([[85, 27], [85, 27.1], [85.1, 27.1]])

  it("moves along the line and stops at its ends", () => {
    expect(route.pointAt(-5)).toEqual([85, 27])
    expect(route.pointAt(route.total + 5)).toEqual([85.1, 27.1])
    expect(route.pointAt(route.total / 4)[0]).toBe(85)
    expect(route.progressAt(0)).toBe(0)
    expect(route.progressAt(route.total)).toBe(1)
  })

  it("faces the way it travels", () => {
    expect(route.headingAt(0)).toBeCloseTo(0)
    expect(route.headingAt(route.total)).toBeCloseTo(90)
  })
})

it("cuts out a stretch of the line", () => {
  const route = measureRoute([[85, 27], [85, 27.1], [85.1, 27.1]])
  const part = route.between(route.total * 0.25, route.total * 0.75)
  expect(part).toHaveLength(3)
  expect(part[1]).toEqual([85, 27.1])
})

it("steps away in a compass direction", () => {
  const start: LngLat = [85, 27]
  const east = pointTowards(start, 90, 1000)
  expect(measureRoute([start, east]).total).toBeCloseTo(1000, 0)
  expect(east[1]).toBeCloseTo(27)
})

describe("clearPitch", () => {
  it("keeps the low view over flat or falling land", () => {
    expect(clearPitch([0, -50, -300], 250, 58)).toBe(58)
  })

  it("rises to look over a hill behind the traveller", () => {
    // 250 m up within 250 m: a 45 degree slope.
    expect(clearPitch([250, 260, 260], 250, 58)).toBeCloseTo(37)
  })
})

it("draws the line inside its box", () => {
  const { height, place } = routePath([[85, 27], [85.1, 27.1]], 100, 10)
  expect(place([85, 27])).toEqual([10, height - 10])
  expect(place([85.1, 27.1])).toEqual([90, 10])
})
