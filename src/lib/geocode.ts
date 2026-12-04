import type { Place } from './types'
import { knownOutside } from './serviceArea.ts'

export interface Around {
  /** Stores with many branches are listed closest to this point first. */
  near?: Place | null
  /** The other end of the trip, which can't also be this end. */
  other?: Place | null
}

/**
 * West, south, east and north edges of the rectangle that is searched: New York City plus the Access-A-Ride corridor
 * (see serviceArea.ts). It still holds parts of New Jersey, which are listed last and marked.
 */
const AREA = [-74.27, 40.48, -73.68, 40.93]

/** Places in the service area first, then known outside ones, which the address box marks. */
const areaFirst = (ps: Place[]) => [...ps.filter((p) => !knownOutside(p)), ...ps.filter(knownOutside)].slice(0, MAX_RESULTS)

/**
 * Address search provider. Only the typed query text and a rough location (about 1 km) for the rider or the other end
 * of the trip are sent; never notes, phone numbers or profile data.
 * `activeProvider` picks Google when a key is set, and Photon otherwise, without touching the UI.
 */
export interface GeocodeProvider {
  id: 'photon' | 'google'
  attribution: { text: string; href?: string }
  search: (query: string, signal: AbortSignal, around?: Around) => Promise<Place[]>
  /** Looks up the location of a suggestion that came without one, once the rider picks it. */
  resolve?: (place: Place, signal: AbortSignal) => Promise<Place>
}

const STATE_ABBR: Record<string, string> = { 'New York': 'NY', 'New Jersey': 'NJ', Connecticut: 'CT', Pennsylvania: 'PA' }
const SKIP_TYPES = new Set(['country', 'state'])

export interface PhotonFeature {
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

const MAX_RESULTS = 5
/** Things found on store property that a rider would not book a ride to. */
const UTILITIES = new Set(['atm', 'bicycle_parking', 'charging_station', 'parking', 'parking_entrance', 'toilets', 'vending_machine'])
/** Amenities with one well-known location, where the best name match matters more than distance. */
const LANDMARKS = new Set(['college', 'hospital', 'university'])
const STORE_KEYS = new Set(['shop', 'amenity', 'healthcare', 'office', 'craft'])
const STORE_BUILDINGS = new Set(['commercial', 'retail', 'supermarket'])
/** Two spots with the same name this close are one store listed twice. */
const SAME_STORE_M = 100
/** A department such as "Costco Pharmacy" this close to "Costco" is part of that store. */
const SAME_SITE_M = 300

const words = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f'’]/g, '').toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []

/** Words riders add to a kind of place ("dialysis center") that say nothing about which kind it is. */
const FILLER = new Set(['center', 'centre', 'store', 'shop', 'office', 'the', 'inc', 'llc'])
/** Streets, neighborhoods and plain addresses, which are never a kind-of-place match. */
const AREA_KEYS = new Set(['highway', 'place', 'boundary'])

const isUtility = ({ properties: p }: PhotonFeature) =>
  (p.osm_key === 'amenity' && UTILITIES.has(p.osm_value)) ||
  p.osm_key === 'information' ||
  (p.osm_key === 'tourism' && p.osm_value === 'information')
function isStore(f: PhotonFeature) {
  const { osm_key: k, osm_value: v } = f.properties
  if (k === 'building') return STORE_BUILDINGS.has(v)
  return STORE_KEYS.has(k) && !LANDMARKS.has(v) && !isUtility(f)
}
/** A named place someone can be dropped off at, of any kind. */
const isPlace = (f: PhotonFeature) => !!f.properties.name && !AREA_KEYS.has(f.properties.osm_key) && !isUtility(f)

/** Whether every query word starts a word of `n`, in any order. */
const hasAll = (n: string[], q: string[]) => q.every((w) => n.some((x) => x.startsWith(w)))
/**
 * Whether the name ends with the query words after its own first word, as in "Astoria Dialysis Center" or "MedRite
 * Urgent Care", but not "Thompson Central Park New York" or "School of Medicine at Mount Sinai".
 */
const endsWithKind = (n: string[], q: string[]) => {
  const s = n[0] === 'the' ? n.slice(1) : n
  for (let i = 1; i + q.length <= s.length; i++) {
    if (['at', 'of', 'on'].includes(s[i - 1])) continue
    if (q.every((w, j) => s[i + j].startsWith(w)) && s.slice(i + q.length).every((w) => FILLER.has(w))) return true
  }
  return false
}
/** Whether one of a place's categories (pharmacy, dialysis, dialysis_center) is what the rider typed. */
const kindMatches = (kinds: string[], q: string[]) => {
  const core = q.filter((w) => !FILLER.has(w))
  const ks = kinds.flatMap(words)
  return core.length > 0 && core.every((w) => ks.some((k) => k === w || (w.length >= 4 && k.startsWith(w))))
}
/** Whether the map category of `f` (amenity=pharmacy, healthcare=dialysis) is what the rider typed. */
const isKindOf = (f: PhotonFeature, q: string[]) => kindMatches([String(f.properties.osm_value ?? '')], q)

/** A named place in the results, with its categories. */
export interface KindCandidate { name: string; kinds: string[] }

/**
 * Whether the rider typed a kind of place ("dialysis", "pharmacy", "urgent care") rather than the name of one. True
 * when that is the category of a result, or when it ends the names of two or more different places ("Astoria
 * Dialysis Center", "Ridgewood Dialysis Center").
 */
export function isKindSearch(places: KindCandidate[], q: string[]) {
  if (places.some((p) => kindMatches(p.kinds, q))) return true
  const named = new Set(places.map((p) => words(p.name)).filter((n) => endsWithKind(n, q)).map((n) => n.join(' ')))
  return named.size >= 2
}

/**
 * Lists places closest to `near` first when the rider typed a kind of place ("dialysis", "pharmacy") or a store with
 * many branches ("cvs", "costco"). Photon alone barely weighs distance, so a clinic across the city can come before
 * one nearby. Street addresses, landmarks and one-of-a-kind places keep Photon's order.
 */
export function rankNearby(features: PhotonFeature[], query: string, { near, other }: Around = {}): PhotonFeature[] {
  const q = words(query)
  if (!near?.located || near.lat == null || near.lon == null || !q.length) return features
  const kind = isKindSearch(features.filter(isPlace).map((f) => ({ name: String(f.properties.name), kinds: [String(f.properties.osm_value ?? '')] })), q)
  const matches = features
    .flatMap((f) => {
      const n = words(String(f.properties?.name ?? ''))
      const [lon, lat] = f.geometry?.coordinates ?? []
      if (typeof lat !== 'number' || typeof lon !== 'number') return []
      if (kind ? !isPlace(f) || !(hasAll(n, q) || isKindOf(f, q)) : !isStore(f) || !hasAll(n, q)) return []
      const at: Place = { label: '', lat, lon, located: true }
      return [{ f, name: n.join(' '), at, m: metersBetween(near, at) }]
    })
  if (!kind) {
    const main = features.find((f) => !isUtility(f))
    if (!matches.some((x) => x.f === main)) return features
    const isChain = matches.some((a, i) => matches.slice(i + 1).some((b) => a.name === b.name && metersBetween(a.at, b.at) > SAME_STORE_M))
    if (!isChain) return features
  }

  // Shortest names first, so "Costco" is kept over "Costco Food Court" in the same building.
  const kept: typeof matches = []
  for (const x of [...matches].sort((a, b) => a.name.length - b.name.length || a.m - b.m)) {
    const repeat = kept.some((k) => {
      const d = metersBetween(k.at, x.at)
      return k.name === x.name ? d <= SAME_STORE_M : x.name.startsWith(k.name + ' ') && d <= SAME_SITE_M
    })
    if (!repeat) kept.push(x)
  }
  const nearest = kept.filter((x) => !other || metersBetween(other, x.at) >= 25).sort((a, b) => a.m - b.m).map((x) => x.f)
  const matched = new Set(matches.map((x) => x.f))
  return [...nearest, ...features.filter((f) => !matched.has(f) && !isUtility(f))]
}

export const photon: GeocodeProvider = {
  id: 'photon',
  attribution: { text: 'Address data © OpenStreetMap contributors', href: 'https://www.openstreetmap.org/copyright' },
  async search(query, signal, around) {
    const at = roughly(around?.near)
    // Ask for many results near the trip, so the closest branches are among them.
    const bias = at ? `&limit=50&lat=${at.lat}&lon=${at.lon}` : `&limit=${MAX_RESULTS}&lat=40.75&lon=-73.96`
    const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(query)}${bias}&lang=en&bbox=${AREA.join(',')}`
    const res = await fetch(url, { signal })
    if (!res.ok) throw new Error(`Search failed (${res.status})`)
    const json = await res.json()
    const seen = new Set<string>()
    const out: Place[] = []
    for (const f of rankNearby(json.features ?? [], query, around)) {
      const pl = normalizePhoton(f)
      if (!pl) continue
      const k = `${pl.name ?? ''}|${pl.label}`.toLowerCase()
      if (seen.has(k)) continue
      seen.add(k)
      out.push(pl)
    }
    return areaFirst(out)
  },
}

/** Google Maps Platform key for Places API (New), from `.env.local`. Without one, Photon is used. */
const GOOGLE_KEY: string | undefined = import.meta.env?.VITE_GOOGLE_MAPS_API_KEY
const GOOGLE_API = 'https://places.googleapis.com/v1/places'
/**
 * Suggestions within this distance of the trip are preferred (meters; Google allows up to 50 km). Measured in Dec 2026
 * from Cornell Tech: at 10 km the closest "dialysis" suggestion was 5.7 km away, at 2 km it was 0.3 km. Names and
 * addresses came back the same; at 1 km nearby hospitals started to crowd out "lenox hill hospital".
 */
const BIAS_RADIUS_M = 2_000
/** Suggestions farther than this from the trip are outside the NYC area that can be searched. */
const MAX_DISTANCE_M = 80_000
/** Google types too general to say what kind of place something is. */
const GENERIC_TYPES = new Set(['establishment', 'point_of_interest', 'geocode'])

/** One `placePrediction` from Places Autocomplete (New). */
export interface GooglePrediction {
  placeId: string
  text?: { text: string }
  structuredFormat?: { mainText?: { text: string }; secondaryText?: { text: string } }
  types?: string[]
  distanceMeters?: number
}

const noCountry = (s: string) => s.replace(/,\s*(USA|United States)$/, '')

/** A suggestion as a place whose location is looked up only when the rider picks it. */
export function normalizeGoogle(p: GooglePrediction): Place | null {
  const main = p.structuredFormat?.mainText?.text ?? p.text?.text
  if (!p.placeId || !main) return null
  const rest = noCountry(p.structuredFormat?.secondaryText?.text ?? '')
  const named = !!rest && !!p.types?.includes('establishment')
  return {
    label: named ? rest : [main, rest].filter(Boolean).join(', '),
    name: named ? main : undefined,
    providerId: `google:${p.placeId}`,
    located: false,
  }
}

/**
 * Drops suggestions far outside the NYC area, and lists the closest first when the rider typed a kind of place
 * ("dialysis", "pharmacy"), or when suggestions share a name: branches of a chain ("Costco Wholesale") or the same
 * address in different towns ("1 East 1st Street"). Other names, landmarks and addresses keep Google's order.
 */
export function rankGoogle(preds: GooglePrediction[], query: string): GooglePrediction[] {
  const inArea = preds.filter((p) => p.distanceMeters == null || p.distanceMeters <= MAX_DISTANCE_M)
  const q = words(query)
  const main = (p: GooglePrediction) => (p.structuredFormat?.mainText?.text ?? p.text?.text ?? '').toLowerCase()
  const sameName = new Set(inArea.map(main)).size < inArea.length
  // Google adds a branch or doctor after the name: "CityMD East 37th Urgent Care - NYC", "… Dialysis Center: Greaney MD".
  const places = inArea
    .filter((p) => p.types?.includes('establishment'))
    .map((p) => ({ name: main(p).split(/ [-–|] |: /)[0], kinds: (p.types ?? []).filter((t) => !GENERIC_TYPES.has(t)) }))
  if (!q.length || !(sameName || isKindSearch(places, q))) return inArea
  return [...inArea].sort((a, b) => (a.distanceMeters ?? Infinity) - (b.distanceMeters ?? Infinity))
}

/** One token from the first letter typed to the place picked, so Google bills the suggestions as one session. */
let session = ''
const sessionToken = () => (session ||= globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`)

async function googleFetch(url: string, init: RequestInit) {
  const res = await fetch(url, { ...init, headers: { 'X-Goog-Api-Key': GOOGLE_KEY ?? '', ...init.headers } })
  const json = await res.json().catch(() => ({}))
  if (!res.ok) {
    console.warn('Google Places:', json?.error?.message ?? res.status)
    throw new Error(`Search failed (${res.status})`)
  }
  return json
}

export const google: GeocodeProvider = {
  id: 'google',
  attribution: { text: 'Google Maps' },
  async search(query, signal, around) {
    const at = roughly(around?.near)
    const point = at && { latitude: Number(at.lat), longitude: Number(at.lon) }
    const area = { rectangle: { low: { latitude: AREA[1], longitude: AREA[0] }, high: { latitude: AREA[3], longitude: AREA[2] } } }
    const json = await googleFetch(`${GOOGLE_API}:autocomplete`, {
      method: 'POST',
      signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        input: query,
        sessionToken: sessionToken(),
        languageCode: 'en',
        includedRegionCodes: ['us'],
        // Near the trip when it is known (and how far each suggestion is); otherwise only inside the NYC area.
        ...(point ? { locationBias: { circle: { center: point, radius: BIAS_RADIUS_M } }, origin: point } : { locationRestriction: area }),
      }),
    })
    const preds: GooglePrediction[] = (json.suggestions ?? []).flatMap((s: { placePrediction?: GooglePrediction }) => s.placePrediction ?? [])
    return areaFirst(rankGoogle(preds, query).flatMap((p) => normalizeGoogle(p) ?? []))
  },
  async resolve(place, signal) {
    const id = place.providerId?.replace(/^google:/, '')
    if (!id) return place
    // English like the suggestions; otherwise Google follows the browser's language ("…NY 10044美國").
    const json = await googleFetch(`${GOOGLE_API}/${encodeURIComponent(id)}?languageCode=en&sessionToken=${encodeURIComponent(sessionToken())}`, {
      signal,
      // Essentials fields only; the name already came with the suggestion.
      headers: { 'X-Goog-FieldMask': 'location,formattedAddress,addressComponents' },
    })
    session = ''
    const { latitude: lat, longitude: lon } = json.location ?? {}
    if (typeof lat !== 'number' || typeof lon !== 'number') throw new Error('Place has no location')
    const parts: { types?: string[] }[] = json.addressComponents ?? []
    return {
      ...place,
      label: noCountry(String(json.formattedAddress ?? '')) || place.label,
      lat,
      lon,
      located: true,
      noHouseNumber: !parts.some((c) => c.types?.includes('street_number')),
    }
  },
}

export const activeProvider: GeocodeProvider = GOOGLE_KEY ? google : photon

/** Rough location sent to the provider: two decimals, about 1 km. */
function roughly(p?: Place | null) {
  return p?.located && p.lat != null && p.lon != null ? { lat: p.lat.toFixed(2), lon: p.lon.toFixed(2) } : null
}

/** Identifies a located point, or is empty. */
export const pointKey = (p?: Place | null) => (p?.located ? `${p.lat},${p.lon}` : '')

const cache = new Map<string, Place[]>()
export class SearchTimeout extends Error {}

/** Runs `run` with an abort signal that also fires after `timeoutMs`, which then rejects with SearchTimeout. */
async function withTimeout<T>(signal: AbortSignal, timeoutMs: number, run: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const ctrl = new AbortController()
  let timedOut = false
  const t = setTimeout(() => { timedOut = true; ctrl.abort() }, timeoutMs)
  const onAbort = () => ctrl.abort()
  signal.addEventListener('abort', onAbort)
  try {
    return await run(ctrl.signal)
  } catch (e) {
    if (timedOut) throw new SearchTimeout('timeout')
    throw e
  } finally {
    clearTimeout(t)
    signal.removeEventListener('abort', onAbort)
  }
}

/** Cached, abortable search with a timeout. */
export async function searchPlaces(query: string, signal: AbortSignal, around: Around = {}, timeoutMs = 8000): Promise<Place[]> {
  const key = `${activeProvider.id}:${pointKey(around.near)}:${pointKey(around.other)}:${query.trim().toLowerCase().replace(/\s+/g, ' ')}`
  const hit = cache.get(key)
  if (hit) return hit
  const r = await withTimeout(signal, timeoutMs, (s) => activeProvider.search(query.trim(), s, around))
  cache.set(key, r)
  return r
}

/** The picked suggestion with its location, looked up first if the provider sent it without one. */
export async function locatePlace(place: Place, signal: AbortSignal, timeoutMs = 8000): Promise<Place> {
  const resolve = activeProvider.resolve
  if (place.located || !resolve) return place
  return withTimeout(signal, timeoutMs, (s) => resolve(place, s))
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
