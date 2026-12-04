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

test('a kind of place ("dialysis") lists the closest first', () => {
  const fs = [
    at(23600, 'Dialysis Clinic Inc.', 'amenity:clinic'), at(6200, 'FMC Hoboken Dialysis Center', 'building:commercial'),
    at(6400, 'Ridgewood Dialysis Center', 'amenity:clinic'), at(2600, 'Astoria Dialysis Center', 'building:yes'),
    at(7200, 'The Brooklyn Hospital Center Myrtle Avenue Dialysis', 'healthcare:dialysis'),
  ]
  assert.deepEqual(show(rankNearby(fs, 'dialysis', { near })).map((s) => s.split(' ')[0]), ['Astoria', 'FMC', 'Ridgewood', 'The', 'Dialysis'])
  assert.equal(show(rankNearby(fs, 'dialysis cen', { near }))[0], 'Astoria Dialysis Center 2600')
})

test('a kind of place found by map category ("hospital", "pharmacy") lists the closest first, without signs', () => {
  const fs = [at(1100, 'Hospital for Special Surgery', 'amenity:hospital'), at(100, 'Hospitals On Roosevelt Island', 'information:board'), at(20000, 'Hospital Plaza', 'highway:residential'), at(800, 'Lenox Hill Hospital', 'amenity:hospital')]
  assert.deepEqual(show(rankNearby(fs, 'hospital', { near })), ['Lenox Hill Hospital 800', 'Hospital for Special Surgery 1100', 'Hospital Plaza 20000'])
  const rx = [at(3800, 'Pharmacy', 'amenity:pharmacy'), at(10500, 'Pharmacy', 'amenity:pharmacy'), at(1300, 'Pasteur Pharmacy', 'shop:chemist'), at(1310, 'Pasteur Pharmacy', 'amenity:pharmacy'), at(2500, 'Duane Reade', 'amenity:pharmacy')]
  assert.deepEqual(show(rankNearby(rx, 'pharmacy', { near })), ['Pasteur Pharmacy 1300', 'Duane Reade 2500', 'Pharmacy 3800', 'Pharmacy 10500'])
})

test('a kind of place named only in place names ("urgent care") lists the closest first', () => {
  const fs = [at(11400, 'Urgent Care', 'amenity:clinic'), at(2400, 'MedRite Urgent Care', 'amenity:doctors'), at(1300, 'UMD Urgent Care', 'healthcare:centre')]
  assert.deepEqual(show(rankNearby(fs, 'urgent care', { near })), ['UMD Urgent Care 1300', 'MedRite Urgent Care 2400', 'Urgent Care 11400'])
})

test('only locations in the NYC area are used', () => {
  assert.equal(inServiceArea(near), true)
  assert.equal(inServiceArea({ label: 'Boston', lat: 42.36, lon: -71.06, located: true }), false)
  assert.equal(inServiceArea({ label: 'Not located', located: false }), false)
})

test('landmarks, hospitals, addresses and one-of-a-kind places keep their order', () => {
  for (const [q, fs] of [
    ['central park', [at(12000, 'Central Park', 'leisure:park'), at(1000, 'Central Park Deli'), at(2000, 'Central Park Deli')]],
    ['central park', [at(3100, 'Central Park', 'leisure:park'), at(2100, 'Thompson Central Park New York', 'tourism:hotel'), at(2400, '220 Central Park South', 'building:apartments'), at(1900, 'Central Park Zoo', 'tourism:zoo')]],
    ['mount sinai', [at(12000, 'Mount Sinai West', 'amenity:hospital'), at(4000, 'Mount Sinai Doctors', 'amenity:clinic'), at(8000, 'Mount Sinai Doctors', 'amenity:clinic')]],
    ['mount sinai', [at(5500, 'Mount Sinai Morningside', 'amenity:hospital'), at(3600, 'The Mount Sinai Hospital', 'amenity:hospital'), at(3700, 'Icahn School of Medicine at Mount Sinai', 'building:hospital'), at(3000, 'Kravis Center at Mount Sinai', 'building:yes')]],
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
