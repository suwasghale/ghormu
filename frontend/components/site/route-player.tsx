"use client"

import "maplibre-gl/dist/maplibre-gl.css"

import { Bus, CornerUpRight, Maximize, Minimize, Motorbike, Pause, Play, RotateCcw } from "lucide-react"
import type { Map as MapLibreMap, Marker } from "maplibre-gl"
import { useEffect, useRef, useState } from "react"
import { createPortal } from "react-dom"

import { imageryTiles, mapAttribution, mapWorkerPath, terrainTiles } from "@/config/map"
import type routeContent from "@/content/route"
import type { Locale } from "@/lib/i18n/config"
import { formatNumber } from "@/lib/i18n/format"
import { clearPitch, measureRoute, pointTowards, type LngLat } from "@/lib/map/route"
import { savedTileLookup } from "@/lib/map/saved-tiles"
import { cn } from "@/lib/utils"

import { prefersReducedMotion, supportsWebGL } from "./map-shared"

export type RoutePlace = { name: string; at: LngLat; side: "left" | "right" | "above"; minor: boolean; drawn: [number, number] }

type Props = {
  locale: Locale
  strings: (typeof routeContent)["ne"]
  places: RoutePlace[]
  /** The stretch the flood damaged, in metres from the bus park. */
  flooded: { from: number; to: number }
  /** Where to say which way to turn, in metres from the bus park. */
  turn: { from: number; to: number }
  drawing: { road: string; flooded: string; width: number; height: number }
}

type Phase = "drawing" | "loading" | "ready" | "unsupported"

/** The whole journey in this many milliseconds: short enough for a clip. */
const JOURNEY = 45_000
const FOLLOW = { zoom: 12.6, pitch: 58 }
const ROAD = "#f2b63c"
const FLOOD = "#e0452f"

/** Beside the road, clear of the vehicle passing over it. */
const LABEL = {
  left: { anchor: "right", offset: [-28, 0] },
  right: { anchor: "left", offset: [28, 0] },
  above: { anchor: "bottom", offset: [0, -28] },
} as const

/** How far back towards the camera to look for hills in the way, in metres. */
const SIGHT = { step: 200, points: 45 }

/** How low the camera can be and still see this point over the hills behind it. */
function pitchFor(map: MapLibreMap, at: LngLat, heading: number): number {
  const here = map.queryTerrainElevation(at) ?? 0
  const behind = Array.from({ length: SIGHT.points }, (_, i) => (map.queryTerrainElevation(pointTowards(at, heading + 180, (i + 1) * SIGHT.step)) ?? here) - here)
  return clearPitch(behind, SIGHT.step, FOLLOW.pitch)
}

function label({ name, minor }: RoutePlace) {
  const node = document.createElement("div")
  node.className = minor ? "route-label route-label-minor" : "route-label"
  node.textContent = name
  return node
}

export function RoutePlayer({ locale, strings, places, flooded, turn, drawing }: Props) {
  const frame = useRef<HTMLDivElement>(null)
  const container = useRef<HTMLDivElement>(null)
  const slider = useRef<HTMLInputElement>(null)
  const engine = useRef<{ map: MapLibreMap; marker: Marker; route: ReturnType<typeof measureRoute> } | null>(null)
  /** Metres from the bus park, and the way the camera faces. */
  const travelled = useRef(0)
  const heading = useRef(0)
  const pitch = useRef(FOLLOW.pitch)

  const [phase, setPhase] = useState<Phase>("drawing")
  const [playing, setPlaying] = useState(false)
  const [vehicle, setVehicle] = useState<"motorcycle" | "bus">("motorcycle")
  const [km, setKm] = useState(0)
  const [total, setTotal] = useState(80)
  const [full, setFull] = useState(false)
  const [vehicleNode, setVehicleNode] = useState<HTMLElement | null>(null)

  const opened = phase === "loading" || phase === "ready"
  const arrived = phase === "ready" && km >= total
  const within = (stretch: { from: number; to: number }) => km * 1000 >= stretch.from && km * 1000 <= stretch.to
  const distance = strings.distance.replace("{km}", formatNumber(locale, km)).replace("{total}", formatNumber(locale, total))

  /** Put the traveller this far along; the camera goes too unless told not to. */
  function moveTo(metres: number, follow: boolean) {
    const current = engine.current
    if (!current) return
    const { map, marker, route } = current
    travelled.current = Math.min(Math.max(metres, 0), route.total)
    const at = route.pointAt(travelled.current)
    marker.setLngLat(at)
    const share = Math.min(Math.max(route.progressAt(travelled.current), 0.0001), 0.9999)
    map.setPaintProperty("road-done", "line-gradient", ["step", ["line-progress"], ROAD, share, "rgba(255,255,255,0)"])
    if (follow) map.jumpTo({ center: at, bearing: heading.current, zoom: FOLLOW.zoom, pitch: pitch.current })
    if (slider.current) slider.current.value = String(travelled.current / 1000)
    setKm(Math.round(travelled.current / 1000))
  }

  // Open the map once the visitor asks for it: nothing is downloaded before.
  useEffect(() => {
    if (!opened) return
    let cancelled = false

    async function open() {
      const [maplibre, { default: savedLine }, { default: savedTiles }] = await Promise.all([
        import("maplibre-gl"),
        import("@/content/route-line.json"),
        import("@/content/route-tiles.json"),
      ])
      if (cancelled || !container.current) return
      maplibre.setWorkerUrl(`${mapWorkerPath}?v=${maplibre.getVersion()}`)

      const line = savedLine as LngLat[]
      const route = measureRoute(line)
      const bounds = new maplibre.LngLatBounds()
      for (const point of line) bounds.extend(point)

      // The pictures along the road come from this site: the free servers can
      // take many seconds to answer from Nepal.
      const savedCopy = savedTileLookup(savedTiles, window.location.origin)

      const map = new maplibre.Map({
        container: container.current,
        transformRequest: (url) => ({ url: savedCopy(url) }),
        style: {
          version: 8,
          sources: {
            imagery: { type: "raster", tiles: [imageryTiles], tileSize: 256, maxzoom: 13, attribution: mapAttribution.imagery },
            // Coarser than the village map: the road crosses 30 km of hills,
            // and each finer level is four times the download.
            terrain: { type: "raster-dem", tiles: [terrainTiles], encoding: "terrarium", tileSize: 256, maxzoom: 11, attribution: mapAttribution.terrain },
            road: {
              type: "geojson",
              lineMetrics: true,
              tolerance: 0.1,
              attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>',
              data: { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: line } },
            },
            flooded: {
              type: "geojson",
              data: { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: route.between(flooded.from, flooded.to) } },
            },
          },
          layers: [
            { id: "background", type: "background", paint: { "background-color": "#3d4a3c" } },
            { id: "imagery", type: "raster", source: "imagery", paint: { "raster-brightness-min": 0.08, "raster-saturation": 0.1 } },
            { id: "road-edge", type: "line", source: "road", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#10231a", "line-width": 9, "line-opacity": 0.65 } },
            { id: "road-flooded", type: "line", source: "flooded", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": FLOOD, "line-width": 15 } },
            { id: "road-ahead", type: "line", source: "road", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#ffffff", "line-width": 4 } },
            { id: "road-done", type: "line", source: "road", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-width": 5, "line-gradient": ["step", ["line-progress"], ROAD, 0.0001, "rgba(255,255,255,0)"] } },
          ],
          terrain: { source: "terrain", exaggeration: 1 },
          sky: { "sky-color": "#9cc3e4", "horizon-color": "#e9eff3", "fog-color": "#e9eff3", "sky-horizon-blend": 0.6, "horizon-fog-blend": 0.5, "fog-ground-blend": 0.9 },
        },
        bounds,
        // Room for the title above and the controls below.
        fitBoundsOptions: { padding: { top: 110, bottom: 130, left: 48, right: 48 } },
        minZoom: 8,
        maxPitch: 75,
        cooperativeGestures: true,
        attributionControl: { compact: true },
      })

      for (const place of places) {
        new maplibre.Marker({ element: label(place), anchor: LABEL[place.side].anchor, offset: [...LABEL[place.side].offset], opacityWhenCovered: "0.35" }).setLngLat(place.at).addTo(map)
      }

      const node = document.createElement("div")
      node.className = "route-vehicle"
      const marker = new maplibre.Marker({ element: node, anchor: "center", opacityWhenCovered: "0.9" }).setLngLat(line[0]).addTo(map)
      setVehicleNode(node)

      // From far away the closest names would sit on top of each other.
      const thinOut = () => container.current?.classList.toggle("route-far", map.getZoom() < 11)
      map.on("zoom", thinOut)
      thinOut()

      // Taking hold of the map stops the ride, so the two don't fight.
      map.on("dragstart", () => setPlaying(false))

      map.once("load", () => {
        if (cancelled) return
        container.current?.querySelector(".maplibregl-compact-show")?.classList.remove("maplibregl-compact-show")
        engine.current = { map, marker, route }
        heading.current = route.headingAt(0)
        setTotal(Math.round(route.total / 1000))
        setPhase("ready")
        setPlaying(true)
      })

      return map
    }

    const opening = open()
    return () => {
      cancelled = true
      engine.current = null
      void opening.then((map) => map?.remove())
    }
  }, [opened, places, flooded])

  // The ride itself.
  const ride = useRef(moveTo)
  useEffect(() => {
    ride.current = moveTo
  })

  useEffect(() => {
    const current = engine.current
    if (!playing || !current) return
    const { map, route } = current
    // Visitors who asked for less motion see the whole road, and only the
    // vehicle moves along it.
    const still = prefersReducedMotion()
    let request = 0
    let last = 0
    let looked = 0
    let clear = pitch.current

    function step(now: number) {
      // A tab left in the background comes back where it was.
      const elapsed = last ? Math.min(now - last, 100) : 0
      last = now
      const next = travelled.current + (route.total / JOURNEY) * elapsed
      const turn = ((route.headingAt(next) - heading.current + 540) % 360) - 180
      heading.current += turn * Math.min(elapsed / 900, 1)
      // Rise before a hill comes between the camera and the vehicle: look at
      // this point and the next kilometres, and take the higher view.
      if (!still && now - looked > 120) {
        looked = now
        clear = Math.min(...[0, 1000, 2000, 3000].map((ahead) => pitchFor(map, route.pointAt(next + ahead), heading.current)))
      }
      pitch.current += (clear - pitch.current) * Math.min(elapsed / (clear < pitch.current ? 350 : 1400), 1)
      ride.current(next, !still)

      if (next >= route.total) {
        setPlaying(false)
        if (!still) map.easeTo({ center: route.pointAt(route.total), zoom: 13.6, pitch: Math.min(pitchFor(map, route.pointAt(route.total), heading.current + 40), 55), bearing: heading.current + 40, duration: 5000 })
        return
      }
      request = requestAnimationFrame(step)
    }

    if (still) {
      request = requestAnimationFrame(step)
      return () => cancelAnimationFrame(request)
    }

    // Come down to the road first, then set off.
    const setOff = () => {
      request = requestAnimationFrame(step)
    }
    map.once("moveend", setOff)
    map.easeTo({ center: route.pointAt(travelled.current), bearing: heading.current, zoom: FOLLOW.zoom, pitch: pitch.current, duration: map.getZoom() < 11 ? 2600 : 500 })
    return () => {
      map.off("moveend", setOff)
      cancelAnimationFrame(request)
    }
  }, [playing])

  useEffect(() => {
    const changed = () => setFull(document.fullscreenElement === frame.current && frame.current !== null)
    document.addEventListener("fullscreenchange", changed)
    return () => document.removeEventListener("fullscreenchange", changed)
  }, [])

  function start() {
    setPhase(supportsWebGL() ? "loading" : "unsupported")
  }

  function toggle() {
    if (arrived) {
      heading.current = engine.current?.route.headingAt(0) ?? 0
      moveTo(0, false)
    }
    setPlaying((now) => !now)
  }

  function seek(kilometres: number) {
    setPlaying(false)
    if (!engine.current) return
    const { map, route } = engine.current
    heading.current = route.headingAt(kilometres * 1000)
    pitch.current = pitchFor(map, route.pointAt(kilometres * 1000), heading.current)
    moveTo(kilometres * 1000, !prefersReducedMotion())
  }

  const VehicleIcon = vehicle === "bus" ? Bus : Motorbike
  const round = "grid size-11 shrink-0 place-items-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-marigold"

  return (
    <div>
      <div ref={frame} className="group relative isolate h-[75vh] max-h-[46rem] min-h-[30rem] overflow-hidden rounded-xl bg-ink text-ink-foreground in-fullscreen:max-h-none">
        {opened ? (
          // A tap on the map while filming full screen brings the controls back.
          <div ref={container} className="h-full w-full" onClick={() => full && setPlaying(false)} />
        ) : (
          <Drawing drawing={drawing} places={places} />
        )}
        {vehicleNode && createPortal(<VehicleIcon aria-hidden="true" className="size-6" />, vehicleNode)}

        {phase === "loading" && (
          <p role="status" className="absolute inset-0 grid place-items-center bg-ink">
            {strings.loading}
          </p>
        )}

        {phase === "drawing" && (
          <div className="absolute inset-x-0 bottom-0 grid place-items-center p-6 sm:p-8">
            <button
              type="button"
              onClick={start}
              className="inline-flex min-h-12 items-center gap-3 rounded-full bg-marigold px-6 font-semibold text-ink shadow-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-marigold"
            >
              <Play aria-hidden="true" className="size-5 fill-current" />
              {strings.play}
            </button>
          </div>
        )}

        {phase === "unsupported" && (
          <p role="status" className="absolute inset-x-0 bottom-0 bg-ink p-6 text-center leading-relaxed">
            {strings.unsupported}
          </p>
        )}

        {phase === "ready" && (
          <>
            <div className="pointer-events-none absolute top-4 left-4 rounded-lg bg-ink/85 px-4 py-3">
              <p className="font-display text-xl leading-tight font-semibold sm:text-2xl">{strings.trip}</p>
              <p className="mt-1 text-sm tabular-nums sm:text-base">{distance}</p>
              {within(flooded) && (
                <p className="mt-2 flex items-center gap-2 text-sm font-semibold sm:text-base">
                  <span aria-hidden="true" className="h-3 w-6 rounded-full" style={{ backgroundColor: FLOOD }} />
                  {strings.flooded}
                </p>
              )}
              {within(turn) && (
                <p className="mt-2 flex items-center gap-2 text-sm font-semibold text-marigold sm:text-base">
                  <CornerUpRight aria-hidden="true" className="size-5 shrink-0" />
                  {strings.turn}
                </p>
              )}
            </div>

            <div
              className={cn(
                "absolute inset-x-3 bottom-9 flex items-center gap-1.5 rounded-xl bg-ink/90 p-2 transition-opacity duration-300 sm:inset-x-6 sm:gap-3 sm:p-2.5",
                // Out of the picture while the ride is being filmed.
                full && playing && "opacity-0 has-focus-visible:opacity-100 pointer-fine:hover:opacity-100",
              )}
            >
              <button type="button" onClick={toggle} aria-label={playing ? strings.pause : arrived ? strings.again : strings.resume} className={cn(round, "bg-marigold text-ink")}>
                {playing ? <Pause aria-hidden="true" className="size-5 fill-current" /> : arrived ? <RotateCcw aria-hidden="true" className="size-5" /> : <Play aria-hidden="true" className="size-5 fill-current" />}
              </button>
              <input
                ref={slider}
                type="range"
                min={0}
                max={total}
                step="any"
                defaultValue={0}
                aria-label={strings.along}
                aria-valuetext={distance}
                onChange={(event) => seek(event.target.valueAsNumber)}
                className="h-11 min-w-0 flex-1 cursor-pointer accent-marigold"
              />
              <div role="group" aria-label={strings.vehicle} className="flex gap-1">
                {([["motorcycle", Motorbike], ["bus", Bus]] as const).map(([kind, Icon]) => (
                  <button
                    key={kind}
                    type="button"
                    aria-label={strings[kind]}
                    aria-pressed={vehicle === kind}
                    onClick={() => setVehicle(kind)}
                    className={cn(round, vehicle === kind ? "bg-ink-foreground text-ink" : "hover:bg-ink-foreground/15")}
                  >
                    <Icon aria-hidden="true" className="size-5" />
                  </button>
                ))}
              </div>
              {document.fullscreenEnabled && (
                <button
                  type="button"
                  aria-label={full ? strings.leaveFullScreen : strings.fullScreen}
                  onClick={() => void (full ? document.exitFullscreen() : frame.current?.requestFullscreen())}
                  className={cn(round, "hover:bg-ink-foreground/15")}
                >
                  {full ? <Minimize aria-hidden="true" className="size-5" /> : <Maximize aria-hidden="true" className="size-5" />}
                </button>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  )
}

/** The road as a plain drawing, shown until the moving map is asked for. */
function Drawing({ drawing, places }: Pick<Props, "drawing" | "places">) {
  return (
    <svg viewBox={`-60 -14 ${drawing.width + 120} ${drawing.height + 28}`} role="img" aria-label={places.map((place) => place.name).join(", ")} className="h-full w-full px-2 pt-4 pb-24">
      <path d={drawing.flooded} fill="none" stroke={FLOOD} strokeWidth={14} strokeLinejoin="round" strokeLinecap="round" />
      <path d={drawing.road} fill="none" stroke={ROAD} strokeWidth={5} strokeLinejoin="round" strokeLinecap="round" />
      {places.filter((place) => !place.minor).map(({ name, side, drawn: [x, y] }) => (
        <g key={name}>
          <circle cx={x} cy={y} r={7} fill="#fff" stroke="#10231a" strokeWidth={3} />
          <text x={x + { left: -14, right: 14, above: 0 }[side]} y={side === "above" ? y - 16 : y + 6} textAnchor={({ left: "end", right: "start", above: "middle" } as const)[side]} fill="currentColor" stroke="#10231a" strokeWidth={5} paintOrder="stroke" fontSize={17} fontWeight={600}>
            {name}
          </text>
        </g>
      ))}
    </svg>
  )
}
