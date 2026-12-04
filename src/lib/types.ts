/** A place chosen by the rider. Coordinates exist only when a geocoder actually located it. */
export interface Place {
  /** Normalized street/city display address. */
  label: string
  /** Point-of-interest name, when distinct from the street address. */
  name?: string
  lat?: number
  lon?: number
  /** Geocoder identifier, e.g. "photon:osm:W/265947358". */
  providerId?: string
  located: boolean
  /** True when the geocoder returned no house number for this result. */
  noHouseNumber?: boolean
}

export interface RouteEstimate {
  /** Endpoint pair key the estimate was calculated for. */
  key: string
  distanceM: number
  durationS: number
  /** [lat, lon] pairs taken from the routing response geometry. */
  coords: [number, number][]
  fetchedAt: number
  /**
   * OSRM step metadata (optional; older saved routes lack it and are enriched once).
   * Every step keeps its length so offsets stay in travel order; only eligible local-street steps keep geometry.
   */
  steps?: RouteStepLite[]
}

export interface RouteStepLite {
  name: string
  lenM: number
  eligible: boolean
  /** [lat, lon] step geometry from OSRM; empty when the step is not eligible for a shared stop. */
  coords: [number, number][]
}

export type Mobility = 'none' | 'walker' | 'wheelchair'
export type TimeMode = 'arrive' | 'depart'

export interface Booking {
  reference: string
  status: 'confirmed' | 'updated'
  /** Soonest pickup when this pickup was booked (New York, YYYY-MM-DDTHH:mm). Older bookings have none. */
  soonestPickup?: string
}

export interface TripFields {
  booking?: Booking
  id: string
  originText: string
  origin: Place | null
  destText: string
  dest: Place | null
  date: string
  timeMode: TimeMode
  time: string
  appointment: string
  entrance: string
  unit: string
  instructions: string
  mobility: Mobility
  companions: number
  serviceAnimal: boolean
  notes: string
  route: RouteEstimate | null
}

export interface Draft extends TripFields {
  /** True when the draft edits an existing saved trip with the same id. */
  editing: boolean
}

export interface Trip extends TripFields {
  createdAt: number
  updatedAt: number
}

export interface SavedPlace {
  id: string
  nickname: string
  text: string
  place: Place
}

export type TextSize = 'standard' | 'large' | 'largest'

/** Reusable needs only: dates, addresses, routes and booking identifiers stay with each trip. */
export type TravelNeeds = Pick<TripFields, 'mobility' | 'companions' | 'serviceAnimal' | 'entrance' | 'unit' | 'instructions' | 'notes'>

export interface Prefs {
  name: string
  text: TextSize
  /** Opt-in defaults for new bookings on this browser. Older stores have no saved defaults. */
  usualNeeds?: TravelNeeds | null
}

export interface Store {
  e2Ready?: boolean
  version: 1
  prefs: Prefs
  places: SavedPlace[]
  trips: Trip[]
  draft: Draft | null
}
