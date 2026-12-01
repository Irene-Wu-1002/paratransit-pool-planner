// Shared, simulated ride model. Every changing value on the ride, people, stops, emergency
// and caregiver screens derives from AppState.ride + the Oct 8 trip, so they always agree.
import type { AppState, Trip } from './data'

export type LatLon = [number, number]
export type RidePhase = 'idle' | 'onway' | 'arrived' | 'code' | 'wrongCode' | 'verifyHelp' | 'verified' | 'onboard' | 'atDest' | 'droppedOff'

export interface RideState {
  phase: RidePhase
  t: number // demo clock, minutes since midnight (fractional)
  playing: boolean
  speed: 1 | 3
  delayFrom: number | null
  lastLiveT: number
  reorder: boolean
  reorderSeen: boolean
  codeShown: boolean
  wrongCount: number
  verifyBy: 'driver' | 'coordinator' | null
  boardHelp: null | 'time' | 'help'
  mismatch: boolean
  help: null | { kind: string; state: 'sent' | 'waiting' | 'responded' }
  exitHelp: boolean
  safe: boolean
  notifyEmmaSafe: boolean
  emmaEmergency: boolean
  speak: boolean
  traffic: TrafficState
  sigLag: number // demo minutes spent slowing for / waiting at signals
  held: string | null // signal id the vehicle is stopped at
  ramp: number // ticks since pulling away from a stop line (0-4 = accelerating)
  delayMin: number // size of the current traffic hold-up, demo minutes
  jamLag: number // minutes already lost to an earlier hold-up that has cleared
  addStop: boolean // dispatch added a shared pickup before Amy's stop
  addLag: number // minutes of that added stop already spent (0..ADD_MIN)
  alert: Alert | null
  recovered: null | { prev: number; at: number }
  etaRef: number | null // last estimate Amy was told about; changes of 5+ minutes raise an alert
  walk: WalkState
  assist: Partial<Record<AssistKind, AssistReq>>
  dispatch: null | { mode: 'msg' | 'call'; state: ReqState; text: string; at: number }
  cg: null | { state: 'sending' | 'sent' | 'failed'; text: string; at: number }
  failNext: boolean // facilitator: next outgoing message fails
}
export type ReqState = 'sending' | 'sent' | 'ack' | 'failed'
export type AssistKind = 'time' | 'find' | 'board' | 'reach' | 'move'
export interface AssistReq { state: ReqState; mins?: number; note?: string; at: number; ackAt?: number; until?: number; by?: string }
export interface Alert { kind: 'pickup' | 'arrival' | 'route'; reason: string; prev: number; at: number; dismissed: boolean }
export interface WalkState { origin: 'home' | 'current'; started: boolean; m: number; at: boolean; locOff: boolean; routeOff: boolean; homeLabel: string }
export const seedWalk = (): WalkState => ({ origin: 'home', started: false, m: 0, at: false, locOff: false, routeOff: false, homeLabel: 'Main Street, north of the center' })
export const ADD_MIN = 3
// Simulated traffic + signal feed. Lag = minutes already lost in each segment (vehicle crawls through congestion).
export type Level = 'light' | 'moderate' | 'heavy'
export interface TrafficState {
  scenario: 'light' | 'moderate' | 'heavy'
  trafficOff: boolean
  signalOff: boolean
  lostT: number | null // demo minute the signal feed was last live
  shift: number // seconds added to the shared signal clock by "advance cycle"
  lag: number[]
  show: boolean // Amy's Traffic toggle
}
export const seedTraffic = (): TrafficState => ({ scenario: 'moderate', trafficOff: false, signalOff: false, lostT: null, shift: 0, lag: [0, 0, 0, 0, 0, 0, 0, 0], show: true })
export const RIDE_CODE = '7426'
export const seedRide = (): RideState => ({
  phase: 'idle', t: 9 * 60 + 20, playing: false, speed: 1, delayFrom: null, lastLiveT: 9 * 60 + 20, reorder: false, reorderSeen: false,
  codeShown: false, wrongCount: 0, verifyBy: null, boardHelp: null, mismatch: false, help: null, exitHelp: false, safe: false,
  notifyEmmaSafe: true, emmaEmergency: false, speak: false, traffic: seedTraffic(), sigLag: 0, held: null, ramp: 4,
  delayMin: 28, jamLag: 0, addStop: false, addLag: 0, alert: null, recovered: null, etaRef: null, walk: seedWalk(), assist: {}, dispatch: null, cg: null, failNext: false,
})

// ---------- geography (WGS84 approximations drawn for an illustrative map) ----------
// Manhattan grid: street n, avenue index a (0 York, 1 First, 2 Second, 3 Third ...). Shore ≈ a = -0.65.
export const M = (n: number, a: number): LatLon => [40.7595 + (n - 59) * 0.000556 + a * 0.00095, -73.9585 + (n - 59) * 0.000444 - a * 0.00209]
// Roosevelt Island centerline (Main Street) by latitude
export const RI = (lat: number, off = 0): LatLon => [lat, -73.9608 + 1.047 * (lat - 40.7505) + off]
export const QB: [LatLon, LatLon] = [M(59.5, 1.5), [40.7525, -73.942]]
export const RIB: [LatLon, LatLon] = [RI(40.7606, 0.0011), [40.7606, -73.945]]
export const P = {
  sam: RI(40.769),
  center: RI(40.7625),
  jo: RI(40.7585),
  samDrop: M(64, 2),
  joDrop: M(66, 1),
  hospital: M(68, -0.3),
}
export const ROUTE: LatLon[] = [
  P.sam, RI(40.766), P.center, RI(40.7604), P.jo, RI(40.7594), RI(40.7606), RIB[0],
  RIB[1], [40.7588, -73.9458], [40.7562, -73.9452], [40.7541, -73.9451], [40.7552, -73.9476], QB[0],
  M(60, 2), P.samDrop, M(64, 1), P.joDrop, M(68, 1), M(68, 0), P.hospital,
]
// Which ROUTE index each stop sits on
const ANCHOR = [0, 2, 4, 15, 17, 20]

const W = 256 * 2 ** 16
export const proj = ([lat, lon]: LatLon): [number, number] => {
  const r = (lat * Math.PI) / 180
  return [((lon + 180) / 360) * W, ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * W]
}
const PTS = ROUTE.map(proj)
const CUM = PTS.reduce<number[]>((a, p, i) => (i === 0 ? [0] : [...a, a[i - 1] + Math.hypot(p[0] - PTS[i - 1][0], p[1] - PTS[i - 1][1])]), [])
export const ROUTE_PX = PTS
export const ROUTE_CUM = CUM
export const routeLen = CUM[CUM.length - 1]

export function pointAt(d: number): { p: [number, number]; angle: number } {
  d = Math.max(0, Math.min(routeLen, d))
  let i = CUM.findIndex((c) => c >= d)
  if (i <= 0) i = 1
  const a = PTS[i - 1]
  const b = PTS[i]
  const f = (d - CUM[i - 1]) / (CUM[i] - CUM[i - 1] || 1)
  return { p: [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f], angle: (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI }
}

// ---------- stops ----------
export type Rider = 'amy' | 'sam' | 'jo'
export const RIDERS: Record<Rider, { name: string; initials: string; color: string }> = {
  amy: { name: 'Amy', initials: 'A', color: '#007F78' },
  sam: { name: 'Sam K.', initials: 'SK', color: '#7A5AC8' },
  jo: { name: 'Jo L.', initials: 'JL', color: '#C2581F' },
}
interface StopDef { rider: Rider; kind: 'pickup' | 'dropoff'; area: string; base: number; pos: LatLon; anchor: number }
const BASE_STOPS: StopDef[] = [
  { rider: 'sam', kind: 'pickup', area: 'Northtown, Roosevelt Island', base: 9 * 60 + 40, pos: P.sam, anchor: ANCHOR[0] },
  { rider: 'amy', kind: 'pickup', area: 'Roosevelt Island Older Adult Center', base: 9 * 60 + 50, pos: P.center, anchor: ANCHOR[1] },
  { rider: 'jo', kind: 'pickup', area: 'Southtown, Roosevelt Island', base: 10 * 60, pos: P.jo, anchor: ANCHOR[2] },
  { rider: 'sam', kind: 'dropoff', area: 'Upper East Side', base: 10 * 60 + 18, pos: P.samDrop, anchor: ANCHOR[3] },
  { rider: 'jo', kind: 'dropoff', area: 'Upper East Side', base: 10 * 60 + 26, pos: P.joDrop, anchor: ANCHOR[4] },
  { rider: 'amy', kind: 'dropoff', area: 'Weill Cornell Medical Center', base: 10 * 60 + 32, pos: P.hospital, anchor: ANCHOR[5] },
]
export const DELAY = 28
// Planned minutes Amy's ride spends on others' stops (Jo's pickup, then Sam's and Jo's drop-offs). Matches the booked proposal.
export const SHARE_MIN = 8
const CRAWL = 0.15

export interface Stop extends StopDef { n: number; status: 'done' | 'next' | 'later'; time: number; isAmyDest: boolean }

// Base-time = where the vehicle "is" on the planned schedule. A traffic delay makes the vehicle crawl until it is DELAY minutes behind.
export const lagSum = (r: RideState) => (r.traffic?.lag ?? []).reduce((a, b) => a + b, 0) + (r.sigLag ?? 0) + (r.jamLag ?? 0) + (r.addLag ?? 0)
export const baseTime = (r: RideState) => {
  const t = r.t - lagSum(r)
  if (r.delayFrom == null || t <= r.delayFrom) return t
  return t - Math.min(dl(r), (t - r.delayFrom) * (1 - CRAWL))
}
const dl = (r: RideState) => r.delayMin ?? DELAY
// Minutes already lost to the current hold-up (used to bank it when the delay clears).
export const jamLost = (r: RideState) => {
  if (r.delayFrom == null) return 0
  const t = r.t - lagSum(r)
  return t <= r.delayFrom ? 0 : Math.min(dl(r), (t - r.delayFrom) * (1 - CRAWL))
}
export const actualFor = (r: RideState, base: number) => {
  if (r.delayFrom == null || base <= r.delayFrom) return base
  const jam = dl(r) / (1 - CRAWL)
  return base - r.delayFrom <= jam * CRAWL ? r.delayFrom + (base - r.delayFrom) / CRAWL : base + dl(r)
}
const PRE: RidePhase[] = ['idle', 'onway', 'arrived', 'code', 'wrongCode', 'verifyHelp', 'verified']
export const isPreBoard = (p: RidePhase) => PRE.includes(p)
export const rideActive = (r: RideState) => r.phase !== 'idle' && !(r.phase === 'droppedOff' && r.safe)

export function derive(s: AppState) {
  const r0 = s.ride
  const live = !s.offline
  const r = live ? r0 : { ...r0, t: r0.lastLiveT }
  const pre = isPreBoard(r.phase)
  // Before Amy boards, the vehicle never passes her pickup.
  let b = baseTime(r)
  if (pre) b = r.phase === 'idle' || r.phase === 'onway' ? Math.min(b, AMY_PICK) : AMY_PICK
  const onApp = pre && b < APP_T1
  if (r.phase === 'atDest' || r.phase === 'droppedOff') b = Math.max(b, BASE_STOPS[5].base)

  const vdist = distAtBase(b)
  const order = r.reorder ? [0, 1, 2, 4, 3, 5] : [0, 1, 2, 3, 4, 5]
  // When reordered, Jo's and Sam's Upper East Side drop-offs swap riders but keep the same places and times.
  const defs = order.map((k, i) => ({ ...BASE_STOPS[k], base: BASE_STOPS[i].base, pos: BASE_STOPS[i].pos, anchor: BASE_STOPS[i].anchor }))
  let nextFound = false
  const stops: Stop[] = defs.map((d, i) => {
    const amyPick = d.rider === 'amy' && d.kind === 'pickup'
    const done = amyPick ? !pre : d.base <= b + 1e-6 && !(pre && i > 1)
    let status: Stop['status'] = done ? 'done' : 'later'
    if (!done && !nextFound) { status = 'next'; nextFound = true }
    const time = done ? d.base : actualFor(r, d.base) + lagSum(r) + extraAhead(r, vdist, CUM[d.anchor])
    return { ...d, n: i + 1, status, time, isAmyDest: d.rider === 'amy' && d.kind === 'dropoff' }
  })
  // vehicle position along the route
  const anchorsT = stops.map((x) => x.base)
  let dist = 0
  if (b <= anchorsT[0]) dist = 0
  else if (b >= anchorsT[5]) dist = routeLen
  else {
    const i = anchorsT.findIndex((x, k) => b >= x && b < anchorsT[k + 1])
    const f = (b - anchorsT[i]) / (anchorsT[i + 1] - anchorsT[i])
    dist = CUM[stops[i].anchor] + (CUM[stops[i + 1].anchor] - CUM[stops[i].anchor]) * f
  }
  const appDist = onApp ? appDistAt(b) : appLen
  const veh = onApp ? appPointAt(appDist) : pointAt(dist)
  const tdist = onApp ? appDist : dist
  const tr = r.traffic ?? seedTraffic()
  const segs = SEGS.map((g, i) => ({ ...g, i, level: SCEN[tr.scenario][i][0], extra: SCEN[tr.scenario][i][1], passed: dist >= g.d1 }))
  const sigAhead = (onApp ? APP_SIGNALS : SIGNALS).filter((x) => x.d > tdist + 1)
  const next = stops.find((x) => x.status === 'next') ?? null
  const amyDest = stops[5]
  const status = (who: Rider) => {
    const pk = stops.find((x) => x.rider === who && x.kind === 'pickup')!
    const dr = stops.find((x) => x.rider === who && x.kind === 'dropoff')!
    return dr.status === 'done' ? 'Dropped off' : pk.status === 'done' ? 'On board' : 'Waiting for pickup'
  }
  const riders = (['amy', 'sam', 'jo'] as Rider[]).map((k) => ({ key: k, ...RIDERS[k], status: status(k) }))
  const onboard = riders.filter((x) => x.status === 'On board').length
  const joining = riders.filter((x) => x.status === 'Waiting for pickup' && x.key !== 'amy').length
  const before = stops.filter((x) => x.status !== 'done' && !x.isAmyDest).length
  // Waiting at a red light: the remaining seconds become demo minutes on every later stop.
  const nowSig = sigAhead[0] ?? null
  const live0 = live && !tr.signalOff && (r.phase === 'onway' || r.phase === 'onboard')
  const sNow = nowSig && live0 ? signalState(nowSig, sigClock(tr, Date.now())) : null
  const gap = nowSig ? nowSig.d - STOP_PX - tdist : 1e9
  const held = !!(nowSig && r.held === nowSig.id && sNow && sNow.phase !== 'green')
  const slowing = !held && !!sNow && gap < ZONE_PX && (sNow.phase === 'red' || (sNow.phase === 'amber' && gap >= SAFE_PX))
  const wait = held && sNow ? ((sNow.phase === 'amber' ? sNow.left + CYCLE[0][1] : sNow.left) * 0.1 * r.speed) : 0
  stops.forEach((x) => { if (x.status !== 'done') x.time += wait })
  // An added shared pickup sits between the last Upper East Side drop-off and Amy's stop.
  const addLeft = r.addStop ? Math.max(0, ADD_MIN - (r.addLag ?? 0)) : 0
  if (stops[5].status !== 'done') stops[5].time += addLeft
  const addStop = r.addStop ? { time: stops[5].time - 2, done: stops[4].status === 'done' && addLeft <= 0.01, area: 'Upper East Side' } : null
  const pickupEta = stops[1].time
  const arrival = amyDest.time
  const remaining = Math.max(0, Math.round(arrival - r.t))
  // Sharing vs traffic, from one arrival figure: direct + sharing + other delays = arrival.
  const shareMin = SHARE_MIN + (r.addStop ? ADD_MIN : 0)
  const planned = BASE_STOPS[5].base + (r.addStop ? ADD_MIN : 0)
  const sharedStops = stops.slice(2, 5).length + (r.addStop ? 1 : 0)
  const sharedLeft = stops.slice(2, 5).filter((x) => x.status !== 'done').length + (addStop && !addStop.done ? 1 : 0)
  const share = { count: sharedStops, left: sharedLeft, pickups: 1 + (r.addStop ? 1 : 0), dropoffs: 2, minutes: shareMin, direct: BASE_STOPS[5].base - SHARE_MIN, planned, other: Math.max(0, Math.round(arrival - planned)) }
  return {
    r, live, pre, b, onApp, tdist, held, slowing, sNow, pickupEta, pickupLeft: Math.max(0, Math.round(pickupEta - r.t)), stops, next, amyDest, riders, onboard, joining, before, arrival, remaining, veh, dist,
    segs, tr, sigAhead, nextSig: r.phase === 'atDest' || r.phase === 'droppedOff' || (pre && !onApp) ? null : sigAhead[0] ?? null,
    nextIsAmy: !!next?.isAmyDest && !(addStop && !addStop.done), where: placeLabel(dist), delayed: r.delayFrom != null, addStop, share,
  }
}
export type Derived = ReturnType<typeof derive>

function placeLabel(d: number) {
  const f = (i: number) => CUM[i]
  if (d < f(7)) return 'Main Street, Roosevelt Island'
  if (d < f(8)) return 'Roosevelt Island Bridge'
  if (d < f(11)) return 'Vernon Boulevard, Long Island City, Queens'
  if (d < f(13)) return 'Queensboro Bridge'
  if (d < f(18)) return 'Second and First Avenues, Upper East Side'
  return 'York Avenue near East 68th Street'
}

export const phaseToStatus = (p: RidePhase): Trip['status'] | null =>
  p === 'onway' ? 'onway' : ['arrived', 'code', 'wrongCode', 'verifyHelp', 'verified'].includes(p) ? 'arrived' : p === 'onboard' || p === 'atDest' ? 'onboard' : p === 'droppedOff' ? 'completed' : null

export const stopTitle = (x: Stop) =>
  x.isAmyDest ? 'Your drop-off' : x.rider === 'amy' ? 'Your pickup' : `${RIDERS[x.rider].name} ${x.kind === 'pickup' ? 'pickup' : 'drop-off'}`

// ---------- traffic segments + signals ----------
const di = (fi: number) => { const i = Math.floor(fi); return i >= CUM.length - 1 ? CUM[CUM.length - 1] : CUM[i] + (CUM[i + 1] - CUM[i]) * (fi - i) }
export const SEGS = ([
  ['Main Street, Roosevelt Island', 0, 7], ['Roosevelt Island Bridge', 7, 8], ['Vernon Boulevard', 8, 11], ['Queens Plaza ramp', 11, 12],
  ['Queensboro Bridge', 12, 13], ['Second Avenue', 13, 15], ['East 64th St and First Avenue', 15, 18], ['East 68th St to York Avenue', 18, 20],
] as const).map(([name, a, b]) => ({ name, i0: a, i1: b, d0: CUM[a], d1: CUM[b] }))
export const SCEN: Record<TrafficState['scenario'], [Level, number][]> = {
  light: SEGS.map(() => ['light', 0]),
  moderate: [['light', 0], ['light', 0], ['moderate', 1], ['light', 0], ['moderate', 2], ['light', 0], ['light', 0], ['light', 0]],
  heavy: [['light', 0], ['moderate', 1], ['moderate', 2], ['heavy', 2], ['heavy', 5], ['heavy', 3], ['moderate', 1], ['light', 0]],
}
// Planned (base) schedule ↔ distance along the route, using stop anchors.
const ANCH_T = BASE_STOPS.map((x) => x.base)
export function distAtBase(b: number) {
  if (b <= ANCH_T[0]) return 0
  if (b >= ANCH_T[5]) return routeLen
  const i = ANCH_T.findIndex((x, k) => b >= x && b < ANCH_T[k + 1])
  return CUM[ANCHOR[i]] + (CUM[ANCHOR[i + 1]] - CUM[ANCHOR[i]]) * ((b - ANCH_T[i]) / (ANCH_T[i + 1] - ANCH_T[i]))
}
export function baseAtDist(d: number) {
  if (d <= 0) return ANCH_T[0]
  if (d >= routeLen) return ANCH_T[5]
  const i = ANCHOR.findIndex((a, k) => d >= CUM[a] && d < CUM[ANCHOR[k + 1]])
  return ANCH_T[i] + (ANCH_T[i + 1] - ANCH_T[i]) * ((d - CUM[ANCHOR[i]]) / (CUM[ANCHOR[i + 1]] - CUM[ANCHOR[i]]))
}
// Minutes still to be lost between the vehicle and a point: unexited segments' extra minus lag already absorbed.
export function extraAhead(r: RideState, from: number, to: number) {
  const tr = r.traffic ?? seedTraffic()
  return SEGS.reduce((a, g, i) => (g.d1 > from && g.d0 < to ? a + Math.max(0, SCEN[tr.scenario][i][1] - (tr.lag[i] ?? 0)) : a), 0)
}

export type Phase = 'red' | 'green' | 'amber'
export const CYCLE: [Phase, number][] = [['red', 20], ['green', 22], ['amber', 4]]
const CYC = CYCLE.reduce((a, x) => a + x[1], 0)
export interface Signal { id: string; name: string; dir: string; d: number; pos: LatLon; off: number; track: 'app' | 'route' }
export const SIGNALS: Signal[] = ([
  ['Main St at the bridge ramp', 'Southbound on Main Street', 6.5, 12],
  ['Vernon Blvd at 36th Ave', 'Southbound on Vernon Boulevard', 9.4, 41],
  ['Vernon Blvd at 40th Ave', 'Southbound on Vernon Boulevard', 10.5, 3],
  ['2nd Ave at E 60th St', 'Northbound on Second Avenue', 14.02, 27],
  ['2nd Ave at E 62nd St', 'Northbound on Second Avenue', 14.5, 50],
  ['1st Ave at E 64th St', 'Turning north onto First Avenue', 16.02, 18],
  ['1st Ave at E 68th St', 'Turning east onto East 68th Street', 18.02, 36],
  ['York Ave at E 68th St', 'Eastbound on East 68th Street', 19.02, 8],
] as const).map(([name, dir, fi, off], i) => {
  const d = di(fi)
  const p = pointAt(d).p
  return { id: 's' + i, name, dir, d, off, pos: unproj(p), track: 'route' as const }
})
function unproj([x, y]: [number, number]): LatLon {
  const lon = (x / W) * 360 - 180
  const n = Math.PI - (2 * Math.PI * y) / W
  return [(180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n))), lon]
}
// One shared signal clock: real seconds + facilitator shift. Map markers and the countdown card both read this.
export const sigClock = (tr: TrafficState, nowMs: number) => Math.floor(nowMs / 1000) + tr.shift
export function signalState(sig: Signal, clock: number) {
  let x = (((clock + sig.off) % CYC) + CYC) % CYC
  for (let k = 0; k < CYCLE.length; k++) {
    const [ph, len] = CYCLE[k]
    if (x < len) return { phase: ph, left: len - x, next: CYCLE[(k + 1) % CYCLE.length][0] }
    x -= len
  }
  return { phase: 'red' as Phase, left: 1, next: 'green' as Phase }
}
export const M_PER_PX = (156543.03 * Math.cos((40.76 * Math.PI) / 180)) / 2 ** 16
export const distText = (px: number) => {
  const ft = px * M_PER_PX * 3.281
  return ft < 900 ? `${Math.max(50, Math.round(ft / 50) * 50)} ft` : `${(ft / 5280).toFixed(1)} mi`
}

// ---------- approach to the first pickup (before the shared route begins) ----------
// The van comes up Vernon Blvd, crosses the Roosevelt Island Bridge, and drives up Main Street to Sam, then back to Amy.
export const AMY_PICK = 9 * 60 + 50
export const APP_T0 = 9 * 60 + 34
export const APP_T1 = 9 * 60 + 40
const APP_LL: LatLon[] = [[40.7541, -73.9451], [40.7562, -73.9452], [40.7588, -73.9458], RIB[1], RIB[0], RI(40.7606), P.center, RI(40.766), P.sam]
export const APP_PX = APP_LL.map(proj)
const APP_CUM = APP_PX.reduce<number[]>((a, p, i) => (i === 0 ? [0] : [...a, a[i - 1] + Math.hypot(p[0] - APP_PX[i - 1][0], p[1] - APP_PX[i - 1][1])]), [])
export const appLen = APP_CUM[APP_CUM.length - 1]
export const appDistAt = (b: number) => Math.max(0, Math.min(appLen, ((b - APP_T0) / (APP_T1 - APP_T0)) * appLen))
export const baseAtApp = (d: number) => APP_T0 + (APP_T1 - APP_T0) * (d / appLen)
export function appPointAt(d: number): { p: [number, number]; angle: number } {
  d = Math.max(0, Math.min(appLen, d))
  let i = APP_CUM.findIndex((c) => c >= d)
  if (i <= 0) i = 1
  const a = APP_PX[i - 1], b = APP_PX[i]
  const f = (d - APP_CUM[i - 1]) / (APP_CUM[i] - APP_CUM[i - 1] || 1)
  return { p: [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f], angle: (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI }
}
const adi = (fi: number) => { const i = Math.floor(fi); return APP_CUM[i] + (APP_CUM[i + 1] - APP_CUM[i]) * (fi - i) }
export const APP_SIGNALS: Signal[] = ([
  ['Vernon Blvd at 36th Ave', 'Northbound on Vernon Boulevard', 1.55, 31],
  ['Main St at the bridge', 'Turning north onto Main Street', 4.75, 9],
] as const).map(([name, dir, fi, off], i) => { const d = adi(fi); return { id: 'a' + i, name, dir, d, off, pos: unproj(appPointAt(d).p), track: 'app' as const } })
// Remaining road from the vehicle to Amy's pickup, in map pixels.
export function toPickupPx(d: { onApp: boolean; tdist: number; dist: number; veh: { p: [number, number] } }): [number, number][] {
  if (d.onApp) return [d.veh.p, ...APP_PX.filter((_, i) => APP_CUM[i] > d.tdist), ...PTS.slice(1, 3)]
  return [d.veh.p, ...PTS.filter((_, i) => i <= 2 && CUM[i] > d.dist)]
}
// Stop-line geometry (map px at zoom 16, about 1.8 m each).
export const STOP_PX = 9
export const ZONE_PX = 46
export const SAFE_PX = 14
export const baseAtTrack = (track: 'app' | 'route', d: number) => (track === 'app' ? baseAtApp(d) : baseAtDist(d))
export const trackPoint = (track: 'app' | 'route', d: number) => (track === 'app' ? appPointAt(d) : pointAt(d))
