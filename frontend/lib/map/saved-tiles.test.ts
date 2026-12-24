import { existsSync } from "node:fs"
import { join } from "node:path"

import { describe, expect, it } from "vitest"

import saved from "@/content/route-tiles.json"

import { savedTileLookup } from "./saved-tiles"

describe("savedTileLookup", () => {
  const find = savedTileLookup({ imagery: ["13/6035/3430"], terrain: ["10/754/427"] }, "https://ghormu.com")

  it("points to this site's copy, with each server's own order of x and y", () => {
    expect(find("https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2024_3857/default/g/13/3430/6035.jpg")).toBe("https://ghormu.com/map/route/imagery/13/6035/3430.jpg")
    expect(find("https://s3.amazonaws.com/elevation-tiles-prod/terrarium/10/754/427.png")).toBe("https://ghormu.com/map/route/terrain/10/754/427.webp")
  })

  it("leaves every other address alone", () => {
    const elsewhere = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/10/700/427.png"
    expect(find(elsewhere)).toBe(elsewhere)
  })
})

describe("the saved pictures", () => {
  it("are all there", () => {
    const files = [...saved.imagery.map((tile) => `imagery/${tile}.jpg`), ...saved.terrain.map((tile) => `terrain/${tile}.webp`)]
    expect(files.length).toBeGreaterThan(300)
    expect(files.filter((file) => !existsSync(join(process.cwd(), "public/map/route", file)))).toEqual([])
  })
})
