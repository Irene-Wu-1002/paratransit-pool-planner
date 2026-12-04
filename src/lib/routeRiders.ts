import type { Mobility, TimeMode } from './types'
import type { SampleStop } from './sampleRiders.ts'

/**
 * Riders placed along a trip's own route, so a ride anywhere in the city has someone going its way.
 * Only their places and needs are chosen here; pool.ts sets their times to suit the trip and checks every rule.
 */

/** Bump to place every route rider again. Booked rides keep their saved stops. */
export const ROUTE_RIDERS_VERSION = 1
/** Most riders placed along one route. Each adds two points to the travel-time request. */
export const ROUTE_RIDERS = 2
/** Shorter routes get nobody: sharing them would add more than it saves. */
export const MIN_ROUTE_M = 1200

/** One step of an OSRM route, reduced to what placing a stop needs. */
export interface RouteStep {
  name: string
  lenM: number
  /** A local street where a van could stop. */
  eligible: boolean
  /** [lat, lon] step geometry; empty when the step is not eligible. */
  coords: [number, number][]
}

export interface RouteStop extends SampleStop {
  /** Meters along the route from the trip's pickup. */
  atM: number
}

export interface RouteRider {
  id: string
  from: RouteStop
  to: RouteStop
  timeMode: TimeMode
  mobility: Mobility
  companions: number
}

const r5 = (n: number) => Math.round(n * 1e5) / 1e5

export function haversine(a: [number, number], b: [number, number]) {
  const toR = (d: number) => (d * Math.PI) / 180
  const dLat = toR(b[0] - a[0])
  const dLon = toR(b[1] - a[1])
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toR(a[0])) * Math.cos(toR(b[0])) * Math.sin(dLon / 2) ** 2
  return 2 * 6371000 * Math.asin(Math.sqrt(h))
}

// Roads where a van can't pick anyone up.
const EXCLUDED_NAME = /\b(expressway|expwy|expy|parkway|pkwy|highway|hwy|freeway|fwy|turnpike|tpke|thruway|interstate|bridge|tunnel|ramp|viaduct|causeway|exit|approach|fdr)\b|^I-?\s?\d/i
const EXCLUDED_REF = /^(I|US)[\s-]?\d/i
const EXCLUDED_CLASSES = new Set(['motorway', 'tunnel', 'ferry', 'toll', 'restricted'])
const EXCLUDED_MANEUVERS = new Set(['on ramp', 'off ramp', 'merge', 'fork', 'roundabout', 'rotary', 'exit roundabout', 'exit rotary', 'roundabout turn'])

/** Reduce an OSRM route (requested with steps=true and geojson geometry) to its steps. */
export function parseOsrmSteps(osrmRoute: any): RouteStep[] {
  const out: RouteStep[] = []
  for (const leg of osrmRoute?.legs ?? []) {
    for (const s of leg.steps ?? []) {
      const coords: [number, number][] = (s.geometry?.coordinates ?? []).map(([lon, lat]: [number, number]) => [r5(lat), r5(lon)])
      const classes: string[] = (s.intersections ?? []).flatMap((i: any) => i.classes ?? [])
      const name = String(s.name ?? '').trim()
      const eligible =
        s.mode === 'driving' &&
        !!name &&
        !EXCLUDED_NAME.test(name) &&
        !(s.ref && EXCLUDED_REF.test(String(s.ref))) &&
        !classes.some((c) => EXCLUDED_CLASSES.has(c)) &&
        !EXCLUDED_MANEUVERS.has(s.maneuver?.type) &&
        coords.length >= 2 &&
        Number(s.distance) >= 40
      out.push({ name, lenM: Number(s.distance) || 0, eligible, coords: eligible ? coords : [] })
    }
  }
  return out
}

function fnv1a(s: string) {
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return h >>> 0
}
function mulberry32(seed: number) {
  let a = seed
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Point `d` meters along a polyline, on its geometry. */
function pointAlong(coords: [number, number][], d: number): [number, number] {
  let left = Math.max(0, d)
  for (let i = 1; i < coords.length; i++) {
    const seg = haversine(coords[i - 1], coords[i])
    if (left <= seg || i === coords.length - 1) {
      const f = seg > 0 ? Math.min(1, left / seg) : 0
      return [coords[i - 1][0] + (coords[i][0] - coords[i - 1][0]) * f, coords[i - 1][1] + (coords[i][1] - coords[i - 1][1]) * f]
    }
    left -= seg
  }
  return coords[coords.length - 1]
}

/** Where on the route each rider gets on and off, as shares of its length. The first rider rides most of the way. */
const LEGS: [[number, number], [number, number]][] = [
  [[0.05, 0.35], [0.65, 0.95]],
  [[0.2, 0.5], [0.55, 0.9]],
]
/** Used when a route is mostly highway: on anywhere in the first half, off anywhere in the second. */
const WIDE: [[number, number], [number, number]] = [[0, 0.5], [0.5, 1]]

/**
 * Up to ROUTE_RIDERS riders who get on and off on local streets of this route, in travel order.
 * The same route always gets the same riders. A short route, or one with no local streets, gets fewer or none.
 */
export function routeRiders(routeKey: string, steps: RouteStep[]): RouteRider[] {
  const total = steps.reduce((s, x) => s + x.lenM, 0)
  if (total < MIN_ROUTE_M) return []
  // Away from both ends, and apart from each other, so every stop is its own place on the map.
  // The wide pass allows stops closer together, for routes whose only local streets are near the ends.
  const strict = { margin: Math.min(500, Math.max(150, total * 0.06)), gap: Math.min(1200, Math.max(150, total * 0.08)) }
  const loose = { margin: 100, gap: 100 }

  const spansFor = (margin: number) => {
    const spans: { from: number; to: number; step: RouteStep; off: number }[] = []
    let off = 0
    for (const step of steps) {
      if (step.eligible) {
        const edge = Math.min(30, step.lenM / 4)
        const from = Math.max(off + edge, margin)
        const to = Math.min(off + step.lenM - edge, total - margin)
        if (to - from > 1) spans.push({ from, to, step, off })
      }
      off += step.lenM
    }
    return spans
  }
  const strictSpans = spansFor(strict.margin)
  const looseSpans = spansFor(loose.margin)
  if (!looseSpans.length) return []

  const rng = mulberry32(fnv1a(`${routeKey}|route-riders-v${ROUTE_RIDERS_VERSION}`))
  const taken: number[] = []

  /** A stop on a local street between two shares of the route, clear of the stops already placed. */
  const place = ([lo, hi]: [number, number], spans: typeof looseSpans, gap: number, after = -Infinity): RouteStop | null => {
    const a = Math.max(lo * total, after + gap), b = hi * total
    const inRange = spans.map((s) => ({ s, from: Math.max(s.from, a), to: Math.min(s.to, b) })).filter((x) => x.to > x.from)
    const usable = inRange.reduce((n, x) => n + (x.to - x.from), 0)
    if (usable <= 0) return null
    for (let tries = 0; tries < 40; tries++) {
      let t = rng() * usable
      const x = inRange.find((y) => (t -= y.to - y.from) < 0) ?? inRange[inRange.length - 1]
      const atM = Math.min(x.to, Math.max(x.from, x.to + t))
      if (!taken.every((m) => Math.abs(m - atM) >= gap)) continue
      taken.push(atM)
      const geomLen = x.s.step.coords.slice(1).reduce((n, p, j) => n + haversine(x.s.step.coords[j], p), 0)
      const scale = x.s.step.lenM > 0 ? geomLen / x.s.step.lenM : 1
      const [lat, lon] = pointAlong(x.s.step.coords, (atM - x.s.off) * scale)
      return { area: x.s.step.name, lat: r5(lat), lon: r5(lon), atM: Math.round(atM) }
    }
    return null
  }
  /** Both stops of one rider, or none. */
  const both = ([on, off]: [[number, number], [number, number]], spans: typeof looseSpans, gap: number) => {
    const from = place(on, spans, gap)
    const to = from && place(off, spans, gap, from.atM)
    if (from && !to) taken.pop()
    return from && to ? { from, to } : null
  }

  const riders: RouteRider[] = []
  for (const [i, legs] of LEGS.slice(0, ROUTE_RIDERS).entries()) {
    const stops = both(legs, strictSpans, strict.gap) ?? both(WIDE, looseSpans, loose.gap)
    if (!stops) continue
    const roll = rng()
    riders.push({
      id: `route-${i + 1}`, ...stops,
      timeMode: rng() < 0.5 ? 'arrive' : 'depart',
      mobility: roll < 0.55 ? 'none' : roll < 0.85 ? 'walker' : 'wheelchair',
      companions: rng() < 0.15 ? 1 : 0,
    })
  }
  return riders
}
