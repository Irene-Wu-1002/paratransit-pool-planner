/**
 * "Play the ride": moves a van along a shared ride's real route, pausing at each stop, so a viewer can watch
 * the riders get on and off. Pure timing math here; the hook that drives it lives in usePlayback.ts.
 */

/** Playback time for all the driving, however long the real trip is. */
export const DRIVE_MS = 20000
/** How long the van waits at each stop. */
export const DWELL_MS = 1600

const R = 6371000
const rad = (d: number) => (d * Math.PI) / 180
/** Metres between two [lat, lon] points. */
function meters(a: [number, number], b: [number, number]) {
  const dLat = rad(b[0] - a[0])
  const dLon = rad(b[1] - a[1])
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dLon / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(h))
}

export interface Timeline {
  /** [lat, lon] route points and the distance along the route to each. */
  coords: [number, number][]
  along: number[]
  /** Distance along the route of each stop, in stop order. */
  stopAt: number[]
  /** Playback time the van arrives at each stop, and leaves it. */
  arrive: number[]
  leave: number[]
  total: number
}

/**
 * Places each stop on the route: the nearest route point at or after the previous stop's, so a route that passes
 * near a stop twice still visits stops in order.
 */
export function buildTimeline(coords: [number, number][], stops: { lat: number; lon: number }[]): Timeline | null {
  if (coords.length < 2 || !stops.length) return null
  const along = [0]
  for (let i = 1; i < coords.length; i++) along.push(along[i - 1] + meters(coords[i - 1], coords[i]))
  const length = along[along.length - 1]
  const stopAt: number[] = []
  let from = 0
  stops.forEach((s, k) => {
    // Leave room for the stops still to come, so each one can claim a point.
    const last = coords.length - (stops.length - k)
    let best = from
    let bestD = Infinity
    for (let i = from; i <= Math.max(from, last); i++) {
      const d = meters(coords[i], [s.lat, s.lon])
      if (d < bestD) { bestD = d; best = i }
    }
    stopAt.push(along[best])
    from = best
  })
  const arrive: number[] = []
  const leave: number[] = []
  let clock = 0
  stopAt.forEach((d, k) => {
    if (k > 0) clock += length > 0 ? ((d - stopAt[k - 1]) / length) * DRIVE_MS : 0
    arrive.push(clock)
    clock += DWELL_MS
    leave.push(clock)
  })
  return { coords, along, stopAt, arrive, leave, total: clock }
}

/** Where the van is at playback time `ms`: its [lon, lat], the route driven so far, and how many stops it has reached. */
export function positionAt(tl: Timeline, ms: number) {
  const t = Math.max(0, Math.min(ms, tl.total))
  let reached = 0
  while (reached < tl.arrive.length && tl.arrive[reached] <= t) reached++
  const k = reached - 1
  let dist: number
  if (t < tl.leave[k]) dist = tl.stopAt[k] // waiting at stop k
  else if (k + 1 >= tl.stopAt.length) dist = tl.stopAt[k]
  else {
    const f = (t - tl.leave[k]) / Math.max(1, tl.arrive[k + 1] - tl.leave[k])
    dist = tl.stopAt[k] + f * (tl.stopAt[k + 1] - tl.stopAt[k])
  }
  // Route point at or before `dist`.
  let lo = 0
  let hi = tl.along.length - 1
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1
    if (tl.along[mid] <= dist) lo = mid
    else hi = mid - 1
  }
  const a = tl.coords[lo]
  const b = tl.coords[Math.min(lo + 1, tl.coords.length - 1)]
  const span = tl.along[Math.min(lo + 1, tl.along.length - 1)] - tl.along[lo]
  const f = span > 0 ? (dist - tl.along[lo]) / span : 0
  const here: [number, number] = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]
  const driven = [...tl.coords.slice(0, lo + 1), here].map(([lat, lon]) => [lon, lat] as [number, number])
  return { lngLat: [here[1], here[0]] as [number, number], driven, reached }
}
