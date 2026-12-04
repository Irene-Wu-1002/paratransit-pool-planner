// Run: node src/lib/serviceArea.test.ts   (no network)
import assert from 'node:assert/strict'
import { inServiceArea, knownOutside } from './serviceArea.ts'

let n = 0
const test = (name: string, fn: () => void) => { fn(); n++; console.log('ok -', name) }
const at = (lat: number, lon: number) => ({ label: '', lat, lon, located: true })

test('every borough is served, including islands and piers', () => {
  for (const [name, lat, lon] of [
    ['Cornell Tech, Roosevelt Island', 40.7557, -73.9561], ['Chelsea Piers', 40.7465, -74.009], ['Intrepid, pier 86', 40.7645, -74.0003],
    ['JFK', 40.6413, -73.7781], ['Far Rockaway', 40.605, -73.755], ['City Island', 40.8468, -73.7865],
    ['Tottenville', 40.5127, -74.2468], ['Riverdale', 40.9006, -73.912], ['Glen Oaks', 40.747, -73.712],
  ] as const) assert.equal(inServiceArea(at(lat, lon)), true, name)
})

test('Nassau and Westchester are served within 3/4 mile of the city line', () => {
  for (const [name, lat, lon] of [['Belmont Park, Elmont', 40.714, -73.723], ['Lake Success', 40.7706, -73.7179], ['Yonkers at the Bronx line', 40.915, -73.89], ['Pelham Manor', 40.895, -73.807]] as const) {
    assert.equal(inServiceArea(at(lat, lon)), true, name)
  }
  for (const [name, lat, lon] of [['Valley Stream', 40.6643, -73.7085], ['Great Neck Plaza', 40.7868, -73.7265], ['Downtown Yonkers', 40.9312, -73.8987], ['Mineola', 40.7493, -73.6407]] as const) {
    assert.equal(inServiceArea(at(lat, lon)), false, name)
  }
})

test('New Jersey is not served, even right across the river', () => {
  for (const [name, lat, lon] of [['Hoboken', 40.744, -74.0324], ['Edgewater', 40.827, -73.9757], ['Bayonne', 40.6687, -74.1143], ['Fort Lee', 40.8509, -73.9701]] as const) {
    assert.equal(inServiceArea(at(lat, lon)), false, name)
  }
})

test('unlocated addresses are outside only when they say New Jersey', () => {
  assert.equal(knownOutside({ label: '1600 Clinton Street, Hoboken, NJ', located: false }), true)
  assert.equal(knownOutside({ label: 'FMC Hoboken Dialysis Center, 1600 Clinton Street, Hoboken, NJ 07087', located: false }), true)
  assert.equal(knownOutside({ label: '12 Main St, Flushing, NY', located: false }), false)
  assert.equal(knownOutside({ label: 'my sister’s place', located: false }), false)
  assert.equal(knownOutside(at(40.744, -74.0324)), true)
})

console.log(`${n} tests passed`)
