import { isRealIsoDate } from './dateInput.ts'

export const NY_TZ = 'America/New_York'

const partsFmt = new Intl.DateTimeFormat('en-CA', {
  timeZone: NY_TZ,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

/** Current date (YYYY-MM-DD), time (HH:MM) and hour in New York. */
export function nyNow(now = new Date()) {
  const p: Record<string, string> = {}
  for (const x of partsFmt.formatToParts(now)) p[x.type] = x.value
  const hour = Number(p.hour) % 24
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${String(hour).padStart(2, '0')}:${p.minute}`, hour }
}

// Strict real calendar date (Date.parse would roll Feb 30 over to Mar 2).
const validDate = (d: string) => isRealIsoDate(d)
export const validTime = (t: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t)
export { validDate }

/** Calendar date formatted without shifting across time zones. */
export function formatDate(d: string, opts: Intl.DateTimeFormatOptions = { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }) {
  if (!validDate(d)) return d
  return new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { ...opts, timeZone: 'UTC' })
}

export function formatTime(t: string) {
  if (!validTime(t)) return t
  const [h, m] = t.split(':').map(Number)
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`
}

export function isPastTrip(date: string, time: string) {
  const n = nyNow()
  return date < n.date || (date === n.date && time <= n.time)
}

export function greeting(name: string) {
  const h = nyNow().hour
  const part = h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'
  return name.trim() ? `${part}, ${name.trim()}` : part
}

export const todayLong = () => formatDate(nyNow().date, { weekday: 'long', month: 'long', day: 'numeric' })

/** Chosen times must be at least this many minutes away. */
export const MIN_NOTICE_MIN = 60

/**
 * First bookable minute of `date` in New York: at least MIN_NOTICE_MIN from now, rounded up to a whole minute.
 * 1440 means no times remain that day. Late at night the notice also rules out the first minutes of tomorrow.
 */
export function earliestTripMinute(date: string, now = new Date()): number | null {
  if (!validDate(date) || date < nyNow(now).date) return null
  const first = nyNow(new Date(Math.ceil(now.getTime() / 60_000 + MIN_NOTICE_MIN) * 60_000))
  if (date > first.date) return 0
  if (date < first.date) return 1440
  const [hour, minute] = first.time.split(':').map(Number)
  return hour * 60 + minute
}

/** True when a ride at this New York date and time gives enough notice to book. */
export function isBookableTripTime(date: string, time: string, now = new Date()) {
  const first = earliestTripMinute(date, now)
  if (first === null || !validTime(time)) return false
  const [hour, minute] = time.split(':').map(Number)
  return hour * 60 + minute >= first
}
