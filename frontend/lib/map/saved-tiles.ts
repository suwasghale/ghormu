import { imageryTiles, terrainTiles } from "@/config/map"

/** Tiles kept on this site, as "z/x/y" (content/route-tiles.json). */
export type SavedTiles = { imagery: string[]; terrain: string[] }

function fill(template: string, tile: string): string {
  const [z, x, y] = tile.split("/")
  return template.replace("{z}", z).replace("{x}", x).replace("{y}", y)
}

/**
 * Turn a free tile server's address into this site's own copy, where there
 * is one. Other addresses come back unchanged.
 */
export function savedTileLookup(saved: SavedTiles, origin: string): (url: string) => string {
  const copies = new Map([
    ...saved.imagery.map((tile) => [fill(imageryTiles, tile), `${origin}/map/route/imagery/${tile}.jpg`] as const),
    ...saved.terrain.map((tile) => [fill(terrainTiles, tile), `${origin}/map/route/terrain/${tile}.webp`] as const),
  ])
  return (url) => copies.get(url) ?? url
}
