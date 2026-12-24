/**
 * Save the map pictures along the road from Kathmandu to Ghormu.
 *
 * The free tile servers can take many seconds to answer from Nepal, and the
 * animated road map waited for them. This keeps the pictures the ride needs
 * in public/map/route/, and lists them in content/route-tiles.json. The map
 * asks the free servers only for places further from the road.
 *
 * Imagery is stored exactly as EOX serves it (Sentinel-2 cloudless 2024,
 * CC BY-NC-SA 4.0). Terrain (Mapzen, AWS Open Data) is stored as lossless
 * WebP: the same heights in a smaller file. Both are credited on the map.
 *
 * Run it again after changing content/route-line.json:
 *   node scripts/route-map-tiles.mjs
 * Pictures already saved are not downloaded again.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

import sharp from "sharp"

const root = join(dirname(fileURLToPath(import.meta.url)), "..")
const line = JSON.parse(readFileSync(join(root, "content", "route-line.json"), "utf8"))

/** For each zoom level, how many tiles away from the road to keep. */
const SOURCES = {
  imagery: {
    url: (z, x, y) => `https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2024_3857/default/g/${z}/${y}/${x}.jpg`,
    extension: "jpg",
    reach: { 8: 1, 9: 1, 10: 2, 11: 2, 12: 3, 13: 3 },
    save: (picture) => picture,
  },
  terrain: {
    url: (z, x, y) => `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`,
    extension: "webp",
    reach: { 5: 0, 6: 0, 7: 0, 8: 1, 9: 1, 10: 1, 11: 2 },
    save: (picture) => sharp(picture).webp({ lossless: true, effort: 6 }).toBuffer(),
  },
}

function tilePosition([longitude, latitude], zoom) {
  const size = 2 ** zoom
  const sine = Math.sin((latitude * Math.PI) / 180)
  return [((longitude + 180) / 360) * size, (0.5 - Math.log((1 + sine) / (1 - sine)) / (4 * Math.PI)) * size]
}

/** The tiles within `reach` tiles of the road, as "z/x/y". */
function tilesNear(zoom, reach) {
  const found = new Set()
  for (let i = 1; i < line.length; i++) {
    const from = tilePosition(line[i - 1], zoom)
    const to = tilePosition(line[i], zoom)
    for (let part = 0; part <= 4; part++) {
      const [x, y] = [0, 1].map((axis) => from[axis] + ((to[axis] - from[axis]) * part) / 4)
      for (let column = Math.floor(x - reach); column <= Math.floor(x + reach); column++) {
        for (let row = Math.floor(y - reach); row <= Math.floor(y + reach); row++) found.add(`${zoom}/${column}/${row}`)
      }
    }
  }
  return [...found].sort()
}

async function download(url) {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(30_000) })
      if (!response.ok) throw new Error(`${response.status} for ${url}`)
      return Buffer.from(await response.arrayBuffer())
    } catch (error) {
      if (attempt === 4) throw error
    }
  }
}

const saved = {}
const jobs = []

for (const [kind, source] of Object.entries(SOURCES)) {
  saved[kind] = Object.entries(source.reach).flatMap(([zoom, reach]) => tilesNear(Number(zoom), reach))
  for (const tile of saved[kind]) {
    const file = join(root, "public", "map", "route", kind, `${tile}.${source.extension}`)
    if (existsSync(file)) continue
    jobs.push(async () => {
      const picture = await source.save(await download(source.url(...tile.split("/"))))
      mkdirSync(dirname(file), { recursive: true })
      writeFileSync(file, picture)
    })
  }
}

console.log(`${saved.imagery.length} imagery and ${saved.terrain.length} terrain tiles, ${jobs.length} to download`)
await Promise.all(
  Array.from({ length: 8 }, async () => {
    for (let job = jobs.shift(); job; job = jobs.shift()) await job()
  }),
)
writeFileSync(join(root, "content", "route-tiles.json"), JSON.stringify(saved))
