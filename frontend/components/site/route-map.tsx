import savedLine from "@/content/route-line.json"
import routeContent from "@/content/route"
import type { Locale } from "@/lib/i18n/config"
import { measureRoute, routePath, type LngLat } from "@/lib/map/route"

import { RoutePlayer, type RoutePlace } from "./route-player"

/**
 * Kilometres along the road, and where the name fits beside it. `minor`
 * places are too close together for the drawing, and show once the map is
 * near enough. Kimarjung is on no public map: its spot, about halfway from
 * Jibjibe to Sarsyoo, was confirmed by the site's owner.
 */
const PLACES: { key: keyof (typeof routeContent)["ne"]["places"]; km: number; side: RoutePlace["side"]; minor?: true }[] = [
  { key: "start", km: 0, side: "left" },
  { key: "tokha", km: 2.4, side: "right" },
  { key: "gurje", km: 14, side: "left" },
  { key: "chhahare", km: 31.1, side: "right" },
  { key: "dhikure", km: 40.2, side: "above" },
  { key: "bidur", km: 47.8, side: "left" },
  { key: "dhunge", km: 49.3, side: "right" },
  { key: "bhainse", km: 56.7, side: "right" },
  { key: "betrawati", km: 59, side: "left" },
  { key: "kalikasthan", km: 72.5, side: "left" },
  { key: "ghumti", km: 74.8, side: "left", minor: true },
  { key: "jibjibe", km: 76.6, side: "right", minor: true },
  { key: "kimarjung", km: 78.6, side: "right", minor: true },
  { key: "sarsyoo", km: 80.5, side: "left", minor: true },
  { key: "ghormu", km: 82.1, side: "right" },
]

/** The approach to Ghumti, where the left-hand road goes on to Dhunche. */
const TURN = { from: 69_000, to: 75_000 }

/** The Department of Roads counts 10 km from Dhunge to the crossing at Betrawati. */
const FLOODED = { from: 49_300, to: 59_400 }

const FLOOD_SOURCE = "https://english.onlinekhabar.com/trishuli-betrawati-road-4-kilometres-washed-away-6-kilometres-remains-usable.html"

/** The road from Kathmandu to Ghormu: a drawing first, a moving map on request. */
export function RouteMap({ locale }: { locale: Locale }) {
  const strings = routeContent[locale]
  const line = savedLine as LngLat[]
  const route = measureRoute(line)
  const { path, height, place } = routePath(line, 400, 20)
  const places = PLACES.map(({ key, km, side, minor = false }) => {
    const at = route.pointAt(km * 1000)
    return { name: strings.places[key], at, side, minor, drawn: place(at) }
  })
  const drawing = { road: path(line), flooded: path(route.between(FLOODED.from, FLOODED.to)), width: 400, height }

  return (
    <div>
      <h3 className="font-display text-2xl font-semibold sm:text-3xl">{strings.title}</h3>
      <p className="mt-2 leading-relaxed text-muted-foreground">{strings.lead}</p>
      <div className="mt-6">
        <RoutePlayer locale={locale} strings={strings} places={places} flooded={FLOODED} turn={TURN} drawing={drawing} />
      </div>
      <p className="mt-4 max-w-3xl text-lg leading-relaxed font-semibold">{strings.turnNote}</p>
      <p className="mt-2 max-w-3xl leading-relaxed">
        {strings.note} {strings.flood}{" "}
        <a href={FLOOD_SOURCE} target="_blank" rel="noopener" className="text-brand underline underline-offset-4">
          {strings.floodSource}
        </a>
      </p>
      <p className="mt-2 text-xs leading-relaxed text-muted-foreground">{strings.credits}</p>
    </div>
  )
}
