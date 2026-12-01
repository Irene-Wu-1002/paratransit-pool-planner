import type { Place } from './types'

/**
 * Address search provider. Only the typed query text is sent; never notes, phone numbers or profile data.
 * Swap `activeProvider` to change geocoders without touching the UI.
 */
export interface GeocodeProvider {
  id: string
  attribution: { text: string; href: string }
  search: (query: string, signal: AbortSignal) => Promise<Place[]>
}

const STATE_ABBR: Record<string, string> = { 'New York': 'NY', 'New Jersey': 'NJ', Connecticut: 'CT', Pennsylvania: 'PA' }
const SKIP_TYPES = new Set(['country', 'state'])

interface PhotonFeature {
  geometry: { type: string; coordinates: [number, number] }
  properties: Record<string, any>
}

export function normalizePhoton(f: PhotonFeature): Place | null {
  const p = f.properties ?? {}
  if (SKIP_TYPES.has(p.type)) return null
  const [lon, lat] = f.geometry?.coordinates ?? []
  if (typeof lat !== 'number' || typeof lon !== 'number') return null
  const isStreet = p.osm_key === 'highway' || p.type === 'street'
  const streetName: string | undefined = p.street ?? (isStreet ? p.name : undefined)
  const line1 = [p.housenumber, streetName].filter(Boolean).join(' ')
  const area = p.district && p.district !== p.city ? `${p.district}, ${p.city ?? ''}`.replace(/, $/, '') : p.city ?? p.locality ?? p.county
  const state = [STATE_ABBR[p.state] ?? p.state, p.postcode].filter(Boolean).join(' ')
  const label = [line1, area, state].filter(Boolean).join(', ')
  const name = p.name && p.name !== streetName && !isStreet ? String(p.name) : undefined
  if (!label && !name) return null
  return {
    label: label || name!,
    name,
    lat,
    lon,
    providerId: `photon:osm:${p.osm_type}/${p.osm_id}`,
    located: true,
    noHouseNumber: !p.housenumber && ['house', 'street'].includes(p.type),
  }
}

export const photon: GeocodeProvider = {
  id: 'photon',
  attribution: { text: 'Address data © OpenStreetMap contributors', href: 'https://www.openstreetmap.org/copyright' },
  async search(query, signal) {
    const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(query)}&limit=5&lang=en&lat=40.75&lon=-73.96&bbox=-74.3,40.45,-73.65,40.95`
    const res = await fetch(url, { signal })
    if (!res.ok) throw new Error(`Search failed (${res.status})`)
    const json = await res.json()
    const seen = new Set<string>()
    const out: Place[] = []
    for (const f of json.features ?? []) {
      const pl = normalizePhoton(f)
      if (!pl) continue
      const k = `${pl.name ?? ''}|${pl.label}`.toLowerCase()
      if (seen.has(k)) continue
      seen.add(k)
      out.push(pl)
    }
    return out
  },
}

export const activeProvider: GeocodeProvider = photon

const cache = new Map<string, Place[]>()
export class SearchTimeout extends Error {}

/** Cached, abortable search with a timeout. */
export async function searchPlaces(query: string, signal: AbortSignal, timeoutMs = 8000): Promise<Place[]> {
  const key = `${activeProvider.id}:${query.trim().toLowerCase().replace(/\s+/g, ' ')}`
  const hit = cache.get(key)
  if (hit) return hit
  const ctrl = new AbortController()
  let timedOut = false
  const t = setTimeout(() => { timedOut = true; ctrl.abort() }, timeoutMs)
  const onAbort = () => ctrl.abort()
  signal.addEventListener('abort', onAbort)
  try {
    const r = await activeProvider.search(query.trim(), ctrl.signal)
    cache.set(key, r)
    return r
  } catch (e) {
    if (timedOut) throw new SearchTimeout('timeout')
    throw e
  } finally {
    clearTimeout(t)
    signal.removeEventListener('abort', onAbort)
  }
}

/** Text shown in an address field for a chosen place. */
export const placeText = (p: Place) => (p.name ? `${p.name}, ${p.label}` : p.label)

/** Approximate distance in meters between two located places. */
export function metersBetween(a: Place, b: Place) {
  if (a.lat == null || b.lat == null || a.lon == null || b.lon == null) return Infinity
  const R = 6371000
  const toR = (d: number) => (d * Math.PI) / 180
  const dLat = toR(b.lat - a.lat)
  const dLon = toR(b.lon - a.lon)
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toR(a.lat)) * Math.cos(toR(b.lat)) * Math.sin(dLon / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(h))
}
