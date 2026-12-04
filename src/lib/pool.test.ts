// Run: node src/lib/pool.test.ts   (no network)
import assert from 'node:assert/strict'
import { BOARDING_MIN, MAX_CANDIDATES, MAX_EARLY_MIN, MAX_EXTRA_MIN, VAN, currentPool, matchPool, myStops, nearbyRiders, poolKey, poolPoints, type Matrix } from './pool.ts'
import { SAMPLE_RIDERS, type SampleRider } from './sampleRiders.ts'
import type { RouteRider } from './routeRiders.ts'
import { pickupPlan, travelMin } from './pickup.ts'
import type { Mobility, TimeMode } from './types.ts'

let n = 0
const test = (name: string, fn: () => void) => { fn(); n++; console.log('ok -', name) }

// A straight east-west road: 0.01 degrees of longitude takes 1 minute to drive. North-south costs the same.
const M = 0.01
const spot = (x: number, y = 0) => ({ area: `x${x}`, lat: 40.7 + y * M, lon: -74 + x * M })
const place = (x: number, y = 0) => ({ label: `x${x}`, lat: 40.7 + y * M, lon: -74 + x * M, located: true })
const road = (pts: [number, number][]): Matrix => pts.map(([a, b]) => pts.map(([c, d]) => Math.round((Math.abs(a - c) + Math.abs(b - d)) / M) * 60))
const other = (id: string, x1: number, x2: number, o: Partial<SampleRider> & { y?: number } = {}): SampleRider =>
  ({ id, from: spot(x1, o.y), to: spot(x2, o.y), timeMode: 'arrive', time: '09:00', mobility: 'none', companions: 0, ...o })
const trip = (o: Record<string, unknown> = {}) => ({
  origin: place(0), dest: place(20), date: '2026-12-05', time: '09:00', timeMode: 'arrive' as TimeMode, appointment: '',
  mobility: 'none' as Mobility, companions: 0, originText: 'a', destText: 'b', route: null, ...o,
})
const match = (t: ReturnType<typeof trip>, samples: SampleRider[], soonest?: string) => matchPool(t, road(poolPoints(t, samples)), soonest, samples)!
// A route rider on the same road, `x` minutes from the trip's pickup.
const along = (id: string, x1: number, x2: number, o: Partial<RouteRider> = {}): RouteRider =>
  ({ id, from: { ...spot(x1), atM: x1 * 1000 }, to: { ...spot(x2), atM: x2 * 1000 }, timeMode: 'arrive', mobility: 'none', companions: 0, ...o })
const matchAlong = (t: ReturnType<typeof trip>, samples: SampleRider[], riders: RouteRider[], soonest?: string) =>
  matchPool(t, road(poolPoints(t, samples, riders)), soonest, samples, riders)!
const order = (p: ReturnType<typeof match>) => p.stops.map((s) => (s.kind === 'pickup' ? '+' : '-') + s.who).join(' ')

test('a rider along the way shares the van; every minute adds up', () => {
  const p = match(trip(), [other('a', 5, 15)])
  assert.equal(p.status, 'matched')
  assert.equal(order(p), '+you +A -A -you')
  assert.deepEqual([p.directMin, p.boardingMin, p.extraMin, p.rideMin], [20, 2, 2, 24])
  assert.deepEqual([p.driveMin, p.separateMin], [20, 30])
  assert.deepEqual(p.stops.map((s) => s.at), [-24, -18, -6, 0])
  assert.equal(p.rideMin, p.directMin + p.boardingMin + p.extraMin)
})

test('riding alone when nobody fits, with a reason for each rider', () => {
  const p = match(trip(), [other('late', 5, 15, { time: '14:00' }), other('far', 5, 15, { y: 60 }), other('back', 15, 5)])
  assert.equal(p.status, 'solo')
  assert.deepEqual([p.rideMin, p.extraMin, p.riders, p.stops.length], [22, 0, 0, 0])
  assert.deepEqual(p.checked, { total: 3, matched: 0, fits: 0, time: 1, space: 0, detour: 2 })
})

test('van space: seats, companions and wheelchair spaces are counted only while riders are on board', () => {
  const full = match(trip({ companions: VAN.seats - 1 }), [other('a', 5, 15)])
  assert.equal(full.status, 'solo')
  assert.equal(full.checked.space, 1)
  assert.equal(match(trip({ companions: VAN.seats - 2 }), [other('a', 5, 15)]).status, 'matched')
  // A wheelchair rider uses no seat, so a full row of companions still leaves room.
  assert.equal(match(trip({ companions: VAN.seats - 1 }), [other('w', 5, 15, { mobility: 'wheelchair' })]).status, 'matched')
  // Three wheelchairs at once don't fit; two that don't overlap do.
  const W = { mobility: 'wheelchair' as Mobility }
  const long = trip({ ...W, dest: place(40) })
  const overlap = match(long, [other('a', 20, 38, W), other('b', 21, 39, W)])
  assert.equal(overlap.riders, 1)
  assert.equal(match(long, [other('a', 2, 18, { ...W, time: '08:45' }), other('b', 20, 36, W)]).riders, 2)
})

test('a wheelchair takes longer to board, and that time is in the plan', () => {
  const p = match(trip({ mobility: 'wheelchair' }), [other('a', 5, 15)])
  assert.equal(p.boardingMin, 2 * BOARDING_MIN.wheelchair)
  assert.equal(p.rideMin, p.directMin + p.boardingMin + p.extraMin)
})

test('sharing must save more driving than it adds to the trip', () => {
  // 4 minutes off the road each way for a 6-minute trip: little saved, much added.
  assert.equal(match(trip(), [other('a', 8, 14, { y: 4 })]).status, 'solo')
  assert.equal(match(trip(), [other('a', 2, 18, { y: 1 })]).status, 'matched')
})

test('a pickup is never before the soonest pickup', () => {
  const opens = (soonest: string) => {
    const t = trip()
    const p = match(t, [other('a', 5, 15)], soonest)
    return p.status === 'solo' ? 'solo' : `${order(p)} ${pickupPlan({ ...t, pool: p }).pickup}`
  }
  assert.equal(opens('2026-12-05T08:26'), '+you +A -A -you -34')
  // One minute later, collecting A first still works. After that, nothing shared does.
  assert.equal(opens('2026-12-05T08:27'), '+A +you -A -you -33')
  assert.equal(opens('2026-12-05T08:28'), 'solo')
})

test('pick-up-at rides start in their window and still make the appointment', () => {
  const t = trip({ timeMode: 'depart' })
  const o = [other('a', 2, 18, { timeMode: 'depart', time: '09:03' })]
  const p = match(t, o)
  assert.equal(p.status, 'matched')
  const mine = myStops(p)
  assert.ok(mine.pickup >= 0 && mine.pickup <= 10)
  assert.equal(match(trip({ timeMode: 'depart', appointment: '09:22' }), o).status, 'solo')
})

test('the pickup window and arrival come from the match; a changed trip drops it', () => {
  const t = trip()
  const booked = { ...t, pool: match(t, [other('a', 5, 15)]) }
  assert.equal(travelMin(booked), 24)
  assert.deepEqual(pickupPlan(booked), { pickup: -34, arrival: 0, late: false })
  for (const change of [{ time: '09:05' }, { mobility: 'walker' }, { companions: 1 }, { dest: place(21) }, { date: '2026-12-06' }])
    assert.equal(currentPool({ ...booked, ...change } as typeof booked), null, JSON.stringify(change))
  assert.equal(currentPool({ ...booked, instructions: 'Gate code 5' } as typeof booked), booked.pool)
})

test('no match without a time, located places or a road', () => {
  assert.equal(poolKey(trip({ time: '' })), null)
  assert.equal(poolKey(trip({ origin: { label: 'typed', located: false } })), null)
  const t = trip()
  assert.equal(matchPool(t, [[0, null], [null, 0]], undefined, []), null)
})

test('every match found across the city, day and needs keeps every rule for every rider', () => {
  let matched = 0
  let seed = 7
  const rnd = (k: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % k }
  const min = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3))
  for (let i = 0; i < 400; i++) {
    const ends = [SAMPLE_RIDERS[rnd(SAMPLE_RIDERS.length)].from, SAMPLE_RIDERS[rnd(SAMPLE_RIDERS.length)].to].map((s) => ({ label: s.area, lat: s.lat + rnd(9) * 0.001, lon: s.lon + rnd(9) * 0.001, located: true }))
    const t = trip({
      origin: ends[0], dest: ends[1], mobility: (['none', 'walker', 'wheelchair'] as const)[rnd(3)], companions: rnd(5),
      timeMode: rnd(2) ? 'arrive' : 'depart', time: `${String(8 + rnd(10)).padStart(2, '0')}:${String(rnd(12) * 5).padStart(2, '0')}`,
    })
    const pts = poolPoints(t)
    const matrix: Matrix = pts.map(([a, b]) => pts.map(([c, d]) => (Math.abs(a - c) + Math.abs(b - d)) * 15000))
    const p = matchPool(t, matrix)!
    const { total, ...parts } = p.checked
    assert.equal(Object.values(parts).reduce((a, b) => a + b), total)
    if (p.status === 'solo') continue
    matched++
    assert.ok(p.separateMin - p.driveMin > p.extraMin && p.extraMin <= MAX_EXTRA_MIN)
    const base = min(t.time)
    let seats = 0, chairs = 0
    for (const who of new Set(p.stops.map((s) => s.who))) {
      const on = p.stops.findIndex((s) => s.who === who && s.kind === 'pickup'), off = p.stops.findIndex((s) => s.who === who && s.kind === 'dropoff')
      assert.ok(on >= 0 && off > on, 'on before off')
    }
    for (const s of p.stops) {
      const r = s.who === 'you' ? t : SAMPLE_RIDERS.find((x) => x.id === s.ride)!
      if (r !== t) assert.equal((s.kind === 'pickup' ? (r as SampleRider).from : (r as SampleRider).to).lat, s.lat, 'right place')
      const at = base + s.at
      if (s.kind === 'dropoff' && r.timeMode === 'arrive') assert.ok(at <= min(r.time) && at >= min(r.time) - MAX_EARLY_MIN, 'on time')
      if (s.kind === 'pickup' && r.timeMode === 'depart') assert.ok(at >= min(r.time) && at <= min(r.time) + 10, 'in pickup window')
      const sign = s.kind === 'pickup' ? 1 : -1
      seats += sign * (r.companions + (r.mobility === 'wheelchair' ? 0 : 1)); chairs += sign * (r.mobility === 'wheelchair' ? 1 : 0)
      assert.ok(seats <= VAN.seats && chairs <= VAN.wheelchairs, 'fits the van')
    }
  }
  assert.ok(matched > 20, `only ${matched} matched`)
  console.log(`     (${matched} of 400 random trips matched)`)
})

test('only nearby riders are timed, never more than the routing server allows', () => {
  for (const r of SAMPLE_RIDERS) {
    const t = trip({ origin: place(0), dest: place(1) })
    const near = nearbyRiders({ origin: { label: '', lat: r.from.lat, lon: r.from.lon, located: true }, dest: { label: '', lat: r.to.lat, lon: r.to.lon, located: true } })
    assert.ok(near.length <= MAX_CANDIDATES && near.includes(r), r.id)
    assert.equal(poolPoints(t).length, 2 + 2 * nearbyRiders(t).length)
  }
  // A trip far from every sample rider times nobody, and every rider counts as too far out of the way.
  const far = trip({ origin: { label: 'Staten Island', lat: 40.58, lon: -74.15, located: true }, dest: { label: 'Staten Island', lat: 40.6, lon: -74.12, located: true } })
  assert.equal(poolPoints(far).length, 2)
  const p = matchPool(far, [[0, 600], [600, 0]])!
  assert.equal(p.status, 'solo')
  assert.deepEqual(p.checked, { total: SAMPLE_RIDERS.length, matched: 0, fits: 0, time: 0, space: 0, detour: SAMPLE_RIDERS.length })
})

test('when no sample rider fits, riders along the route share the van', () => {
  const p = matchAlong(trip(), [], [along('route-1', 3, 17), along('route-2', 6, 14, { timeMode: 'depart' })])
  assert.equal(p.status, 'matched')
  assert.equal(p.riders, 2)
  assert.equal(order(p), '+you +A +B -B -A -you')
  assert.ok(p.stops.every((s) => s.who === 'you' || s.ride?.startsWith('route-')))
  // Both ride along the trip's own road, so the only added time is their getting on and off.
  assert.deepEqual([p.directMin, p.boardingMin, p.extraMin, p.rideMin], [20, 2, 4, 26])
  assert.deepEqual(p.checked, { total: 2, matched: 2, fits: 0, time: 0, space: 0, detour: 0 })
  // Pick-up-at rides work the same way.
  assert.equal(matchAlong(trip({ timeMode: 'depart' }), [], [along('route-1', 3, 17, { timeMode: 'depart' })]).riders, 1)
})

test('sample riders come first; route riders are only a fallback', () => {
  const p = matchAlong(trip(), [other('a', 5, 15)], [along('route-1', 3, 17)])
  assert.deepEqual(p.stops.filter((s) => s.who !== 'you').map((s) => s.ride), ['a', 'a'])
  assert.deepEqual(p.checked, { total: 2, matched: 1, fits: 1, time: 0, space: 0, detour: 0 })
  // A sample rider at another time doesn't block the route rider.
  const q = matchAlong(trip(), [other('late', 5, 15, { time: '14:00' })], [along('route-1', 3, 17)])
  assert.deepEqual(q.stops.filter((s) => s.who !== 'you').map((s) => s.ride), ['route-1', 'route-1'])
  assert.deepEqual(q.checked, { total: 2, matched: 1, fits: 0, time: 1, space: 0, detour: 0 })
})

test('a route rider makes room in a full van', () => {
  const walker = { mobility: 'walker' as Mobility, companions: 1 }
  // Every seat is taken. As a sample request this rider can't ride; as a route rider they take a wheelchair space.
  const full = trip({ companions: VAN.seats - 1 })
  assert.equal(match(full, [other('a', 3, 17, walker)]).status, 'solo')
  assert.equal(matchAlong(full, [], [along('route-1', 3, 17, walker)]).riders, 1)
  // One seat left and one wheelchair space: the rider leaves their companion behind.
  const nearlyFull = trip({ mobility: 'wheelchair', companions: VAN.seats - 1 })
  assert.equal(matchAlong(nearlyFull, [], [along('route-1', 3, 17, walker)]).riders, 1)
  // Two route riders, but room for only one more wheelchair and one seat at once: both fit, the second in the wheelchair space.
  assert.equal(matchAlong(nearlyFull, [], [along('route-1', 3, 17), along('route-2', 6, 14)]).riders, 2)
})

test("route riders never break the booking rider's own times", () => {
  const riders = [along('route-1', 3, 17), along('route-2', 6, 14)]
  // Too soon to pick up for a 9:00 arrival: the ride stays alone, and late.
  assert.equal(matchAlong(trip(), [], riders, '2026-12-05T08:50').status, 'solo')
  // Picked up at 9:00 for a 9:22 appointment leaves no time for anyone else.
  assert.equal(matchAlong(trip({ timeMode: 'depart', appointment: '09:22' }), [], riders).status, 'solo')
  // A short ride saves less driving than sharing would add.
  assert.equal(matchAlong(trip({ dest: place(3) }), [], [along('route-1', 1, 2, { mobility: 'wheelchair' })]).status, 'solo')
})

test('random trips with route riders: nearly all are shared, and every rule holds', () => {
  let matched = 0
  let seed = 11
  const rnd = (k: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % k }
  const mobilities = ['none', 'walker', 'wheelchair'] as const
  for (let i = 0; i < 400; i++) {
    const L = 8 + rnd(40)
    const stop = () => 1 + rnd(L - 1)
    const riders = [0, 1].map((j) => {
      const [a, b] = [stop(), stop()].sort((x, y) => x - y)
      return along(`route-${j + 1}`, a, a === b ? b + 1 : b, { timeMode: rnd(2) ? 'arrive' : 'depart', mobility: mobilities[rnd(3)], companions: rnd(2) })
    }).filter((r) => r.to.atM < L * 1000)
    const t = trip({
      dest: place(L), mobility: mobilities[rnd(3)], companions: rnd(5), timeMode: rnd(2) ? 'arrive' : 'depart',
      time: `${String(7 + rnd(12)).padStart(2, '0')}:${String(rnd(12) * 5).padStart(2, '0')}`,
    })
    const p = matchAlong(t, [], riders)
    const { total, ...parts } = p.checked
    assert.equal(Object.values(parts).reduce((a, b) => a + b), total)
    if (p.status === 'solo') continue
    matched++
    assert.ok(p.separateMin - p.driveMin > p.extraMin && p.extraMin <= MAX_EXTRA_MIN, 'worth sharing, within the limit')
    assert.equal(p.rideMin, p.directMin + p.boardingMin + p.extraMin)
    for (const who of new Set(p.stops.map((s) => s.who))) {
      const on = p.stops.find((s) => s.who === who && s.kind === 'pickup')!, off = p.stops.find((s) => s.who === who && s.kind === 'dropoff')!
      assert.ok(p.stops.indexOf(off) > p.stops.indexOf(on), 'on before off')
      if (who === 'you') continue
      const r = riders.find((x) => x.id === on.ride)!
      const direct = Math.round(Math.abs(r.to.lon - r.from.lon) / M)
      assert.ok(off.at - on.at <= direct + 2 * BOARDING_MIN.wheelchair + MAX_EXTRA_MIN, 'no long detour for them either')
    }
    const mine = myStops(p)
    if (t.timeMode === 'arrive') assert.ok(mine.dropoff <= 0 && mine.dropoff >= -MAX_EARLY_MIN, 'arrives on time')
    else assert.ok(mine.pickup >= 0 && mine.pickup <= 10, 'picked up in the window')
  }
  console.log(`     (${matched} of 400 random trips shared)`)
  assert.ok(matched > 340, `only ${matched} shared`)
})

console.log(`\n${n} tests passed`)
