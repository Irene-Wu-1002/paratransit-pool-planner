import { ROUTE_CUM } from './ride'
import { propose, DEFAULT_NEEDS, schedPickup, TRACK_LEAD, type AppState, type Trip, type Draft } from './data'
import { walkTotal } from './walk'
import { baseTime, lagSum, jamLost, ADD_MIN, seedWalk, type Alert, type AssistKind, type AssistReq, signalState, sigClock, baseAtTrack, STOP_PX, ZONE_PX, SAFE_PX, AMY_PICK, rideActive, derive, phaseToStatus, isPreBoard, seedRide, seedTraffic, actualFor, SEGS, SCEN, baseAtDist, type RidePhase, type RideState, type TrafficState } from './ride'

export const DEMO_ID = 'trip-demo'
export function demoTrip(): Trip {
  const d: Draft = { mode: 'new', requestKey: 'demo', kind: 'outbound', originId: 'center', destId: 'hospital', date: '2026-10-08', appointment: 11 * 60, arriveBy: 10 * 60 + 45, departAt: null, needs: DEFAULT_NEEDS }
  return { id: DEMO_ID, requestKey: 'demo', kind: 'outbound', originId: 'center', destId: 'hospital', date: '2026-10-08', appointment: d.appointment, arriveBy: d.arriveBy, departAt: null, needs: DEFAULT_NEEDS, proposal: propose(d, false) as any, status: 'confirmed', help: 'none', updated: 'Oct 7, 2:12 PM' }
}
// The trip the travel-day scenario operates on: Amy's Oct 8 outbound ride.
export const focusTrip = (s: AppState) =>
  s.trips.find((t) => t.kind === 'outbound' && t.date === '2026-10-08' && t.status !== 'cancelled' && t.status !== 'completed') ??
  s.trips.find((t) => t.kind === 'outbound' && t.date === '2026-10-08' && t.status === 'completed')
export const ensureTrip = (s: AppState): AppState => (focusTrip(s) ? s : { ...s, introSeen: true, trips: [...s.trips, demoTrip()] })

export const patchRide = (x: AppState, p: Partial<RideState>): AppState => ({ ...x, ride: { ...x.ride, ...p } })

export function withPhase(x0: AppState, phase: RidePhase, p: Partial<RideState> = {}): AppState {
  const x = ensureTrip({ ...x0, introSeen: true })
  const ft = focusTrip(x)!
  const st = phaseToStatus(phase)
  const t = p.t ?? x.ride.t
  return {
    ...x,
    clock: { date: '2026-10-08', min: Math.floor(t) },
    trips: x.trips.map((y) => (y.id === ft.id && st ? { ...y, status: st, pending: undefined } : y)),
    ride: { ...x.ride, ...p, phase, lastLiveT: x.offline ? x.ride.lastLiveT : t },
  }
}

export const note = (x: AppState, tone: 'info' | 'warn' | 'success', title: string, body: string): AppState => ({
  ...x, notes: [...x.notes, { id: 'n' + x.seq, tone, title, body, read: false }], seq: x.seq + 1,
})

export function tick(x0: AppState): AppState {
  if (!x0.ride.playing || x0.offline) return x0
  const x = walkStep(x0, x0.ride.speed * 0.05)
  const r = x.ride
  const dt = r.speed * 0.05
  const t = r.t + dt
  if (r.phase === 'idle') {
    // Travel-day clock: tracking switches on by itself 15 minutes before the scheduled pickup.
    const ft = focusTrip(x)
    const n: AppState = { ...x, clock: { date: '2026-10-08', min: Math.floor(t) }, ride: { ...r, t, lastLiveT: t } }
    if (ft && t >= trackStart(ft)) return note(withPhase(n, 'onway', { playing: true }), 'info', 'Your vehicle is on the way', 'You can track it live now from My trips.')
    return n
  }
  let n: AppState = { ...x, clock: { date: '2026-10-08', min: Math.floor(t) }, ride: { ...r, t, lastLiveT: t } }
  // A signal stop takes priority; congestion slowing only applies while the van is free to roll.
  const sig = r.phase === 'onway' || r.phase === 'onboard' ? obeySignals(x, n) : null
  if (sig) n = sig
  else if (r.phase === 'onboard') {
    // The added shared pickup: once the last drop-off before Amy's is done, the van spends ADD_MIN minutes on it.
    const d0 = derive(x)
    if (r.addStop && (r.addLag ?? 0) < ADD_MIN && d0.stops[4].status === 'done') n = { ...n, ride: { ...n.ride, addLag: Math.min(ADD_MIN, (r.addLag ?? 0) + dt), held: null } }
    else n = { ...n, ride: { ...n.ride, traffic: absorb(x, dt), held: null } }
  }
  const d = derive(n)
  if (r.phase === 'onboard' && d.amyDest.status === 'done') n = withPhase(n, 'atDest', { playing: false, t: Math.max(t, actualFor(r, 10 * 60 + 32)) })
  // Keep the clock running while Amy is still on her way to the pickup point.
  if (r.phase === 'onway' && baseTime(n.ride) >= AMY_PICK - 1e-6) n = withPhase(n, 'arrived', { playing: walking(n), held: null })
  if (n.ride.phase === 'arrived' && !walking(n) && r.phase === 'arrived') n = patchRide(n, { playing: false })
  return watchEta(n)
}
const walking = (x: AppState) => x.ride.walk.started && !x.ride.walk.at
function walkStep(x: AppState, dt: number): AppState {
  const w = x.ride.walk
  if (!walking(x)) return x
  const ft = focusTrip(x)
  const m = w.m + dt * WALK_SPEED(ft)
  if (m >= walkTotal(w.origin)) return note(patchRide(x, { walk: { ...w, m: walkTotal(w.origin), at: true } }), 'success', "You're at the pickup point", 'Wait at the Main Street entrance, 546 Main Street.')
  return patchRide(x, { walk: { ...w, m } })
}
const WALK_SPEED = (t?: Trip) => ({ rollator: 40, wheelchair: 55, none: 70 })[t?.needs.mobility ?? 'rollator']

// Material changes only: 5+ minutes against the last estimate Amy saw. Small drifts stay in the normal trip info.
const etaKey = (x: AppState) => { const d = derive(x); return d.pre ? d.pickupEta : d.arrival }
function watchEta(x: AppState): AppState {
  const r = x.ride
  if (r.phase !== 'onway' && r.phase !== 'onboard') return x
  const now = etaKey(x)
  if (r.etaRef == null || (r.alert && !r.alert.dismissed)) return r.etaRef == null ? patchRide(x, { etaRef: now }) : x
  if (now - r.etaRef >= 5) return raise(x, { kind: r.phase === 'onway' ? 'pickup' : 'arrival', reason: 'Your vehicle is running slower than planned.', prev: r.etaRef })
  if (r.etaRef - now >= 5) return patchRide(x, { etaRef: now, recovered: { prev: r.etaRef, at: r.t } })
  return x
}
export function raise(x: AppState, a: Omit<Alert, 'at' | 'dismissed'>): AppState {
  const y = patchRide(x, { alert: { ...a, at: x.ride.t, dismissed: false }, recovered: null })
  return patchRide(y, { etaRef: etaKey(y) })
}
export const dismissAlert = (x: AppState): AppState => (x.ride.alert ? patchRide(x, { alert: { ...x.ride.alert, dismissed: true }, etaRef: etaKey(x) }) : x)

// Traffic hold-up: before pickup it moves the pickup estimate; on board it moves the arrival.
export function triggerDelay(x0: AppState): AppState {
  const x = bankDelay(ensureTrip(x0))
  const ft = focusTrip(x)!
  const pre = isPreBoard(x.ride.phase)
  const prev = etaKey(x)
  const y: AppState = { ...x, trips: x.trips.map((t) => (t.id === ft.id ? { ...t, delayed: true } : t)), ride: { ...x.ride, delayFrom: x.ride.t, delayMin: pre ? 8 : 20 } }
  return raise(y, { kind: pre ? 'pickup' : 'arrival', reason: pre ? 'Heavy traffic on Vernon Boulevard is slowing your vehicle.' : 'Heavy traffic near the Queensboro Bridge is slowing your ride.', prev })
}
// Conditions improve: the time already lost stays, no more is added.
function bankDelay(x: AppState): AppState {
  if (x.ride.delayFrom == null) return x
  return patchRide(x, { jamLag: (x.ride.jamLag ?? 0) + jamLost(x.ride), delayFrom: null })
}
export function resolveDelay(x0: AppState): AppState {
  if (x0.ride.delayFrom == null) return x0
  const ft = focusTrip(x0)
  const prev = etaKey(x0)
  const x = bankDelay(x0)
  const y: AppState = { ...x, trips: x.trips.map((t) => (t.id === ft?.id ? { ...t, delayed: false } : t)) }
  return patchRide(y, { recovered: { prev, at: x.ride.t }, alert: x.ride.alert ? { ...x.ride.alert, dismissed: true } : null, etaRef: etaKey(y) })
}
export function toggleAddStop(x: AppState): AppState {
  if (x.ride.addStop) return patchRide(x, { addStop: false, addLag: 0, etaRef: null })
  const prev = etaKey(x)
  return raise(patchRide(x, { addStop: true, addLag: 0 }), { kind: 'route', reason: 'Dispatch added a shared pickup on the Upper East Side, before your stop.', prev })
}

// Non-emergency requests: one at a time per kind. Repeated taps while sending, sent or acknowledged do nothing.
export function requestAssist(x: AppState, kind: AssistKind, p: Partial<AssistReq> = {}): AppState {
  const cur = x.ride.assist?.[kind]
  if (cur && cur.state !== 'failed') return x
  return patchRide(x, { assist: { ...x.ride.assist, [kind]: { state: 'sending', at: x.ride.t, ...p } } })
}
export const cancelAssist = (x: AppState, kind: AssistKind): AppState => { const a = { ...x.ride.assist }; delete a[kind]; return patchRide(x, { assist: a }) }
const ACK_BY: Record<AssistKind, string> = { time: 'Marcus, your driver', find: 'Dispatch', board: 'Marcus, your driver', reach: 'Dispatch', move: 'Dispatch' }
export function ackAssist(x: AppState, kind: AssistKind): AppState {
  const a = x.ride.assist?.[kind]
  if (!a || a.state !== 'sent') return x
  const d = derive(x)
  const until = kind === 'time' ? Math.ceil(Math.max(d.pickupEta, x.ride.t) + (a.mins ?? 5)) : undefined
  return patchRide(x, { assist: { ...x.ride.assist, [kind]: { ...a, state: 'ack', ackAt: x.ride.t, by: ACK_BY[kind], until } } })
}
// Sending resolves to sent, or to failed when offline / the facilitator forces a failure.
export function settleSending(x: AppState): AppState {
  const fail = x.offline || x.ride.failNext
  let used = false
  const assist = { ...x.ride.assist }
  ;(Object.keys(assist) as AssistKind[]).forEach((k) => { const a = assist[k]!; if (a.state === 'sending') { assist[k] = { ...a, state: fail ? 'failed' : 'sent' }; used = true } })
  let dispatch = x.ride.dispatch
  if (dispatch?.state === 'sending') { dispatch = { ...dispatch, state: fail ? 'failed' : 'sent' }; used = true }
  let cg = x.ride.cg
  if (cg?.state === 'sending') { cg = { ...cg, state: fail ? 'failed' : 'sent' }; used = true }
  return patchRide(x, { assist, dispatch, cg, failNext: used && fail ? false : x.ride.failNext })
}
export const ackAll = (x: AppState): AppState => {
  let y = (Object.keys(x.ride.assist ?? {}) as AssistKind[]).reduce((acc, k) => ackAssist(acc, k), x)
  if (y.ride.dispatch?.state === 'sent') y = patchRide(y, { dispatch: { ...y.ride.dispatch, state: 'ack' } })
  return y
}

// Facilitator: travel day at 9:36, tracking open, Amy at home with directions ready.
export function startFromHome(x: AppState): AppState {
  const y = resetRide(x)
  const t = 9 * 60 + 36
  return withPhase({ ...y, introSeen: true }, 'onway', { t, playing: true, walk: { ...seedWalk(), homeLabel: x.ride.walk?.homeLabel ?? seedWalk().homeLabel } })
}

// Signals control stopping: slow toward the stop line on red (or on amber when there is room), wait, then pull away on green.
// Any distance not covered is booked as signal lag, so position, ETA and the countdown stay in step.
function obeySignals(x: AppState, n: AppState): AppState | null {
  const d0 = derive(x)
  const r = n.ride
  const track = d0.onApp ? 'app' : 'route'
  const d1 = derive(n).tdist
  const sig = d0.sigAhead[0]
  const moveTo = (target: number, p: Partial<RideState>) => {
    const need = actualFor(r, baseAtTrack(track, target)) + lagSum(r)
    return { ...n, ride: { ...r, ...p, sigLag: (r.sigLag ?? 0) + Math.max(0, r.t - need) } }
  }
  if (!sig || r.traffic.signalOff || d1 <= d0.tdist) return null
  const st = signalState(sig, sigClock(r.traffic, Date.now()))
  const stopAt = sig.d - STOP_PX
  const gap = stopAt - d0.tdist
  const held = r.held === sig.id
  const mustStop = st.phase === 'red' || (st.phase === 'amber' && (held || gap >= SAFE_PX))
  if (mustStop && gap > -0.5 && (gap < ZONE_PX || d1 >= stopAt)) {
    if (gap < 0.8) return moveTo(Math.max(d0.tdist, stopAt), { held: sig.id, ramp: 0 })
    // Ease out: cover about half the remaining gap per update.
    return moveTo(Math.min(d1, stopAt, d0.tdist + Math.max(0.8, gap * 0.45)), { held: null, ramp: 0 })
  }
  const ramp = held ? 0 : r.ramp ?? 4
  if (ramp < 4) return moveTo(d0.tdist + (d1 - d0.tdist) * (0.3 + 0.175 * ramp), { held: null, ramp: ramp + 1 })
  return null
}
export const trackStart = (t: Trip) => schedPickup(t) - TRACK_LEAD
// Tracking is open from 15 minutes before the scheduled pickup (on the shared demo clock) until the ride ends.
export const canTrack = (s: AppState, t: Trip) =>
  t.id === focusTrip(s)?.id && ((s.ride.phase !== 'idle' && rideActive(s.ride)) || (s.clock.date === t.date && s.clock.min >= trackStart(t)))
export const startTracking = (x: AppState, preview = false): AppState => {
  const ft = focusTrip(ensureTrip(x))!
  if (x.ride.phase !== 'idle' && !preview) return x
  const t = preview ? trackStart(ft) : Math.max(x.ride.t, trackStart(ft))
  return withPhase(preview ? resetRide(x) : x, 'onway', { t, playing: true, etaRef: null })
}

// Congestion: in a segment with E extra minutes over a planned D minutes, the vehicle runs at D/(D+E) speed.
function absorb(x: AppState, dt: number): TrafficState {
  const tr = x.ride.traffic
  const dist = derive(x).dist
  const i = SEGS.findIndex((g) => dist >= g.d0 && dist < g.d1)
  if (i < 0) return tr
  const E = SCEN[tr.scenario][i][1]
  if (E <= (tr.lag[i] ?? 0)) return tr
  const D = Math.max(0.5, baseAtDist(SEGS[i].d1) - baseAtDist(SEGS[i].d0))
  const lag = [...tr.lag]
  lag[i] = Math.min(E, (lag[i] ?? 0) + (dt * E) / (D + E))
  return { ...tr, lag }
}
// Fill lag for every segment that ends at or before `dist` (used when the facilitator jumps ahead).
const fillTo = (tr: TrafficState, dist: number): TrafficState => ({ ...tr, lag: SEGS.map((g, i) => (g.d1 <= dist + 0.5 ? Math.max(tr.lag[i] ?? 0, SCEN[tr.scenario][i][1]) : tr.lag[i] ?? 0)) })
export const patchTraffic = (x: AppState, p: Partial<TrafficState>): AppState => ({ ...x, ride: { ...x.ride, traffic: { ...x.ride.traffic, ...p } } })
export const resetTraffic = (x: AppState): AppState => {
  // Keep vehicle position: convert absorbed lag into the clock so the reset doesn't move the van.
  const lagNow = x.ride.traffic.lag.reduce((a, b) => a + b, 0)
  return { ...x, ride: { ...x.ride, t: x.ride.t - lagNow, lastLiveT: x.ride.lastLiveT - lagNow, traffic: { ...seedTraffic(), show: x.ride.traffic.show } } }
}
// Move the vehicle a little past the next signal on the route.
export function passSignal(x: AppState): AppState {
  const d = derive(x)
  if (!d.nextSig || x.ride.phase !== 'onboard' || x.offline) return x
  const target = d.nextSig.d + 6
  const tr = fillTo(x.ride.traffic, target)
  const r1 = { ...x.ride, traffic: tr }
  const t = actualFor(r1, baseAtDist(target)) + lagSum(r1) + 0.01
  if (t <= x.ride.t) return x
  return { ...x, clock: { date: '2026-10-08', min: Math.floor(t) }, ride: { ...r1, t, lastLiveT: t, held: null, ramp: 4 } }
}

// Jump the clock to the next stop's expected time (completes it everywhere at once).
export function advanceStop(x: AppState): AppState {
  const d = derive(x)
  if (!d.next || d.pre) return x
  const target = d.next.time + 0.01
  x = { ...x, ride: { ...x.ride, traffic: fillTo(x.ride.traffic, d.next.isAmyDest ? 1e9 : SEGS[0].d0 + routeDist(d.next.anchor)) } }
  if (d.next.isAmyDest) return withPhase(x, 'atDest', { t: target, playing: false })
  return { ...x, clock: { date: '2026-10-08', min: Math.floor(target) }, ride: { ...x.ride, t: target, lastLiveT: x.offline ? x.ride.lastLiveT : target, held: null, ramp: 4 } }
}

export function setDelay(x0: AppState, on: boolean): AppState {
  const x = ensureTrip(x0)
  const ft = focusTrip(x)!
  return {
    ...x,
    trips: x.trips.map((y) => (y.id === ft.id ? { ...y, delayed: on } : y)),
    ride: { ...x.ride, delayFrom: on ? Math.max(x.ride.t, 9 * 60 + 53) : null, delayMin: 28 },
  }
}

export const resetRide = (x: AppState): AppState => {
  const y = ensureTrip(x)
  const ft = focusTrip(y)!
  return {
    ...y, offline: false, clock: { date: '2026-10-08', min: 9 * 60 + 20 }, ride: { ...seedRide(), walk: { ...seedWalk(), homeLabel: x.ride.walk?.homeLabel ?? seedWalk().homeLabel } },
    trips: y.trips.map((t) => (t.id === ft.id ? { ...t, status: 'confirmed', delayed: false, help: 'none' } : t)),
  }
}
const routeDist = (anchor: number) => ROUTE_CUM[anchor]
