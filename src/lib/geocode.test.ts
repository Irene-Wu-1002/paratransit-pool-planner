// Run: node src/lib/geocode.test.ts   (no network)
import assert from 'node:assert/strict'
import { inServiceArea, rankNearby, type PhotonFeature } from './geocode.ts'
import type { Place } from './types.ts'

let n = 0
const test = (name: string, fn: () => void) => { fn(); n++; console.log('ok -', name) }

const near: Place = { label: 'Flushing', lat: 40.76, lon: -73.83, located: true }
/** A map result `m` meters north of the other end of the trip. */
const at = (m: number, name: string, kind = 'shop:supermarket'): PhotonFeature => {
  const [osm_key, osm_value] = kind.split(':')
  return { geometry: { type: 'Point', coordinates: [near.lon!, near.lat! + m / 111195] }, properties: { name, osm_key, osm_value } }
}
const show = (fs: PhotonFeature[]) => fs.map((f) => `${f.properties.name} ${Math.round((f.geometry.coordinates[1] - near.lat!) * 111195)}`)

test('a nearer "CVS Pharmacy" comes before a far "CVS"', () => {
  const fs = [at(7000, 'CVS', 'amenity:pharmacy'), at(14000, 'CVS', 'amenity:pharmacy'), at(4200, 'CVS Pharmacy', 'amenity:pharmacy'), at(3200, 'CVS Pharmacy', 'shop:chemist')]
  assert.deepEqual(show(rankNearby(fs, 'cvs', { near })), ['CVS Pharmacy 3200', 'CVS Pharmacy 4200', 'CVS 7000', 'CVS 14000'])
})

test('departments and duplicates of one store are listed once', () => {
  const fs = [at(9000, 'Costco'), at(2700, 'Costco'), at(2600, 'Costco Food Court', 'amenity:fast_food'), at(2750, 'Costco')]
  assert.deepEqual(show(rankNearby(fs, 'Costco', { near })), ['Costco 2700', 'Costco 9000'])
})

test('restrooms and parking lots never replace the store', () => {
  const fs = [at(16000, 'Walmart', 'amenity:toilets'), at(26000, 'Walmart'), at(40000, 'Walmart'), at(14000, 'Walmart Supercenter')]
  assert.deepEqual(show(rankNearby(fs, 'walm', { near })), ['Walmart Supercenter 14000', 'Walmart 26000', 'Walmart 40000'])
})

test('apostrophes, accents and hyphens do not matter', () => {
  assert.equal(show(rankNearby([at(9000, "Trader Joe's"), at(4000, 'Trader Joe’s')], 'trader joes', { near }))[0], 'Trader Joe’s 4000')
  assert.equal(show(rankNearby([at(9000, '7-Eleven'), at(4000, '7-Eleven')], '7 eleven', { near }))[0], '7-Eleven 4000')
})

test('the store at the other end of the trip is left out', () => {
  assert.deepEqual(show(rankNearby([at(0, 'CVS'), at(900, 'CVS'), at(5000, 'CVS')], 'cvs', { near, other: near })), ['CVS 900', 'CVS 5000'])
})

test('a store the rider is standing in is still offered', () => {
  const other: Place = { label: 'Far end', lat: near.lat! + 5000 / 111195, lon: near.lon, located: true }
  assert.deepEqual(show(rankNearby([at(5000, 'CVS'), at(900, 'CVS'), at(0, 'CVS')], 'cvs', { near, other })), ['CVS 0', 'CVS 900'])
})

test('only locations in the NYC area are used', () => {
  assert.equal(inServiceArea(near), true)
  assert.equal(inServiceArea({ label: 'Boston', lat: 42.36, lon: -71.06, located: true }), false)
  assert.equal(inServiceArea({ label: 'Not located', located: false }), false)
})

test('landmarks, hospitals, addresses and one-of-a-kind places keep their order', () => {
  for (const [q, fs] of [
    ['central park', [at(12000, 'Central Park', 'leisure:park'), at(1000, 'Central Park Deli'), at(2000, 'Central Park Deli')]],
    ['mount sinai', [at(12000, 'Mount Sinai West', 'amenity:hospital'), at(4000, 'Mount Sinai Doctors', 'amenity:clinic'), at(8000, 'Mount Sinai Doctors', 'amenity:clinic')]],
    ['100 main street', [at(14000, '', 'place:house'), at(9000, 'Main Street', 'highway:tertiary')]],
    ['cvs queens blvd', [at(9000, 'CVS'), at(4000, 'CVS')]],
    ['katz', [at(9000, "Katz's Delicatessen"), at(4000, 'Katz Dental')]],
  ] as [string, PhotonFeature[]][]) assert.deepEqual(rankNearby(fs, q, { near }), fs, q)
})

test('without a located other end, nothing changes', () => {
  const fs = [at(9000, 'CVS'), at(4000, 'CVS')]
  assert.equal(rankNearby(fs, 'cvs'), fs)
  assert.equal(rankNearby(fs, 'cvs', { near: { label: 'typed by hand', located: false } }), fs)
})

console.log(`${n} tests passed`)
