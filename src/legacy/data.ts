import { seedRide, type RideState } from './ride'
// Seeded, fictional prototype data and pure helpers. Nothing here is a real routing estimate.

export type Mobility = 'rollator' | 'wheelchair' | 'none'
export interface Needs {
  mobility: Mobility
  extraTime: boolean
  transfer: boolean
  companions: number
}
export interface Place {
  id: string
  name: string
  short: string
  addr1: string
  addr2: string
  note?: string
  saved?: boolean
}

export const PLACES: Place[] = [
  {
    id: 'center',
    name: 'Roosevelt Island Older Adult Center',
    short: 'Older Adult Center',
    addr1: '546 Main Street',
    addr2: 'Roosevelt Island, NY 10044',
    note: 'Sample meeting point: the front entrance on Main Street.',
    saved: true,
  },
  {
    id: 'hospital',
    name: 'NewYork-Presbyterian / Weill Cornell Medical Center',
    short: 'Weill Cornell Medical Center',
    addr1: '525 East 68th Street',
    addr2: 'New York, NY 10065',
    note: 'Main entrance on East 68th Street. Sample instructions only — not a verified accessible pickup spot.',
    saved: true,
  },
  {
    id: 'home',
    name: 'Home (demo address)',
    short: 'Home',
    addr1: 'Main Street, north of the center',
    addr2: 'Roosevelt Island, NY 10044',
    note: 'Demo home for this prototype — not a real person\'s address.',
    saved: true,
  },
  {
    id: 'hss',
    name: 'Hospital for Special Surgery',
    short: 'Hospital for Special Surgery',
    addr1: '535 East 70th Street',
    addr2: 'New York, NY 10021',
  },
  {
    id: 'cornelltech',
    name: 'Cornell Tech Campus',
    short: 'Cornell Tech',
    addr1: '2 West Loop Road',
    addr2: 'Roosevelt Island, NY 10044',
  },
  {
    id: 'library',
    name: 'Roosevelt Island Library',
    short: 'Roosevelt Island Library',
    addr1: '504 Main Street',
    addr2: 'Roosevelt Island, NY 10044',
  },
]
export const place = (id: string) => PLACES.find((p) => p.id === id) ?? PLACES[0]

export type TripKind = 'outbound' | 'return'
export type TripStatus = 'requested' | 'confirmed' | 'onway' | 'arrived' | 'onboard' | 'completed' | 'cancelled'

export interface Proposal {
  pickup: [number, number]
  arrive: [number, number]
  others: number
  stops: number
  extra: number
  vehicle: string
}
export interface NoMatch {
  fail: true
  reason: 'early' | 'wheelchair' | 'capacity'
  title: string
  detail: string
}

export interface Draft {
  mode: 'new' | 'edit' | 'return'
  tripId?: string // trip being edited, or outbound trip for a return
  requestKey: string // idempotency key: one submission = one trip
  kind: TripKind
  originId: string
  destId: string
  date: string | null
  appointment: number | null
  arriveBy: number | null
  departAt: number | null
  needs: Needs
  reviewedSig?: string
}

export interface Trip {
  id: string
  requestKey: string
  kind: TripKind
  linkedId?: string
  originId: string
  destId: string
  date: string
  appointment: number | null
  arriveBy: number | null
  departAt: number | null
  needs: Needs
  proposal: Proposal
  status: TripStatus
  delayed?: boolean
  help?: 'none' | 'sent' | 'received'
  pending?: { draft: Draft; proposal: Proposal; requestKey: string }
  updated: string
}

export const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const
export interface Series {
  id: string
  days: string[]
  start: string
  end: string
  arriveBy: number
  originId: string
  destId: string
  withReturn: boolean
  status: 'pending' | 'active' | 'paused' | 'cancelled'
}

export interface Prefs {
  text: 'standard' | 'large' | 'largest'
  reducedMotion: boolean
}
export interface Note {
  id: string
  tone: 'info' | 'warn' | 'success'
  title: string
  body: string
  read: boolean
}

export interface AppState {
  ride: RideState
  introSeen: boolean
  trips: Trip[]
  series: Series[]
  draft: Draft | null
  seriesDraft: Omit<Series, 'id' | 'status'> | null
  profileNeeds: Needs
  prefs: Prefs
  emma: { status: 'none' | 'invited' | 'active'; schedule: boolean; pickup: boolean; arrival: boolean; changes: boolean }
  offline: boolean
  noMatch: boolean
  autoConfirm: boolean
  submitting: boolean
  submitError: boolean
  clock: { date: string; min: number }
  notes: Note[]
  seq: number
}

export const AMY = {
  name: 'Amy',
  full: 'Amy Lindqvist',
  aarId: 'AAR sample ID 4417-2093',
  phone: '(917) 555-0142',
}
export const EMMA = { name: 'Emma', full: 'Emma Lindqvist', rel: 'Daughter', phone: '(646) 555-0187' }
// One assignment everywhere: photo, written color, model, plate and map marker all describe this van.
export const VEHICLE = {
  make: 'Ford', model: 'Transit', full: 'Ford Transit high-roof van', color: 'White', colorText: 'White van with a tall roof',
  body: '#FFFFFF', plate: 'PTP-4821', number: 'Vehicle 2187', access: 'Wheelchair accessible, with a side door and ramp',
  photo: 'https://images.unsplash.com/photo-1593914370442-49d414beca24?auto=format&fit=crop&w=900&h=560&q=75&crop=right',
  photoAlt: 'Photo of a white Ford Transit high-roof van, seen from the front left',
}
export const DRIVER = { name: 'Marcus Delacroix-Okonkwo', short: 'Marcus', vehicle: 'White Ford Transit accessible van', plate: VEHICLE.plate, van: 'White Ford Transit accessible van', model: 'White Ford Transit high-roof van', number: VEHICLE.number, photo: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?crop=faces&fit=crop&w=240&h=240&q=80' }
export const schedPickup = (t: Trip) => Math.round((t.proposal.pickup[0] + t.proposal.pickup[1]) / 2)
export const TRACK_LEAD = 15

export const DEFAULT_NEEDS: Needs = { mobility: 'rollator', extraTime: true, transfer: true, companions: 0 }

export const seed = (): AppState => ({
  introSeen: false,
  trips: [
    {
      id: 'past-1',
      requestKey: 'seed-past-1',
      kind: 'outbound',
      originId: 'center',
      destId: 'hss',
      date: '2026-09-24',
      appointment: 14 * 60,
      arriveBy: 13 * 60 + 45,
      departAt: null,
      needs: DEFAULT_NEEDS,
      proposal: { pickup: [12 * 60 + 45, 12 * 60 + 55], arrive: [13 * 60 + 25, 13 * 60 + 35], others: 1, stops: 1, extra: 6, vehicle: DRIVER.vehicle },
      status: 'completed',
      updated: 'Sep 24, 1:31 PM',
    },
  ],
  series: [],
  draft: null,
  seriesDraft: null,
  profileNeeds: DEFAULT_NEEDS,
  prefs: { text: 'standard', reducedMotion: false },
  emma: { status: 'none', schedule: true, pickup: true, arrival: true, changes: true },
  offline: false,
  noMatch: false,
  autoConfirm: true,
  submitting: false,
  submitError: false,
  clock: { date: '2026-10-07', min: 14 * 60 + 10 },
  notes: [],
  seq: 1,
  ride: seedRide(),
})

// ---------- time & date ----------
export const fmt = (m: number) => {
  const h = Math.floor(m / 60) % 24
  const mm = m % 60
  const ap = h >= 12 ? 'PM' : 'AM'
  const h12 = h % 12 === 0 ? 12 : h % 12
  return `${h12}:${mm.toString().padStart(2, '0')} ${ap}`
}
export const range = ([a, b]: [number, number]) => {
  const A = fmt(a)
  const B = fmt(b)
  return A.slice(-2) === B.slice(-2) ? `${A.slice(0, -3)}–${B}` : `${A}–${B}`
}
const D = (iso: string) => new Date(iso + 'T12:00:00')
export const dayLong = (iso: string) => D(iso).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })
export const dayMed = (iso: string) => D(iso).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })
export const dayShort = (iso: string) => D(iso).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
export const addDays = (iso: string, n: number) => {
  const d = D(iso)
  d.setDate(d.getDate() + n)
  return d.toISOString().slice(0, 10)
}
export const relDay = (iso: string, today: string) => {
  if (iso === today) return 'Today'
  if (iso === addDays(today, 1)) return 'Tomorrow'
  return null
}
export const TIME_OPTIONS = Array.from({ length: 53 }, (_, i) => 6 * 60 + i * 15) // 6:00 AM – 7:00 PM

export const mobilityLabel = (m: Mobility) =>
  m === 'rollator' ? 'I use a rollator (walker)' : m === 'wheelchair' ? 'I travel in my wheelchair' : 'No mobility device'
export const needsLines = (n: Needs) => {
  const l = [mobilityLabel(n.mobility)]
  if (n.extraTime) l.push('Extra time to board')
  if (n.mobility !== 'wheelchair' && n.transfer) l.push('Can transfer to a vehicle seat')
  return l
}
export const companionsLabel = (c: number) => (c === 0 ? 'Just me' : c === 1 ? '1 person with me' : `${c} people with me`)

// ---------- proposal scenarios ----------
export const sig = (d: Pick<Draft, 'date' | 'arriveBy' | 'departAt' | 'needs' | 'originId' | 'destId'>) =>
  JSON.stringify([d.date, d.arriveBy, d.departAt, d.needs, d.originId, d.destId])

export function propose(d: Draft, noMatch: boolean): Proposal | NoMatch {
  const wc = d.needs.mobility === 'wheelchair'
  if (d.kind === 'return') {
    const t = d.departAt ?? 13 * 60
    return { pickup: [t, t + 15], arrive: [t + 35, t + 50], others: 1, stops: 1, extra: 5, vehicle: wc ? DRIVER.van : DRIVER.vehicle }
  }
  const A = d.arriveBy ?? 10 * 60 + 45
  if (noMatch && wc)
    return {
      fail: true,
      reason: 'wheelchair',
      title: 'No wheelchair space is available for this time',
      detail: `In this sample, no vehicle with an open wheelchair space can get you there by ${fmt(A)}.`,
    }
  if (A < 8 * 60)
    return {
      fail: true,
      reason: 'early',
      title: `No shared ride can arrive by ${fmt(A)}`,
      detail: 'In this sample, the earliest arrival we can arrange for this trip is 8:00 AM.',
    }
  if (noMatch)
    return {
      fail: true,
      reason: 'capacity',
      title: `No compatible shared ride arrives by ${fmt(A)}`,
      detail: 'Vehicles on this route are full for the time and travel needs you chose.',
    }
  if (wc) {
    const others = Math.max(0, 1 - Math.max(0, d.needs.companions - 1))
    return { pickup: [A - 70, A - 60], arrive: [A - 25, A - 15], others, stops: others, extra: others ? 4 : 0, vehicle: DRIVER.van }
  }
  const others = Math.max(0, 2 - Math.max(0, d.needs.companions - 1))
  return { pickup: [A - 60, A - 50], arrive: [A - 20, A - 10], others, stops: others === 2 ? 3 : others, extra: others === 2 ? 8 : others ? 4 : 0, vehicle: DRIVER.vehicle }
}
export const isFail = (p: Proposal | NoMatch): p is NoMatch => 'fail' in p

export const delayedArrive = (t: Trip): [number, number] => {
  const A = t.arriveBy ?? 10 * 60 + 45
  return [A + 10, A + 20]
}
export const expectedArrive = (t: Trip) => (t.delayed ? delayedArrive(t) : t.proposal.arrive)

export const STATUS_LABEL: Record<TripStatus, string> = {
  requested: 'Request received — waiting for confirmation',
  confirmed: 'Confirmed',
  onway: 'Vehicle on the way',
  arrived: 'Vehicle has arrived',
  onboard: 'On board',
  completed: 'Completed',
  cancelled: 'Cancelled',
}

// Shared stops between Amy's pickup and her drop-off: other riders' drop-offs, plus any pickups after hers.
export const shareParts = (pr: Proposal) => ({ dropoffs: pr.others, pickups: Math.max(0, pr.stops - pr.others) })
export const stopsText = (n: number) => (n === 1 ? '1 shared stop' : `${n} shared stops`)

// Calm arrival status against the required arrive-by time. Appointment shown alongside, never merged.
export type EtaStatus = 'ontrack' | 'tight' | 'late' | 'unknown'
export const etaStatus = (arrival: number, arriveBy: number | null): EtaStatus =>
  arriveBy == null ? 'unknown' : arrival <= arriveBy - 5 ? 'ontrack' : arrival <= arriveBy ? 'tight' : 'late'
export const ETA_LABEL: Record<EtaStatus, string> = { ontrack: 'On track', tight: 'Little time to spare', late: 'May arrive late', unknown: 'No appointment time' }
export const spare = (arrival: number, target: number) => {
  const m = Math.round(target - arrival)
  return m > 0 ? `about ${m} ${m === 1 ? 'minute' : 'minutes'} to spare` : m === 0 ? 'right on time' : `about ${-m} ${m === -1 ? 'minute' : 'minutes'} late`
}

// ---------- pickup guidance ----------
// Identity and address verified against the official Carter Burden Network page.
// No verified photo of the Main Street entrance was available, so photo is null and the UI shows an honest
// "Entrance photo unavailable" state. To add one, set photo/credit/caption to a verified, attributed image.
export const PICKUP_GUIDE: Record<string, { meet: string; instruction: string; verified: boolean; photo: string | null; photoAlt: string; caption: string; credit: string | null; source: { label: string; url: string } }> = {
  center: {
    meet: 'Main Street entrance of the center, 546 Main Street',
    instruction: 'Wait on the Main Street sidewalk at the door marked 546. The vehicle stops at the curb in front.',
    verified: false,
    photo: null,
    photoAlt: 'Entrance of the Roosevelt Island Older Adult Center at 546 Main Street',
    caption: 'Main Street entrance, 546 Main Street',
    credit: null,
    source: { label: 'Carter Burden Network — Roosevelt Island Older Adult Center', url: 'https://www.carterburdennetwork.org/risc/' },
  },
}
export const PREP_MIN = 3 // getting-ready buffer before leaving
export const WALK_M_PER_MIN: Record<Mobility, number> = { rollator: 40, wheelchair: 55, none: 70 }
