import type { Trip } from './types'
import { pairKey } from './routing.ts'
import { journeyBreakdown } from './sharedStops.ts'
import { PICKUP_NOTICE_MIN, nyNow } from './time.ts'

/** Length of the pickup window shown to riders. */
export const PICKUP_WINDOW_MIN = 10
/** Driving time assumed until a route is known. */
const DEFAULT_DRIVE_S = 1800

type Journey = Pick<Trip, 'origin' | 'dest' | 'route'>
type Schedule = Pick<Trip, 'date' | 'time' | 'timeMode'>

/** Estimated ride time including shared stops. A route for other addresses is ignored. */
export function travelMin(t: Journey) {
  const current = t.route && t.route.key === pairKey(t.origin, t.dest) ? t.route : null
  return journeyBreakdown(current?.durationS ?? DEFAULT_DRIVE_S).totalMin
}

/** Minutes from the start of the pickup window to arrival. */
export const pickupLeadMin = (t: Journey) => travelMin(t) + PICKUP_WINDOW_MIN

/** New York wall-clock time (YYYY-MM-DDTHH:mm) as a minute count, for differences only. */
export const wallMinutes = (wall: string) => Date.parse(wall + ':00Z') / 60_000

/** Soonest pickup for a ride booked now, in New York, on the 5-minute steps of the time picker. */
export function soonestPickup(now = new Date()) {
  const n = nyNow(new Date(Math.ceil((now.getTime() / 60_000 + PICKUP_NOTICE_MIN) / 5) * 5 * 60_000))
  return `${n.date}T${n.time}`
}

/** True when an edit leaves the pickup of a booked ride as it was. */
export function samePickup(a: Schedule & Pick<Trip, 'originText' | 'destText'>, b: Schedule & Pick<Trip, 'originText' | 'destText'>) {
  return a.date === b.date && a.time === b.time && a.timeMode === b.timeMode &&
    (a.timeMode === 'depart' || (a.originText === b.originText && a.destText === b.destText))
}

/**
 * Start of the pickup window and arrival, in minutes from the chosen time. The pickup is never before `soonest`,
 * so a close arrive-by time can be booked but may be missed (`late`).
 */
export function pickupPlan(t: Journey & Schedule, soonest?: string) {
  const lead = pickupLeadMin(t)
  const wanted = t.timeMode === 'arrive' ? -lead : 0
  const earliest = soonest && t.timeMode === 'arrive' ? wallMinutes(soonest) - wallMinutes(`${t.date}T${t.time}`) : -Infinity
  const pickup = Math.max(wanted, earliest)
  return { pickup, arrival: pickup + lead, late: pickup > wanted }
}

/** Clock time `offset` minutes from the chosen time, with the date when it falls on another day. */
export function timeAt(t: Pick<Trip, 'date' | 'time'>, offset: number) {
  const date = new Date(t.date + 'T' + t.time + ':00Z')
  date.setUTCMinutes(date.getUTCMinutes() + offset)
  const clock = date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' })
  return date.toISOString().slice(0, 10) === t.date ? clock : date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }) + ', ' + clock
}
