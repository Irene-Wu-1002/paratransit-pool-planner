import type { RouteEstimate, RouteStepLite } from './types'

/** Bump to regenerate every estimated shared-stop set. */
export const SHARED_STOPS_VERSION = 1
/** Estimated total shared-ride allowance, including detours and pickups/drop-offs. */
export const SHARED_RIDE_EXTRA_MINUTES = 20

export interface SharedStop {
  n: number
  lat: number
  lon: number
  /** Street name taken from OSRM step data. */
  street: string
  /** Distance along the route from the start, in meters. */
  atM: number
}

const r5 = (n: number) => Math.round(n * 1e5) / 1e5
export function haversine(a: [number, number], b: [number, number]) {
  const toR = (d: number) => (d * Math.PI) / 180
  const dLat = toR(b[0] - a[0])
  const dLon = toR(b[1] - a[1])
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toR(a[0])) * Math.cos(toR(b[0])) * Math.sin(dLon / 2) ** 2
  return 2 * 6371000 * Math.asin(Math.sqrt(h))
}

// Roads where a shared stop would be implausible.
const EXCLUDED_NAME = /\b(expressway|expwy|expy|parkway|pkwy|highway|hwy|freeway|fwy|turnpike|tpke|thruway|interstate|bridge|tunnel|ramp|viaduct|causeway|exit|approach|fdr)\b|^I-?\s?\d/i
const EXCLUDED_REF = /^(I|US)[\s-]?\d/i
const EXCLUDED_CLASSES = new Set(['motorway', 'tunnel', 'ferry', 'toll', 'restricted'])
const EXCLUDED_MANEUVERS = new Set(['on ramp', 'off ramp', 'merge', 'fork', 'roundabout', 'rotary', 'exit roundabout', 'exit rotary', 'roundabout turn'])

/** Reduce an OSRM route (requested with steps=true) to compact step metadata. */
export function parseOsrmSteps(osrmRoute: any): RouteStepLite[] {
  const out: RouteStepLite[] = []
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

/** Point at `d` meters along a polyline (linear interpolation between vertices, so it stays on the geometry). */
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

/** Endpoint margin and minimum separation (meters), proportional to route length within sensible bounds. */
export function stopSpacing(totalM: number) {
  return { margin: Math.min(600, Math.max(250, totalM * 0.12)), gap: Math.min(2500, Math.max(300, totalM * 0.18)) }
}

/**
 * 1–3 estimated shared stops on eligible named local-street steps of the actual road geometry, in travel order.
 * Deterministic: seeded from the ordered endpoint key and SHARED_STOPS_VERSION. Returns fewer (or none) when
 * the route is short or has too little eligible street length, rather than clustering or leaving the road.
 */
export function pickSharedStops(route: Pick<RouteEstimate, 'key' | 'distanceM' | 'steps'>): SharedStop[] {
  const steps = route.steps
  if (!steps?.length) return []
  const total = steps.reduce((s, x) => s + x.lenM, 0) || route.distanceM
  if (total < 800) return []
  const { margin, gap } = stopSpacing(total)

  const spans: { from: number; to: number; step: RouteStepLite; off: number }[] = []
  let off = 0
  for (const st of steps) {
    if (st.eligible && st.coords.length >= 2) {
      const edge = Math.min(30, st.lenM / 4)
      const from = Math.max(off + edge, margin)
      const to = Math.min(off + st.lenM - edge, total - margin)
      if (to - from > 1) spans.push({ from, to, step: st, off })
    }
    off += st.lenM
  }
  const usable = spans.reduce((s, x) => s + (x.to - x.from), 0)
  if (usable <= 0) return []

  const rng = mulberry32(fnv1a(`${route.key}|shared-v${SHARED_STOPS_VERSION}`))
  const want = 1 + Math.floor(rng() * 3)
  const chosen: { atM: number; span: (typeof spans)[number] }[] = []
  for (let tries = 0; tries < 80 && chosen.length < want; tries++) {
    let t = rng() * usable
    const span = spans.find((x) => (t -= x.to - x.from) < 0) ?? spans[spans.length - 1]
    const atM = Math.min(span.to, Math.max(span.from, span.to + t)) // t is the (negative) remainder within the span
    if (chosen.every((c) => Math.abs(c.atM - atM) >= gap)) chosen.push({ atM, span })
  }
  return chosen
    .sort((a, b) => a.atM - b.atM)
    .map((c, i) => {
      const geomLen = c.span.step.coords.slice(1).reduce((s, p, j) => s + haversine(c.span.step.coords[j], p), 0)
      const scale = c.span.step.lenM > 0 ? geomLen / c.span.step.lenM : 1
      const [lat, lon] = pointAlong(c.span.step.coords, (c.atM - c.span.off) * scale)
      return { n: i + 1, lat, lon, street: c.span.step.name, atM: Math.round(c.atM) }
    })
}

/** Add the total sharing allowance once, independently of the illustrative stop count. */
export function journeyBreakdown(durationS: number, _stopCount = 0) {
  const drivingMin = Math.max(1, Math.round(durationS / 60))
  return {
    totalMin: drivingMin + SHARED_RIDE_EXTRA_MINUTES,
    drivingMin,
    stopMin: SHARED_RIDE_EXTRA_MINUTES,
  }
}
