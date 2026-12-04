import type { Place } from './types'
import { NYC_RINGS } from './nycBoundary.ts'

/**
 * Access-A-Ride's service area: the five boroughs, plus a corridor up to 3/4 mile past the city line into nearby
 * Nassau and Westchester. It does not serve New Jersey.
 * https://www.mta.info/accessibility/access-a-ride/take-a-trip
 */
export const CORRIDOR_M = 1207
/** Outside the city and west of this longitude is New Jersey (across the Hudson, Kill Van Kull or Arthur Kill). */
const NJ_WEST_OF = -73.915

export const SERVICE_AREA_TEXT = 'Access-A-Ride serves New York City and up to 3/4 mile past the city line into Nassau and Westchester.'

// Meters on a flat plane around New York, close enough at this scale.
const KX = 111_320 * Math.cos((40.7 * Math.PI) / 180)
const KY = 110_540

function inRing(lon: number, lat: number, ring: [number, number][]) {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]
    const [xj, yj] = ring[j]
    if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

/** Whether a point is inside the city limits, including its rivers and harbor. */
export const inNyc = (lon: number, lat: number) => NYC_RINGS.some((r) => inRing(lon, lat, r))

/** Meters from a point outside the city to the nearest city line. */
export function metersToNyc(lon: number, lat: number) {
  const px = lon * KX
  const py = lat * KY
  let best = Infinity
  for (const ring of NYC_RINGS) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const ax = ring[j][0] * KX, ay = ring[j][1] * KY
      const dx = ring[i][0] * KX - ax, dy = ring[i][1] * KY - ay
      const len = dx * dx + dy * dy
      const t = len ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len)) : 0
      best = Math.min(best, Math.hypot(px - ax - t * dx, py - ay - t * dy))
    }
  }
  return best
}

/** Whether a located place is in the Access-A-Ride service area. */
export function inServiceArea(p: Place) {
  if (!p.located || p.lat == null || p.lon == null) return false
  if (inNyc(p.lon, p.lat)) return true
  return p.lon > NJ_WEST_OF && metersToNyc(p.lon, p.lat) <= CORRIDOR_M
}

/**
 * Whether a place is known to be outside the service area: located outside it, or a not-yet-located suggestion or
 * typed address in New Jersey. Other unlocated addresses can't be checked here.
 */
export const knownOutside = (p: Place) => (p.located ? !inServiceArea(p) : /,\s*NJ\b/.test(p.label))
