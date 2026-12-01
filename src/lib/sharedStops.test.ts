// Run: node src/lib/sharedStops.test.ts   (Node 22+ type stripping; no network)
import assert from 'node:assert/strict'
import { pickSharedStops, parseOsrmSteps, journeyBreakdown, haversine, stopSpacing, SHARED_RIDE_EXTRA_MINUTES } from './sharedStops.ts'
import { enrichRoute } from './routing.ts'
import type { RouteEstimate } from './types.ts'

let passed = 0
const test = (name: string, fn: () => void | Promise<void>) => Promise.resolve().then(fn).then(() => { passed++; console.log('ok -', name) })

// Synthetic OSRM route heading north through Manhattan-like streets, with excluded road types mixed in.
type Seg = { name: string; meters: number; mode?: string; classes?: string[]; maneuver?: string; ref?: string }
function osrmFixture(segs: Seg[], start: [number, number] = [-73.99, 40.70]) {
  let [lon, lat] = start
  const steps = segs.map((s) => {
    const pts: [number, number][] = [[lon, lat]]
    const n = Math.max(2, Math.ceil(s.meters / 50))
    const dLat = s.meters / 111320 / n
    for (let i = 1; i <= n; i++) { lat += dLat; lon += (i % 2 ? 0.00002 : -0.00002); pts.push([lon, lat]) }
    let d = 0
    for (let i = 1; i < pts.length; i++) d += haversine([pts[i - 1][1], pts[i - 1][0]], [pts[i][1], pts[i][0]])
    return { name: s.name, ref: s.ref, mode: s.mode ?? 'driving', distance: d, maneuver: { type: s.maneuver ?? 'turn' }, intersections: [{ classes: s.classes }], geometry: { coordinates: pts } }
  })
  return { legs: [{ steps }], distance: steps.reduce((a, s) => a + s.distance, 0), duration: 1800 }
}
const SEGS: Seg[] = [
  { name: 'Main Street', meters: 900, maneuver: 'depart' },
  { name: '', meters: 300 },
  { name: 'FDR Drive', meters: 1500, classes: ['motorway'] },
  { name: 'Ed Koch Queensboro Bridge', meters: 1200 },
  { name: 'Queens Midtown Tunnel', meters: 800, classes: ['tunnel'] },
  { name: 'East River Ferry', meters: 600, mode: 'ferry' },
  { name: 'Exit 12', meters: 200, maneuver: 'off ramp' },
  { name: 'Henry Hudson Parkway', meters: 900 },
  { name: '5th Avenue', meters: 2200 },
  { name: 'East 68th Street', meters: 1400 },
  { name: 'York Avenue', meters: 900, maneuver: 'arrive' },
]
const raw = osrmFixture(SEGS)
const steps = parseOsrmSteps(raw)
const total = steps.reduce((a, s) => a + s.lenM, 0)
const route = (key: string): RouteEstimate => ({ key, distanceM: raw.distance, durationS: raw.duration, coords: [], fetchedAt: 0, steps })
const ELIGIBLE = new Set(['Main Street', '5th Avenue', 'East 68th Street', 'York Avenue'])

function distToPolyline(p: [number, number], line: [number, number][]) {
  // planar approximation in meters (fine at city scale)
  const k = Math.cos((p[0] * Math.PI) / 180)
  const X = (q: [number, number]) => [q[1] * 111320 * k, q[0] * 110540]
  const [px, py] = X(p)
  let best = Infinity
  for (let i = 1; i < line.length; i++) {
    const [ax, ay] = X(line[i - 1]); const [bx, by] = X(line[i])
    const dx = bx - ax, dy = by - ay
    const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)))
    best = Math.min(best, Math.hypot(px - (ax + t * dx), py - (ay + t * dy)))
  }
  return best
}
const fullLine = raw.legs[0].steps.flatMap((s: any) => s.geometry.coordinates.map(([lo, la]: number[]) => [la, lo] as [number, number]))

await test('step filter excludes motorway, bridge, tunnel, ferry, ramp, parkway and unnamed steps', () => {
  assert.deepEqual(steps.filter((s) => s.eligible).map((s) => s.name), [...ELIGIBLE])
  assert.ok(steps.filter((s) => !s.eligible).every((s) => s.coords.length === 0))
  assert.equal(steps.length, SEGS.length)
})

await test('deterministic: same key gives identical stops across calls and a JSON round-trip (refresh/save)', () => {
  const a = pickSharedStops(route('k1'))
  const b = pickSharedStops(JSON.parse(JSON.stringify(route('k1'))))
  assert.deepEqual(a, b)
  assert.deepEqual(pickSharedStops(route('k1')), a)
})

await test('1–3 stops, travel order, separation, endpoint margins, eligible streets, on the road geometry', () => {
  const counts = new Set<number>()
  const { margin, gap } = stopSpacing(total)
  for (let i = 0; i < 300; i++) {
    const st = pickSharedStops(route(`-73.9${i},40.7;-73.95,40.76`))
    counts.add(st.length)
    assert.ok(st.length >= 1 && st.length <= 3, `count ${st.length}`)
    st.forEach((s, j) => {
      assert.equal(s.n, j + 1)
      if (j) assert.ok(s.atM - st[j - 1].atM >= gap - 1, 'separation')
      assert.ok(s.atM >= margin - 1 && s.atM <= total - margin + 1, 'margins')
      assert.ok(ELIGIBLE.has(s.street), `street ${s.street}`)
      assert.ok(distToPolyline([s.lat, s.lon], fullLine) < 1.5, 'on route geometry')
    })
  }
  assert.ok(counts.has(1) && counts.has(2), [...counts].join())
})

await test('all-local-street route reaches every count 1, 2 and 3, still on geometry and separated', () => {
  const localRaw = osrmFixture(['Main Street', 'Lexington Avenue', 'East 59th Street', 'Park Avenue', 'East 72nd Street', 'York Avenue', 'East 79th Street', '1st Avenue'].map((name) => ({ name, meters: 1200 })))
  const ls = parseOsrmSteps(localRaw)
  const line = localRaw.legs[0].steps.flatMap((s: any) => s.geometry.coordinates.map(([lo, la]: number[]) => [la, lo] as [number, number]))
  const tot = ls.reduce((a, s) => a + s.lenM, 0), { gap } = stopSpacing(tot)
  const counts = new Set<number>()
  for (let i = 0; i < 300; i++) {
    const st = pickSharedStops({ key: `L${i}`, distanceM: tot, steps: ls })
    counts.add(st.length)
    st.forEach((s, j) => {
      if (j) assert.ok(s.atM - st[j - 1].atM >= gap - 1)
      assert.ok(distToPolyline([s.lat, s.lon], line) < 1.5)
    })
  }
  assert.deepEqual([...counts].sort(), [1, 2, 3])
})

await test('changed endpoints produce a new stop set', () => {
  let differ = 0
  for (let i = 0; i < 50; i++) if (JSON.stringify(pickSharedStops(route(`a${i}`))) !== JSON.stringify(pickSharedStops(route(`b${i}`)))) differ++
  assert.ok(differ >= 45, `only ${differ}/50 differ`)
})

await test('short, degenerate and old routes give no stops instead of inventing points', () => {
  const short = parseOsrmSteps(osrmFixture([{ name: 'Main Street', meters: 600 }]))
  assert.deepEqual(pickSharedStops({ key: 's', distanceM: 600, steps: short }), [])
  const highway = parseOsrmSteps(osrmFixture([{ name: 'Long Island Expressway', meters: 5000 }]))
  assert.deepEqual(pickSharedStops({ key: 'h', distanceM: 5000, steps: highway }), [])
  assert.deepEqual(pickSharedStops({ key: 'old', distanceM: 5000 }), [])
  assert.deepEqual(pickSharedStops({ key: 'empty', distanceM: 5000, steps: [] }), [])
})

await test('journey math: one total 20-minute sharing allowance, independent of stop count', () => {
  assert.equal(SHARED_RIDE_EXTRA_MINUTES, 20)
  for (const n of [0, 1, 2, 3]) {
    assert.deepEqual(journeyBreakdown(660, n), { totalMin: 31, drivingMin: 11, stopMin: 20 })
  }
  assert.deepEqual(journeyBreakdown(3120, 2), { totalMin: 72, drivingMin: 52, stopMin: 20 })
  assert.deepEqual(journeyBreakdown(268.2, 1), { totalMin: 24, drivingMin: 4, stopMin: 20 })
  assert.deepEqual(journeyBreakdown(20, 3), { totalMin: 21, drivingMin: 1, stopMin: 20 })
})

await test('old saved route: one de-duplicated enrichment keeps geometry, distance and duration; adds steps', async () => {
  let calls = 0
  const realFetch = globalThis.fetch
  globalThis.fetch = (async () => {
    calls++
    return new Response(JSON.stringify({ code: 'Ok', routes: [{ ...raw, distance: 99999, duration: 99999, geometry: { coordinates: [[0, 0], [1, 1]] } }] }), { status: 200 })
  }) as typeof fetch
  try {
    const old: RouteEstimate = { key: '-73.977253,40.752694;-73.985659,40.748442', distanceM: 1970.1, durationS: 268.2, coords: [[40.75, -73.97], [40.74, -73.98]], fetchedAt: 1 }
    const [a, b] = await Promise.all([enrichRoute(old), enrichRoute(old)])
    assert.equal(calls, 1, 'single request for concurrent enrichment')
    for (const r of [a, b]) {
      assert.equal(r.distanceM, 1970.1); assert.equal(r.durationS, 268.2); assert.deepEqual(r.coords, old.coords); assert.equal(r.key, old.key)
      assert.equal(r.steps?.length, SEGS.length)
    }
    await enrichRoute(old)
    assert.equal(calls, 1, 'cached afterwards')
    assert.equal(await enrichRoute(a), a, 'route that already has steps makes no request')
  } finally {
    globalThis.fetch = realFetch
  }
})

console.log(`\n${passed} tests passed`)
