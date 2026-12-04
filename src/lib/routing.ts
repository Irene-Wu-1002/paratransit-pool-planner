import type { Place, RouteEstimate } from './types'
import type { Matrix } from './pool'
import { parseOsrmSteps, type RouteStep } from './routeRiders.ts'

const r6 = (n: number) => n.toFixed(6)
export function pairKey(a: Place | null, b: Place | null): string | null {
  if (!a?.located || !b?.located || a.lat == null || a.lon == null || b.lat == null || b.lon == null) return null
  return `${r6(a.lon)},${r6(a.lat)};${r6(b.lon)},${r6(b.lat)}`
}

const routes = new Map<string, Promise<RouteEstimate>>()
const matrices = new Map<string, Promise<Matrix>>()
/** Street-by-street steps of each route loaded this session. Kept in memory only, so saved trips stay small. */
const stepsByKey = new Map<string, RouteStep[]>()
let chain: Promise<unknown> = Promise.resolve()
let lastAt = 0

/** All OSRM requests take turns, at most one per second. No retries. */
function getJson(path: string, timeoutMs = 12000): Promise<any> {
  const run = async () => {
    const wait = lastAt + 1000 - Date.now()
    if (wait > 0) await new Promise((r) => setTimeout(r, wait))
    lastAt = Date.now()
    const ctrl = new AbortController()
    const t = setTimeout(() => ctrl.abort(), timeoutMs)
    try {
      const res = await fetch('https://router.project-osrm.org/' + path, { signal: ctrl.signal })
      if (!res.ok) throw new Error(`Routing failed (${res.status})`)
      return await res.json()
    } finally {
      clearTimeout(t)
    }
  }
  const p = chain.then(run, run)
  chain = p.catch(() => undefined)
  return p
}

/** Runs once per key: repeats share the pending request or the saved answer; a failure can be tried again. */
function once<T>(store: Map<string, Promise<T>>, key: string, load: () => Promise<T>) {
  const hit = store.get(key)
  if (hit) return hit
  const p = load()
  store.set(key, p)
  p.catch(() => store.delete(key))
  return p
}

/** `key` lists the points to drive through, in order: "lon,lat;lon,lat". */
const requestRoute = (key: string) => once(routes, key, async (): Promise<RouteEstimate> => {
  const json = await getJson(`route/v1/driving/${key}?overview=full&geometries=geojson&steps=true&alternatives=false&generate_hints=false`)
  const route = json.code === 'Ok' ? json.routes?.[0] : null
  if (!route?.geometry?.coordinates?.length) throw new Error(json.message || 'No route found')
  stepsByKey.set(key, parseOsrmSteps(route))
  return {
    key,
    distanceM: route.distance,
    durationS: route.duration,
    coords: route.geometry.coordinates.map(([lon, lat]: [number, number]) => [Math.round(lat * 1e5) / 1e5, Math.round(lon * 1e5) / 1e5]),
    fetchedAt: Date.now(),
  }
})

/** Driving route from the public OSRM server. */
export function fetchRoute(a: Place, b: Place): Promise<RouteEstimate> {
  const key = pairKey(a, b)
  if (!key) return Promise.reject(new Error('Both places need located addresses'))
  return requestRoute(key)
}

/** The streets a route between two places drives along, in order. Shares its request with fetchRoute. */
export async function fetchRouteSteps(a: Place, b: Place): Promise<RouteStep[]> {
  const key = pairKey(a, b)
  if (!key) throw new Error('Both places need located addresses')
  await requestRoute(key)
  return stepsByKey.get(key) ?? []
}

const pointsKey = (points: [number, number][]) => points.map(([lon, lat]) => `${r6(lon)},${r6(lat)}`).join(';')

/** Driving route through every stop, in order. Points are [longitude, latitude]. */
export const fetchRouteThrough = (points: [number, number][]) => requestRoute(pointsKey(points))

/** Driving seconds between every two points. Points are [longitude, latitude]. */
export function fetchMatrix(points: [number, number][]): Promise<Matrix> {
  const key = pointsKey(points)
  return once(matrices, key, async () => {
    const json = await getJson(`table/v1/driving/${key}?annotations=duration&generate_hints=false`)
    if (json.code !== 'Ok' || json.durations?.length !== points.length) throw new Error(json.message || 'No travel times found')
    return json.durations as Matrix
  })
}

export const minutes = (s: number) => Math.max(1, Math.round(s / 60))
export const miles = (m: number) => {
  const mi = m / 1609.344
  return mi < 10 ? mi.toFixed(1) : String(Math.round(mi))
}
