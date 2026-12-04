// Run: node src/lib/playback.test.ts   (no network)
import assert from 'node:assert/strict'
import { DRIVE_MS, DWELL_MS, buildTimeline, positionAt } from './playback.ts'

// A straight road north with four stops along it.
const coords: [number, number][] = Array.from({ length: 11 }, (_, i) => [40.75 + i * 0.001, -73.95])
const stops = [coords[0], coords[3], coords[6], coords[10]].map(([lat, lon]) => ({ lat, lon }))
const tl = buildTimeline(coords, stops)!

assert.equal(tl.arrive.length, 4)
assert.equal(tl.arrive[0], 0)
assert.ok(Math.abs(tl.total - (DRIVE_MS + 4 * DWELL_MS)) < 1, 'all driving plus a wait at every stop')
for (let k = 1; k < 4; k++) assert.ok(tl.arrive[k] > tl.leave[k - 1], 'stops come in order')

// Waiting at the first stop, then halfway to the second, then at the end.
assert.equal(positionAt(tl, 0).reached, 1)
assert.deepEqual(positionAt(tl, DWELL_MS / 2).lngLat, [-73.95, 40.75])
const mid = positionAt(tl, (tl.leave[0] + tl.arrive[1]) / 2)
assert.equal(mid.reached, 1)
assert.ok(Math.abs(mid.lngLat[1] - 40.7515) < 1e-6, 'halfway between stop 1 and stop 2')
assert.equal(positionAt(tl, tl.total).reached, 4)
assert.equal(positionAt(tl, tl.total + 5000).reached, 4)

// A route that passes the same corner twice still visits stops in order.
const loop: [number, number][] = [[0, 0], [0, 0.01], [0.01, 0.01], [0.01, 0], [0, 0], [-0.01, 0]]
const looped = buildTimeline(loop, [{ lat: 0, lon: 0 }, { lat: 0.01, lon: 0 }, { lat: 0, lon: 0 }, { lat: -0.01, lon: 0 }])!
assert.ok(looped.stopAt[2] > looped.stopAt[1], 'second visit to the corner comes after the stop before it')

assert.equal(buildTimeline([coords[0]], stops), null)
console.log('playback tests passed')
