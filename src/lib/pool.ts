import type { Mobility, PoolPlan, PoolStop, Trip } from './types'
import { pairKey } from './routing.ts'
import { SAMPLE_RIDERS, type SampleRider, type SampleStop } from './sampleRiders.ts'
import { ROUTE_RIDERS, type RouteRider } from './routeRiders.ts'
import { PICKUP_WINDOW_MIN, validDate, validTime, wallMinutes } from './time.ts'

/**
 * Part of every match key. Saved matches keep their own stops, so new riders or rules don't need a bump. Bumping drops
 * every saved match, which changes the pickup window of rides already booked.
 */
export const POOL_VERSION = 1
/** What one van can carry. A rider in a wheelchair uses a wheelchair space; everyone else, companions included, uses a seat. */
export const VAN = { seats: 5, wheelchairs: 2 }
/** No rider's trip may be more than this much longer than riding alone. */
export const MAX_EXTRA_MIN = 20
/** Riders with an arrive-by time are dropped off no earlier than this. */
export const MAX_EARLY_MIN = 30
/** Minutes to get on, and again to get off. Assumed, not measured. */
export const BOARDING_MIN: Record<Mobility, number> = { none: 1, walker: 2, wheelchair: 4 }

/** Driving seconds between every two points; null where there is no road. */
export type Matrix = (number | null)[][]

type Request = Pick<Trip, 'origin' | 'dest' | 'date' | 'time' | 'timeMode' | 'appointment' | 'mobility' | 'companions'>

/** Everything a match depends on, or null when there is not enough to match. */
export function poolKey(t: Request): string | null {
  const pair = pairKey(t.origin, t.dest)
  if (!pair || !validDate(t.date) || !validTime(t.time)) return null
  return [POOL_VERSION, pair, t.date, t.timeMode, t.time, t.appointment, t.mobility, t.companions].join('|')
}

/** The trip's saved match, unless the trip has changed since. */
export function currentPool(t: Partial<Request> & { pool?: PoolPlan | null }): PoolPlan | null {
  return t.pool && t.pool.key === poolKey(t as Request) ? t.pool : null
}

/** Most sample riders checked for one trip: the routing server times at most 100 points at once, route riders included. */
export const MAX_CANDIDATES = 49 - ROUTE_RIDERS
/** Riders whose trips are farther apart than this can't share a van sensibly, so they are not checked. */
const NEARBY_KM = 4

/**
 * Sample riders worth checking: those whose trip area comes within NEARBY_KM of this trip's, nearest first,
 * up to MAX_CANDIDATES.
 * Everyone else is too far out of the way. Depends only on the places, so changing the time needs no new travel times.
 */
export function nearbyRiders(t: Pick<Trip, 'origin' | 'dest'>, samples = SAMPLE_RIDERS): SampleRider[] {
  const box = (a: { lat?: number; lon?: number }, b: { lat?: number; lon?: number }) =>
    [Math.min(a.lat!, b.lat!), Math.max(a.lat!, b.lat!), Math.min(a.lon!, b.lon!), Math.max(a.lon!, b.lon!)]
  const [s, n, w, e] = box(t.origin!, t.dest!)
  const kmPerLon = 111.32 * Math.cos((((s + n) / 2) * Math.PI) / 180)
  const gapKm = (r: SampleRider) => {
    const [s2, n2, w2, e2] = box(r.from, r.to)
    return Math.hypot(Math.max(0, s2 - n, s - n2) * 110.57, Math.max(0, w2 - e, w - e2) * kmPerLon)
  }
  // Ties go to the rider whose trip is centered closest to this one.
  const offKm = (r: SampleRider) => Math.hypot((r.from.lat + r.to.lat - s - n) * 55.3, (r.from.lon + r.to.lon - w - e) * kmPerLon / 2)
  return samples.map((r) => ({ r, gap: gapKm(r), off: offKm(r) })).filter((x) => x.gap <= NEARBY_KM)
    .sort((a, b) => a.gap - b.gap || a.off - b.off).slice(0, MAX_CANDIDATES).map((x) => x.r)
}

/** [longitude, latitude] of the rider's two places, then each nearby sample rider's two places, then each route rider's. */
export function poolPoints(t: Pick<Trip, 'origin' | 'dest'>, samples = SAMPLE_RIDERS, along: RouteRider[] = []): [number, number][] {
  return [
    [t.origin!.lon!, t.origin!.lat!], [t.dest!.lon!, t.dest!.lat!],
    ...[...nearbyRiders(t, samples), ...along].flatMap((r): [number, number][] => [[r.from.lon, r.from.lat], [r.to.lon, r.to.lat]]),
  ]
}

interface Rider {
  /** Matrix rows of the pickup and drop-off. */
  from: number
  to: number
  seats: number
  wheelchairs: number
  boarding: number
  direct: number
  /** Allowed pickup and drop-off times, in minutes after midnight. */
  pickup: [number, number]
  dropoff: [number, number]
  /** Another rider's ride: a sample rider or a route rider. Missing for the person booking. */
  ride?: { id: string; from: SampleStop; to: SampleStop }
}

const clock = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3))
const needs = (mobility: Mobility, companions: number) => ({
  seats: companions + (mobility === 'wheelchair' ? 0 : 1),
  wheelchairs: mobility === 'wheelchair' ? 1 : 0,
  boarding: BOARDING_MIN[mobility],
})
const times = (mode: Trip['timeMode'], time: number): Pick<Rider, 'pickup' | 'dropoff'> => mode === 'arrive'
  ? { pickup: [-Infinity, Infinity], dropoff: [time - MAX_EARLY_MIN, time] }
  : { pickup: [time, time + PICKUP_WINDOW_MIN], dropoff: [-Infinity, Infinity] }

interface Visit { r: Rider; on: boolean }
interface Found { visits: (Visit & { at: number })[]; start: number; saved: number; drive: number; extra: number; score: number }
interface Skip { time?: boolean; space?: boolean }

const aloneMin = (r: Rider) => r.direct + 2 * r.boarding

/** Minutes from pickup to drop-off when riding alone. */
export const soloMin = (durationS: number, mobility: Mobility) => Math.max(1, Math.round(durationS / 60)) + 2 * BOARDING_MIN[mobility]

/**
 * The best stop order that carries all `riders` in one van, or null. riders[0] is the person booking.
 * The van never waits at a stop, so one start time fixes every other time. `startLate` picks the latest start that works.
 */
function bestOrder(riders: Rider[], legMin: (a: number, b: number) => number, startLate: boolean, skip: Skip = {}): Found | null {
  const me = riders[0]
  const separate = riders.reduce((s, r) => s + r.direct, 0)
  let best: Found | null = null
  const visits: Found['visits'] = []
  const onAt = new Map<Rider, number>()
  const done = new Set<Rider>()

  // `lo` and `hi` are the start times that still suit every rider placed so far.
  const go = (clockMin: number, drive: number, seats: number, wheelchairs: number, lo: number, hi: number) => {
    if (drive >= separate) return // already as much driving as separate trips
    if (done.size === riders.length) {
      const start = startLate ? hi : lo
      const mine = visits.find((v) => v.r === me && !v.on)!.at - onAt.get(me)!
      const saved = separate - drive
      const extra = mine - aloneMin(me)
      const score = saved - extra
      // Sharing must save more driving than it adds to the trip of the person booking.
      if (score > 0 && (!best || score > best.score)) best = { visits: [...visits], start, saved, drive, extra, score }
      return
    }
    const last = visits[visits.length - 1]
    const here = last && (last.on ? last.r.from : last.r.to)
    for (const r of riders) {
      if (done.has(r)) continue
      const on = !onAt.has(r)
      // Everyone must share part of the ride with the person booking.
      if (on && r !== me && done.has(me)) continue
      if (!on && r !== me && !onAt.has(me)) continue
      const s = seats + (on ? r.seats : -r.seats)
      const w = wheelchairs + (on ? r.wheelchairs : -r.wheelchairs)
      if (!skip.space && (s > VAN.seats || w > VAN.wheelchairs)) continue
      const leg = last ? legMin(here!, on ? r.from : r.to) : 0
      const arrive = clockMin + leg
      const leave = arrive + r.boarding
      // A pickup counts when the van arrives; a drop-off counts once the rider is off.
      const at = on ? arrive : leave
      if (!on && at - onAt.get(r)! > aloneMin(r) + MAX_EXTRA_MIN) continue
      const [a, b] = on ? r.pickup : r.dropoff
      const lo2 = skip.time ? lo : Math.max(lo, a - at)
      const hi2 = skip.time ? hi : Math.min(hi, b - at)
      if (lo2 > hi2) continue
      visits.push({ r, on, at })
      if (on) onAt.set(r, at); else done.add(r)
      go(leave, drive + leg, s, w, lo2, hi2)
      visits.pop()
      if (on) onAt.delete(r); else done.delete(r)
    }
  }
  go(0, 0, 0, 0, -Infinity, Infinity)
  return best
}

/**
 * Each route rider's needs, made to fit the van beside everyone before them: fewer companions, or a wheelchair space
 * when the seats are full. `quick` riders board in the least time, for trips where slower boarding would cost more
 * than sharing saves.
 */
function seat(me: Rider, group: RouteRider[], quick = false) {
  let seats = me.seats, chairs = me.wheelchairs
  const out: ReturnType<typeof needs>[] = []
  for (const g of group) {
    const tries: [Mobility, number][] = quick ? [['none', 0], ['wheelchair', 0]] : [[g.mobility, g.companions], [g.mobility, 0], ['wheelchair', 0], ['none', 0]]
    const fit = tries
      .map(([m, c]) => needs(m, c))
      .find((n) => seats + n.seats <= VAN.seats && chairs + n.wheelchairs <= VAN.wheelchairs)
    if (!fit) return null
    seats += fit.seats
    chairs += fit.wheelchairs
    out.push(fit)
  }
  return out
}

/**
 * Sets route riders' times from the van's drive along the route with everyone on board: a pick-up-at rider's window
 * opens just before the van arrives, and an arrive-by rider's time is just after they get off. False if the van can't
 * drive between the stops.
 */
function timeAlong(me: Rider, group: { r: Rider; g: RouteRider }[], legMin: (a: number, b: number) => number, mode: Trip['timeMode'], time: number) {
  const events = [
    { r: me, on: true, m: -Infinity },
    ...group.flatMap(({ r, g }) => [{ r, on: true, m: g.from.atM }, { r, on: false, m: g.to.atM }]),
    { r: me, on: false, m: Infinity },
  ].sort((a, b) => a.m - b.m)
  const onAt = new Map<Rider, number>()
  const offAt = new Map<Rider, number>()
  let clockMin = 0
  let here = -1
  for (const e of events) {
    const point = e.on ? e.r.from : e.r.to
    const leg = here < 0 ? 0 : legMin(here, point)
    if (!Number.isFinite(leg)) return false
    const arrive = clockMin + leg
    clockMin = arrive + e.r.boarding
    if (e.on) onAt.set(e.r, arrive); else offAt.set(e.r, clockMin)
    here = point
  }
  // The same start the person booking gets alone: the start of their pickup window, or arriving right on time.
  const start = mode === 'arrive' ? time - offAt.get(me)! : time
  for (const { r, g } of group) {
    const wanted = g.timeMode === 'depart' ? Math.floor((start + onAt.get(r)!) / 5) * 5 : Math.ceil((start + offAt.get(r)!) / 5) * 5
    Object.assign(r, times(g.timeMode, wanted))
  }
  return true
}

/** Every group of `n` riders by index, largest first. */
const groupsOf = (n: number) => Array.from({ length: (1 << n) - 1 }, (_, i) => i + 1)
  .map((mask) => [...Array(n).keys()].filter((j) => mask & (1 << j)))
  .sort((a, b) => b.length - a.length || a[0] - b[0])

/**
 * Matches a ride with one or two other riders. Of every group of sample riders and stop order that gets all riders
 * there on time, fits the van and stays within MAX_EXTRA_MIN, it picks the one with the most driving saved, less the
 * minutes added for the person booking. When no sample rider fits, it tries the route riders (`along`), largest group
 * first, then again as quick boarders: they are timed to suit this trip, but still have to keep every rule.
 * `soonest` is the earliest pickup (New York, YYYY-MM-DDTHH:mm). `matrix` follows the order of poolPoints, so it
 * covers only nearby sample riders; the rest count as too far out of the way.
 */
export function matchPool(t: Request, matrix: Matrix, soonest?: string, samples = SAMPLE_RIDERS, along: RouteRider[] = []): PoolPlan | null {
  const key = poolKey(t)
  if (!key) return null
  const legMin = (a: number, b: number) => {
    const s = a === b ? 0 : matrix[a]?.[b]
    return typeof s === 'number' ? Math.round(s / 60) : Infinity
  }
  const direct = Math.max(1, legMin(0, 1))
  if (!Number.isFinite(direct)) return null

  const time = clock(t.time)
  const me: Rider = { from: 0, to: 1, direct, ...needs(t.mobility, t.companions), ...times(t.timeMode, time) }
  // The pickup window ends at the planned pickup of an arrive-by ride, so it opens PICKUP_WINDOW_MIN before.
  if (t.timeMode === 'arrive' && soonest) me.pickup = [wallMinutes(soonest) - wallMinutes(`${t.date}T00:00`) + PICKUP_WINDOW_MIN, Infinity]
  if (t.timeMode === 'depart' && validTime(t.appointment)) me.dropoff = [-Infinity, clock(t.appointment)]

  const nearby = nearbyRiders(t, samples)
  const others = nearby.map((sample, i): Rider => ({
    from: 2 + 2 * i, to: 3 + 2 * i, ride: sample,
    direct: Math.max(1, legMin(2 + 2 * i, 3 + 2 * i)),
    ...needs(sample.mobility, sample.companions), ...times(sample.timeMode, clock(sample.time)),
  })).filter((r) => Number.isFinite(r.direct))

  const run = (group: Rider[], skip?: Skip) => bestOrder([me, ...group], legMin, t.timeMode === 'arrive', skip)
  const singles = others.map((r) => ({ r, f: run([r]) }))
  let best: Found | null = null
  const consider = (f: Found | null) => {
    if (f && (!best || f.score > best.score)) best = f
  }
  for (const x of singles) consider(x.f)
  others.forEach((a, i) => others.slice(i + 1).forEach((b) => consider(run([a, b]))))

  // Route riders follow the sample riders in the matrix.
  const base = 2 + 2 * nearby.length
  const routeGroup = (group: number[], quick = false): Rider[] | null => {
    const fit = seat(me, group.map((j) => along[j]), quick)
    if (!fit) return null
    const riders = group.map((j, i): Rider => ({
      from: base + 2 * j, to: base + 2 * j + 1, ride: along[j],
      direct: Math.max(1, legMin(base + 2 * j, base + 2 * j + 1)),
      ...fit[i], pickup: [-Infinity, Infinity], dropoff: [-Infinity, Infinity],
    }))
    if (!riders.every((r) => Number.isFinite(r.direct))) return null
    return timeAlong(me, riders.map((r, i) => ({ r, g: along[group[i]] })), legMin, t.timeMode, time) ? riders : null
  }
  // Riders' own needs first; then quick boarders, so a short trip can still be shared.
  for (const quick of [false, true]) {
    for (const group of groupsOf(along.length)) {
      if (best) break
      const riders = routeGroup(group, quick)
      best = riders && run(riders)
    }
  }

  const found = best as Found | null
  const inVan = new Set(found?.visits.map((v) => v.r.ride?.id).filter(Boolean))
  const checked = { total: samples.length + along.length, matched: inVan.size, fits: 0, time: 0, space: 0, detour: samples.length - others.length }
  for (const { r, f } of singles) {
    if (inVan.has(r.ride!.id)) continue
    if (f) checked.fits++
    else if (run([r], { space: true })) checked.space++
    else if (run([r], { time: true, space: true })) checked.time++
    else checked.detour++
  }
  along.forEach((g, j) => {
    if (inVan.has(g.id)) return
    const riders = routeGroup([j])
    if (!seat(me, [g])) checked.space++
    else if (riders && run(riders)) checked.fits++
    else checked.detour++
  })

  const alone = aloneMin(me)
  if (!found) return { key, status: 'solo', stops: [], directMin: direct, boardingMin: 2 * me.boarding, rideMin: alone, extraMin: 0, riders: 0, driveMin: direct, separateMin: direct, checked }

  const letters = new Map<string, string>()
  const stops = found.visits.map((v): PoolStop => {
    const s = v.r.ride
    const kind = v.on ? 'pickup' : 'dropoff'
    const at = found.start + v.at - time
    if (!s) {
      const p = v.on ? t.origin! : t.dest!
      return { who: 'you', kind, area: p.name ?? p.label, lat: p.lat!, lon: p.lon!, at }
    }
    if (!letters.has(s.id)) letters.set(s.id, String.fromCharCode(65 + letters.size))
    const p = v.on ? s.from : s.to
    return { who: letters.get(s.id)!, ride: s.id, kind, area: p.area, lat: p.lat, lon: p.lon, at }
  })
  return {
    key, status: 'matched', stops, directMin: direct, boardingMin: 2 * me.boarding,
    rideMin: alone + found.extra, extraMin: found.extra, riders: inVan.size,
    driveMin: found.drive, separateMin: found.drive + found.saved, checked,
  }
}

/** The rider's own pickup and drop-off in a matched plan, in minutes from the chosen time. */
export function myStops(p: PoolPlan) {
  const mine = p.stops.filter((s) => s.who === 'you')
  return { pickup: mine.find((s) => s.kind === 'pickup')!.at, dropoff: mine.find((s) => s.kind === 'dropoff')!.at }
}
