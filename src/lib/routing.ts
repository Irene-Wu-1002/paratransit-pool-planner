import type { Place, RouteEstimate } from './types'
import { parseOsrmSteps } from './sharedStops.ts'

const r6 = (n: number) => n.toFixed(6)
export function pairKey(a: Place | null, b: Place | null): string | null {
  if (!a?.located || !b?.located || a.lat == null || a.lon == null || b.lat == null || b.lon == null) return null
  return `${r6(a.lon)},${r6(a.lat)};${r6(b.lon)},${r6(b.lat)}`
}

const cache = new Map<string, RouteEstimate>()
const inflight = new Map<string, Promise<RouteEstimate>>()
let chain: Promise<unknown> = Promise.resolve()
let lastAt = 0

/** One OSRM request per endpoint pair: cached, de-duplicated while in flight, at most one request per second. No retries. */
function requestRoute(key: string, timeoutMs = 12000): Promise<RouteEstimate> {
  const hit = cache.get(key)
  if (hit) return Promise.resolve(hit)
  const pending = inflight.get(key)
  if (pending) return pending
  const run = async () => {
    const wait = lastAt + 1000 - Date.now()
    if (wait > 0) await new Promise((r) => setTimeout(r, wait))
    lastAt = Date.now()
    const ctrl = new AbortController()
    const t = setTimeout(() => ctrl.abort(), timeoutMs)
    try {
      const url = `https://router.project-osrm.org/route/v1/driving/${key}?overview=full&geometries=geojson&steps=true&alternatives=false&generate_hints=false`
      const res = await fetch(url, { signal: ctrl.signal })
      if (!res.ok) throw new Error(`Route failed (${res.status})`)
      const json = await res.json()
      const route = json.code === 'Ok' ? json.routes?.[0] : null
      if (!route?.geometry?.coordinates?.length) throw new Error(json.message || 'No route found')
      const est: RouteEstimate = {
        key,
        distanceM: route.distance,
        durationS: route.duration,
        coords: route.geometry.coordinates.map(([lon, lat]: [number, number]) => [Math.round(lat * 1e5) / 1e5, Math.round(lon * 1e5) / 1e5]),
        fetchedAt: Date.now(),
        steps: parseOsrmSteps(route),
      }
      cache.set(key, est)
      return est
    } finally {
      clearTimeout(t)
    }
  }
  const p = chain.then(run, run)
  chain = p.catch(() => undefined)
  inflight.set(key, p)
  p.then(() => inflight.delete(key), () => inflight.delete(key))
  return p
}

/** Driving route from the public OSRM server, including step metadata. */
export function fetchRoute(a: Place, b: Place): Promise<RouteEstimate> {
  const key = pairKey(a, b)
  if (!key) return Promise.reject(new Error('Both places need located addresses'))
  return requestRoute(key)
}

/**
 * Adds step metadata to an older saved route. Keeps its existing geometry, distance and duration unchanged.
 */
export function enrichRoute(route: RouteEstimate): Promise<RouteEstimate> {
  if (route.steps) return Promise.resolve(route)
  return requestRoute(route.key).then((full) => ({ ...route, steps: full.steps ?? [] }))
}

export const minutes = (s: number) => Math.max(1, Math.round(s / 60))
export const miles = (m: number) => {
  const mi = m / 1609.344
  return mi < 10 ? mi.toFixed(1) : String(Math.round(mi))
}
