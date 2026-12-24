export type LngLat = [longitude: number, latitude: number]

const RADIUS = 6_371_000
const rad = (degrees: number) => (degrees * Math.PI) / 180
const mercatorY = (latitude: number) => Math.log(Math.tan(Math.PI / 4 + rad(latitude) / 2))

function metres(a: LngLat, b: LngLat): number {
  const x = rad(b[0] - a[0]) * Math.cos(rad((a[1] + b[1]) / 2))
  return Math.hypot(x, rad(b[1] - a[1])) * RADIUS
}

/** A road line that can say where a traveller is after so many metres. */
export function measureRoute(line: LngLat[]) {
  const along = [0]
  // The same running length as drawn on the map (Web Mercator), which is
  // what MapLibre's line-progress counts.
  const drawn = [0]
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]]
    along.push(along[i - 1] + metres(a, b))
    drawn.push(drawn[i - 1] + Math.hypot(rad(b[0] - a[0]), mercatorY(b[1]) - mercatorY(a[1])))
  }
  const total = along[along.length - 1]

  /** The segment holding this distance, and how far into it (0 to 1). */
  function locate(distance: number): [index: number, share: number] {
    const at = Math.min(Math.max(distance, 0), total)
    let low = 0
    let high = line.length - 2
    while (low < high) {
      const middle = (low + high + 1) >> 1
      if (along[middle] <= at) low = middle
      else high = middle - 1
    }
    const length = along[low + 1] - along[low]
    return [low, length ? (at - along[low]) / length : 0]
  }

  function pointAt(distance: number): LngLat {
    const [i, share] = locate(distance)
    const [a, b] = [line[i], line[i + 1]]
    return [a[0] + (b[0] - a[0]) * share, a[1] + (b[1] - a[1]) * share]
  }

  return {
    total,
    pointAt,
    /** The part of the line between two distances. */
    between(from: number, to: number): LngLat[] {
      return [pointAt(from), ...line.filter((_, i) => along[i] > from && along[i] < to), pointAt(to)]
    },
    /** How much of the drawn line is behind the traveller, 0 to 1. */
    progressAt(distance: number): number {
      const [i, share] = locate(distance)
      return (drawn[i] + (drawn[i + 1] - drawn[i]) * share) / drawn[drawn.length - 1]
    },
    /** Compass direction over the next stretch, so hairpins don't spin the view. */
    headingAt(distance: number, ahead = 3000): number {
      const from = Math.min(Math.max(distance, 0), total - ahead)
      const [a, b] = [pointAt(from), pointAt(from + ahead)]
      const x = (b[0] - a[0]) * Math.cos(rad(a[1]))
      return (Math.atan2(x, b[1] - a[1]) * 180) / Math.PI
    },
  }
}

/** The point this many metres away in a compass direction. */
export function pointTowards([longitude, latitude]: LngLat, heading: number, distance: number): LngLat {
  const turn = distance / RADIUS / rad(1)
  return [longitude + (turn * Math.sin(rad(heading))) / Math.cos(rad(latitude)), latitude + turn * Math.cos(rad(heading))]
}

/**
 * The lowest camera (largest pitch, up to `most`) that still sees a
 * traveller over the hills between them. `ground` holds the height of the
 * land every `step` metres from the traveller towards the camera, in metres
 * above the traveller.
 */
export function clearPitch(ground: number[], step: number, most: number): number {
  const steepest = Math.max(0, ...ground.map((height, i) => Math.atan2(height, (i + 1) * step) / rad(1)))
  return Math.max(0, Math.min(most, 90 - steepest - 8))
}

/** The line as an SVG path in a box of this width; the height keeps its shape. */
export function routePath(line: LngLat[], width: number, margin: number) {
  const xs = line.map(([longitude]) => rad(longitude))
  const ys = line.map(([, latitude]) => mercatorY(latitude))
  const [left, top] = [Math.min(...xs), Math.max(...ys)]
  const scale = (width - margin * 2) / (Math.max(...xs) - left)
  const place = ([longitude, latitude]: LngLat): [number, number] => [
    Math.round(margin + (rad(longitude) - left) * scale),
    Math.round(margin + (top - mercatorY(latitude)) * scale),
  ]
  const path = (part: LngLat[]) =>
    `M${part.map((point) => place(point).join(" ")).filter((point, i, all) => point !== all[i - 1]).join("L")}`
  return { path, height: Math.round(margin * 2 + (top - Math.min(...ys)) * scale), place }
}
