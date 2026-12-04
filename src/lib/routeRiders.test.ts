// Run: node src/lib/routeRiders.test.ts   (no network)
import assert from 'node:assert/strict'
import { MIN_ROUTE_M, ROUTE_RIDERS, haversine, parseOsrmSteps, routeRiders, type RouteStep } from './routeRiders.ts'

let n = 0
const test = (name: string, fn: () => void) => { fn(); n++; console.log('ok -', name) }

// Steps heading north from 40.7,-74. 0.001 degrees of latitude is about 111 m.
let lat = 40.7
const step = (name: string, meters: number, eligible = true): RouteStep => {
  const from = lat
  lat += meters / 111_195
  return { name, lenM: meters, eligible, coords: eligible ? [[from, -74], [lat, -74]] : [] }
}
const build = (...specs: [string, number, boolean?][]) => { lat = 40.7; return specs.map(([name, m, ok]) => step(name, m, ok ?? true)) }

test('riders get on and off on local streets, in travel order, apart from each other', () => {
  const steps = build(['Main Street', 1500], ['2nd Avenue', 4000], ['Oak Street', 1500])
  const riders = routeRiders('key-1', steps)
  assert.equal(riders.length, ROUTE_RIDERS)
  const all = riders.flatMap((r) => [r.from.atM, r.to.atM]).sort((a, b) => a - b)
  for (let i = 1; i < all.length; i++) assert.ok(all[i] - all[i - 1] >= 100, 'stops apart')
  for (const r of riders) {
    assert.ok(r.from.atM < r.to.atM, 'on before off')
    assert.ok(r.from.atM >= 100 && r.to.atM <= 7000 - 100, 'away from both ends')
    for (const s of [r.from, r.to]) {
      assert.ok(['Main Street', '2nd Avenue', 'Oak Street'].includes(s.area))
      // The stop is on the street's geometry, at its distance along the route.
      assert.ok(Math.abs(haversine([40.7, -74], [s.lat, s.lon]) - s.atM) < 5, `${s.atM} m along`)
    }
    assert.ok(['none', 'walker', 'wheelchair'].includes(r.mobility) && [0, 1].includes(r.companions))
  }
})

test('the same route always gets the same riders; another route gets others', () => {
  const steps = build(['Main Street', 3000], ['2nd Avenue', 3000])
  assert.deepEqual(routeRiders('key-1', steps), routeRiders('key-1', steps))
  assert.notDeepEqual(routeRiders('key-1', steps), routeRiders('key-2', steps))
})

test('never on a highway; a mostly-highway route uses the local streets near its ends', () => {
  const steps = build(['West 168th Street', 600], ['Amsterdam Avenue', 800], ['Harlem River Drive', 5000, false], ['FDR Drive', 8000, false], ['East 25th Street', 300], ['1st Avenue', 500])
  const riders = routeRiders('uptown-downtown', steps)
  assert.ok(riders.length >= 1)
  for (const r of riders) {
    assert.ok(r.from.atM < 1400, 'gets on before the highway')
    assert.ok(r.to.atM > 14400, 'gets off after it')
  }
  assert.deepEqual(routeRiders('all-highway', build(['local', 50], ['FDR Drive', 8000, false], ['local', 50])), [])
})

test('short routes get nobody', () => {
  assert.deepEqual(routeRiders('short', build(['Main Street', MIN_ROUTE_M - 1])), [])
  assert.deepEqual(routeRiders('none', []), [])
})

test('OSRM steps: highways, ramps and unnamed roads are not stops', () => {
  const s = (name: string, extra: Record<string, unknown> = {}) => ({
    name, mode: 'driving', distance: 300, maneuver: { type: 'turn' },
    geometry: { coordinates: [[-74, 40.7], [-74, 40.703]] }, intersections: [], ...extra,
  })
  const steps = parseOsrmSteps({ legs: [{ steps: [
    s('Main Street'), s('FDR Drive'), s(''), s('Grand Central Parkway'), s('Exit 5', { maneuver: { type: 'off ramp' } }),
    s('Somewhere', { intersections: [{ classes: ['motorway'] }] }), s('Tiny Street', { distance: 20 }),
  ] }] })
  assert.deepEqual(steps.map((x) => x.eligible), [true, false, false, false, false, false, false])
  assert.deepEqual(steps[0].coords, [[40.7, -74], [40.703, -74]])
  assert.deepEqual(steps[1].coords, [])
})

console.log(`\n${n} tests passed`)
