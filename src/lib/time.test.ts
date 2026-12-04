// Run: node src/lib/time.test.ts
import assert from 'node:assert/strict'
import { earliestTripMinute, isBookableTripTime, noticeMin, noticeText } from './time.ts'
import { pickupLeadMin, pickupPlan, samePickup, soonestPickup, timeAt } from './pickup.ts'
import { pairKey } from './routing.ts'

let n = 0
const test = (name: string, fn: () => void) => { fn(); n++; console.log('ok -', name) }
const at = (iso: string) => new Date(iso) // New York is UTC-5 in December

test('times less than 1 hour away cannot be booked', () => {
  const now = at('2026-12-02T10:00:00-05:00')
  assert.equal(earliestTripMinute('2026-12-02', now), 11 * 60)
  for (const t of ['09:00', '10:00', '10:30', '10:59']) assert.equal(isBookableTripTime('2026-12-02', t, now), false, t)
  for (const t of ['11:00', '11:01', '23:59']) assert.equal(isBookableTripTime('2026-12-02', t, now), true, t)
})

test('arrive-by times need 2 hours; pickup times need 1 hour', () => {
  const now = at('2026-12-02T10:00:00-05:00')
  assert.equal(noticeMin('arrive'), 120)
  assert.equal(noticeMin('depart'), 60)
  assert.equal(earliestTripMinute('2026-12-02', now, noticeMin('arrive')), 12 * 60)
  for (const t of ['11:00', '11:59']) assert.equal(isBookableTripTime('2026-12-02', t, now, noticeMin('arrive')), false, t)
  for (const t of ['12:00', '18:00']) assert.equal(isBookableTripTime('2026-12-02', t, now, noticeMin('arrive')), true, t)
  assert.equal(isBookableTripTime('2026-12-02', '11:00', now, noticeMin('depart')), true)
  assert.deepEqual([noticeText(60), noticeText(120), noticeText(90)], ['1 hour', '2 hours', '90 minutes'])
})

test('the 2 hours for arrive-by carry past midnight', () => {
  const now = at('2026-12-02T22:30:00-05:00')
  assert.equal(earliestTripMinute('2026-12-02', now, noticeMin('arrive')), 1440, 'nothing left today')
  assert.equal(earliestTripMinute('2026-12-03', now, noticeMin('arrive')), 30)
  assert.equal(earliestTripMinute('2026-12-02', now, noticeMin('depart')), 23 * 60 + 30)
})

test('seconds round up, so the notice is never under 60 minutes', () => {
  assert.equal(earliestTripMinute('2026-12-02', at('2026-12-02T10:00:01-05:00')), 11 * 60 + 1)
})

test('the hour carries past midnight', () => {
  const now = at('2026-12-02T23:30:00-05:00')
  assert.equal(earliestTripMinute('2026-12-02', now), 1440, 'nothing left today')
  assert.equal(earliestTripMinute('2026-12-03', now), 30)
  assert.equal(isBookableTripTime('2026-12-03', '00:15', now), false)
  assert.equal(isBookableTripTime('2026-12-03', '00:30', now), true)
  assert.equal(earliestTripMinute('2026-12-04', now), 0)
})

test('later dates are open all day; past and invalid dates are not', () => {
  const now = at('2026-12-02T10:00:00-05:00')
  assert.equal(earliestTripMinute('2026-12-03', now), 0)
  assert.equal(earliestTripMinute('2026-12-01', now), null)
  assert.equal(earliestTripMinute('2027-02-30', now), null)
  assert.equal(isBookableTripTime('2026-12-03', '', now), false)
})

const a = { label: 'A', lat: 40.76, lon: -73.95, located: true }
const b = { label: 'B', lat: 40.77, lon: -73.96, located: true }
const route = (key: string, min: number) => ({ key, distanceM: 1, durationS: min * 60, coords: [], fetchedAt: 0 })

const ride = { origin: a, dest: b, route: route(pairKey(a, b)!, 15), date: '2026-12-03', time: '00:50', timeMode: 'arrive' as const, originText: 'A', destText: 'B' }

test('trip length: 15 driving + 20 shared + 10 pickup window; 30-minute drive assumed without a matching route', () => {
  assert.equal(pickupLeadMin(ride), 45)
  assert.equal(pickupLeadMin({ ...ride, route: null }), 60)
  assert.equal(pickupLeadMin({ ...ride, route: route('other', 5) }), 60)
})

test('soonest pickup is 1 hour away on a 5-minute step, past midnight too', () => {
  assert.equal(soonestPickup(at('2026-12-02T10:00:00-05:00')), '2026-12-02T11:00')
  assert.equal(soonestPickup(at('2026-12-02T23:33:10-05:00')), '2026-12-03T00:35')
})

test('a close arrive-by time can be chosen; pickup waits until 1 hour away and the ride is late', () => {
  const now = at('2026-12-02T23:33:00-05:00')
  assert.equal(isBookableTripTime('2026-12-03', '00:35', now), true)
  const plan = pickupPlan({ ...ride, time: '00:35' }, soonestPickup(now))
  assert.deepEqual(plan, { pickup: 0, arrival: 45, late: true })
  assert.equal(timeAt({ ...ride, time: '00:35' }, plan.arrival), '1:20 AM')
  assert.deepEqual(pickupPlan({ ...ride, time: '01:20' }, soonestPickup(now)), { pickup: -45, arrival: 0, late: false })
  assert.deepEqual(pickupPlan(ride), { pickup: -45, arrival: 0, late: false }, 'older bookings are unchanged')
  assert.deepEqual(pickupPlan({ ...ride, timeMode: 'depart' }, soonestPickup(now)), { pickup: 0, arrival: 45, late: false })
})

test('editing notes keeps the pickup; a new time or address does not', () => {
  assert.equal(samePickup(ride, { ...ride }), true)
  assert.equal(samePickup(ride, { ...ride, time: '01:00' }), false)
  assert.equal(samePickup(ride, { ...ride, destText: 'C' }), false)
  assert.equal(samePickup({ ...ride, timeMode: 'depart' }, { ...ride, timeMode: 'depart', destText: 'C' }), true)
})

console.log(`\n${n} tests passed`)
