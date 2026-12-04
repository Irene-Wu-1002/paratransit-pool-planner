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
}

export interface PoolStop {
  /** The person booking, or another rider's letter. Other riders are never named. */
  who: string
  /** Which sample ride this stop belongs to; missing for the person booking. */
  ride?: string
  kind: 'pickup' | 'dropoff'
  area: string
  lat: number
  lon: number
  /** Minutes from the trip's chosen time. A pickup is when the van arrives; a drop-off is when the rider is off. */
  at: number
}

/** Result of matching one ride with other riders. Minutes add up exactly. */
export interface PoolPlan {
  /** The trip details it was matched for; a changed trip needs a new match. */
  key: string
  status: 'matched' | 'solo'
  /** Every stop in order; empty when riding alone. */
  stops: PoolStop[]
  directMin: number
  /** Getting on and off. */
  boardingMin: number
  /** Pickup to drop-off: directMin + boardingMin + extraMin. */
  rideMin: number
  /** Added by the other riders. */
  extraMin: number
  /** Other riders in the van. */
  riders: number
  /** Van driving for this shared trip, and for the same riders in separate vans. */
  driveMin: number
  separateMin: number
  /** Sample riders checked, by outcome. */
  checked: { total: number; matched: number; fits: number; time: number; space: number; detour: number }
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
  /** Shared-ride match. Missing on rides booked before matching, or when it could not be loaded. */
  pool?: PoolPlan | null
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
