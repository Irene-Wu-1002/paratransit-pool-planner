// Walking or rolling route to the pickup point. Illustrative geometry along the Main Street sidewalk:
// not a verified step-free route. Every distance, duration and arrival time below derives from these points.
import { RI, proj, M_PER_PX, type LatLon } from './ride'
import { WALK_M_PER_MIN, PREP_MIN, schedPickup, type AppState, type Trip } from './data'

const SIDE = -0.00022 // west sidewalk of Main Street
const S = (lat: number): LatLon => RI(lat, SIDE)
export const MEET: LatLon = S(40.7625) // sidewalk outside 546 Main Street, where the van stops

interface Step { text: string; to: number } // `to` = index of the path point where the step ends
export interface WalkRoute { key: 'home' | 'current'; label: string; from: string; path: LatLon[]; steps: Step[] }
export const ROUTES: Record<'home' | 'current', WalkRoute> = {
  home: {
    key: 'home', label: 'From your home', from: 'Home (demo address)',
    path: [RI(40.7634, -0.00046), S(40.7634), S(40.763), MEET],
    steps: [
      { text: 'Leave your building and go to the Main Street sidewalk', to: 1 },
      { text: 'Turn right and go south on Main Street', to: 2 },
      { text: 'Stay on this side of the street. No crossing needed', to: 3 },
    ],
  },
  current: {
    key: 'current', label: 'From your current location', from: 'Current location (simulated)',
    path: [RI(40.76, 0.00026), S(40.76), S(40.7612), S(40.762), MEET],
    steps: [
      { text: 'Cross Main Street at the crosswalk', to: 1 },
      { text: 'Turn right and go north on Main Street', to: 2 },
      { text: 'Continue north on Main Street', to: 3 },
      { text: 'Keep going to 546 Main Street', to: 4 },
    ],
  },
}
const segM = (a: LatLon, b: LatLon) => { const p = proj(a), q = proj(b); return Math.hypot(p[0] - q[0], p[1] - q[1]) * M_PER_PX }
const cum = (path: LatLon[]) => path.reduce<number[]>((a, p, i) => (i === 0 ? [0] : [...a, a[i - 1] + segM(path[i - 1], p)]), [])

export const ftText = (m: number) => { const ft = m * 3.281; return ft < 1000 ? `${Math.max(20, Math.round(ft / 10) * 10)} ft` : `${(ft / 5280).toFixed(2)} mi` }
export const minText = (n: number) => { const r = Math.max(1, Math.round(n)); return `${r} ${r === 1 ? 'minute' : 'minutes'}` }

// Everything a directions screen needs, from the shared state and the demo clock.
export function walkPlan(s: AppState, t: Trip) {
  const w = s.ride.walk
  const route = ROUTES[w.origin]
  const c = cum(route.path)
  const total = c[c.length - 1]
  const speed = WALK_M_PER_MIN[t.needs.mobility]
  const done = Math.min(total, w.started ? w.m : 0)
  const left = w.at ? 0 : total - done
  const minsTotal = total / speed
  const minsLeft = left / speed
  const now = s.clock.date === t.date ? s.ride.t : null // null = not the travel day
  const readyBy = t.proposal.pickup[0] // be at the pickup when the window opens
  const leaveBy = Math.floor(readyBy - Math.ceil(minsTotal) - PREP_MIN)
  // position along the path
  let i = c.findIndex((x) => x >= done); if (i <= 0) i = 1
  const f = (done - c[i - 1]) / (c[i] - c[i - 1] || 1)
  const a = route.path[i - 1], b = route.path[i]
  const pos: LatLon = w.at ? MEET : [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]
  const steps = route.steps.map((x, k) => {
    const start = k === 0 ? 0 : c[route.steps[k - 1].to]
    const end = c[x.to]
    return { ...x, len: end - start, end, state: (done >= end - 0.5 ? 'done' : done >= start ? 'now' : 'later') as 'done' | 'now' | 'later' }
  })
  const cur = steps.find((x) => x.state === 'now') ?? steps[steps.length - 1]
  return {
    route, total, left, speed, minsTotal, minsLeft, now, readyBy, leaveBy, pos, steps, cur, curLeft: Math.max(0, cur.end - done),
    arriveAt: now != null ? now + minsLeft : null,
    sched: schedPickup(t), mobility: t.needs.mobility,
  }
}
export type WalkPlan = ReturnType<typeof walkPlan>
export const walkTotal = (origin: 'home' | 'current') => { const c = cum(ROUTES[origin].path); return c[c.length - 1] }
