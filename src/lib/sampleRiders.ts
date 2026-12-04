import type { Mobility, TimeMode } from './types'

export interface SampleStop {
  /** Shown to the rider instead of an address, so other riders' exact stops stay private. */
  area: string
  lat: number
  lon: number
}

/** A made-up ride request, repeated every day. Places are real; the people are not. */
export interface SampleRider {
  id: string
  from: SampleStop
  to: SampleStop
  timeMode: TimeMode
  /** HH:mm, New York time. */
  time: string
  mobility: Mobility
  companions: number
}

const coler = { area: 'north Roosevelt Island', lat: 40.7704, lon: -73.94213 }
const riverwalk = { area: 'south Roosevelt Island', lat: 40.75797, lon: -73.95433 }
const queensbridge = { area: 'Queensbridge', lat: 40.75578, lon: -73.94418 }
const ravenswood = { area: 'Ravenswood', lat: 40.76152, lon: -73.93346 }
const astoria = { area: 'Astoria', lat: 40.77355, lon: -73.935 }
const steinway = { area: 'Steinway Street', lat: 40.75751, lon: -73.92018 }
const hss = { area: 'East 70th Street', lat: 40.76516, lon: -73.95269 }
const cornell = { area: 'East 68th Street', lat: 40.7647, lon: -73.954 }
const sloan = { area: 'York Avenue', lat: 40.76444, lon: -73.95695 }
const lenox = { area: 'East 77th Street', lat: 40.77364, lon: -73.96086 }
const isaacs = { area: 'East 93rd Street', lat: 40.78177, lon: -73.94507 }
const sinai = { area: 'East 100th Street', lat: 40.78996, lon: -73.95323 }
const tisch = { area: 'East 33rd Street', lat: 40.7423, lon: -73.97357 }
const bellevue = { area: 'East 27th Street', lat: 40.73895, lon: -73.9752 }
const midtown = { area: 'East 42nd Street', lat: 40.75269, lon: -73.97725 }
const downtownBk = { area: 'Downtown Brooklyn', lat: 40.69277, lon: -73.9903 }
const parkSlope = { area: 'Park Slope', lat: 40.66784, lon: -73.97914 }
const boroughPark = { area: 'Borough Park', lat: 40.63942, lon: -73.99811 }
const redHook = { area: 'Red Hook', lat: 40.67662, lon: -74.0097 }
const redHookPark = { area: 'Red Hook Park', lat: 40.67244, lon: -74.00423 }
const imlay = { area: 'Imlay Street, Red Hook', lat: 40.68109, lon: -74.00999 }
const columbiaSt = { area: 'Columbia Street', lat: 40.68533, lon: -74.00283 }
const pier6 = { area: 'Furman Street', lat: 40.69485, lon: -74.00055 }
const dumbo = { area: 'DUMBO', lat: 40.70304, lon: -73.991 }
const jayStreet = { area: 'Jay Street, DUMBO', lat: 40.7028, lon: -73.98715 }
const fultonFerry = { area: 'Fulton Ferry', lat: 40.70307, lon: -73.99395 }

const ride = (id: string, from: SampleStop, to: SampleStop, timeMode: TimeMode, time: string, mobility: Mobility = 'none', companions = 0): SampleRider =>
  ({ id, from, to, timeMode, time, mobility, companions })

/** Booked rides keep the riders they were matched with, so this list can change freely. */
export const SAMPLE_RIDERS: SampleRider[] = [
  // Morning appointments
  ride('m1', coler, hss, 'arrive', '09:00', 'wheelchair'),
  ride('m2', queensbridge, sloan, 'arrive', '09:10', 'walker'),
  ride('m3', astoria, cornell, 'arrive', '09:20', 'none', 1),
  ride('m4', riverwalk, tisch, 'arrive', '09:30', 'wheelchair'),
  ride('m5', isaacs, sinai, 'arrive', '09:30', 'walker'),
  ride('m6', steinway, lenox, 'arrive', '10:00'),
  ride('m7', coler, bellevue, 'arrive', '10:15', 'wheelchair', 1),
  ride('m8', downtownBk, boroughPark, 'arrive', '10:00'),
  ride('m9', parkSlope, boroughPark, 'arrive', '10:00', 'walker'),
  // Midday
  ride('d1', cornell, riverwalk, 'depart', '11:30', 'walker'),
  ride('d2', hss, queensbridge, 'depart', '11:35', 'wheelchair'),
  ride('d3', ravenswood, tisch, 'arrive', '13:00'),
  ride('d4', riverwalk, midtown, 'arrive', '13:00', 'walker'),
  ride('d5', boroughPark, downtownBk, 'depart', '13:00'),
  // Afternoon trips home
  ride('a1', sinai, coler, 'depart', '15:00', 'wheelchair'),
  ride('a2', lenox, astoria, 'depart', '15:05'),
  ride('a3', tisch, riverwalk, 'depart', '15:30', 'walker'),
  ride('a4', bellevue, steinway, 'depart', '16:30', 'none', 1),
  ride('a5', midtown, queensbridge, 'depart', '16:35'),
  ...waterfront(),
]

/**
 * Brooklyn waterfront. Red Hook has no subway, so rides to DUMBO are common: one heads north every 20 minutes and
 * one heads south every 45 minutes, 8 AM to about 6:30 PM. Times alternate between arrive-by and pick-up-at.
 */
function waterfront() {
  const south = [redHook, redHookPark, imlay, columbiaSt]
  const north = [dumbo, fultonFerry, jayStreet, pier6, dumbo]
  const needs: [Mobility, number][] = [['none', 0], ['walker', 0], ['none', 1], ['wheelchair', 0], ['none', 0], ['walker', 1]]
  const at = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
  const rides: SampleRider[] = []
  for (let i = 0; i < 33; i++) rides.push(ride(`wn${i}`, south[i % 4], north[i % 5], i % 2 ? 'depart' : 'arrive', at(480 + 20 * i), ...needs[i % 6]))
  // Southbound rides start at Furman Street at most, so they still pass the length of the waterfront.
  for (let i = 0; i < 15; i++) rides.push(ride(`ws${i}`, north[i % 4], south[(i + 1) % 3], i % 2 ? 'arrive' : 'depart', at(480 + 45 * i), ...needs[(i + 3) % 6]))
  return rides
}
