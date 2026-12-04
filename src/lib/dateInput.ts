/**
 * Locale-independent English date/time entry helpers.
 * Storage stays ISO YYYY-MM-DD and 24-hour HH:mm. Incomplete or invalid typed text is kept as a
 * "?"-prefixed draft value so it stays editable, survives navigation and always fails validation.
 */

export const isLeap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0
export const daysInMonth = (y: number, m: number) => [31, isLeap(y) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1]

/** Strict ISO calendar date: real month/day for that year (no rollover such as Feb 30 → Mar 2). */
export function isRealIsoDate(s: string) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s)
  if (!m) return false
  const y = +m[1], mo = +m[2], d = +m[3]
  return y >= 1000 && mo >= 1 && mo <= 12 && d >= 1 && d <= daysInMonth(y, mo)
}

const pad = (n: number) => String(n).padStart(2, '0')
export const toIso = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`

/** Parses typed/pasted M/D/YYYY (also - or . separators) or ISO YYYY-MM-DD. Returns ISO or null. */
export function parseDateText(text: string): string | null {
  const t = text.trim()
  let y: number, m: number, d: number
  let r = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(t)
  if (r) { m = +r[1]; d = +r[2]; y = +r[3] }
  else if ((r = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(t))) { y = +r[1]; m = +r[2]; d = +r[3] }
  else return null
  const iso = toIso(y, m, d)
  return isRealIsoDate(iso) ? iso : null
}

export const formatDateText = (iso: string) => {
  if (!isRealIsoDate(iso)) return ''
  const [y, m, d] = iso.split('-')
  return `${m}/${d}/${y}`
}

/**
 * Adds the slashes while a date is typed: 1202 → 12/02/, 12022026 → 12/02/2026.
 * One-digit months and days get their zero: 1/ → 01/, and 5 → 05/ right away because phone number pads have no "/" key.
 * Deleting never puts a slash back. Pasted ISO dates and text with letters are left alone.
 */
export function addDateSlashes(text: string, prev = ''): string {
  if (prev.startsWith(text)) return text
  if (/[^\d\s/.-]/.test(text) || /^\s*\d{4}-/.test(text)) return text
  const size = [2, 2, 4]
  const biggestFirstDigit = [1, 3, 9]
  const parts = ['']
  for (const c of text.trim()) {
    const last = parts.length - 1
    const isDigit = c >= '0' && c <= '9'
    if (!isDigit) {
      if (!parts[last] || last === 2) continue // a slash typed right after an automatic one
      parts[last] = parts[last].padStart(2, '0')
      parts.push('')
    }
    else {
      if (parts[last].length === size[last]) {
        if (last === 2) break // anything after a four-digit year is ignored
        parts.push('')
      }
      const i = parts.length - 1
      parts[i] += !parts[i] && +c > biggestFirstDigit[i] ? `0${c}` : c
    }
  }
  const last = parts.length - 1
  if (last < 2 && parts[last].length === 2) parts.push('')
  return parts.join('/')
}

/** Value to store for typed date text: ISO when valid, '' when blank, otherwise an invalid "?" draft. */
export const dateValueFromText = (text: string) => (text.trim() ? parseDateText(text) ?? `?${text}` : '')
/** Text to show for a stored date value. */
export const dateTextFromValue = (v: string) => (v.startsWith('?') ? v.slice(1) : formatDateText(v))

export type Period = 'AM' | 'PM'

/** 12-hour h:mm (or bare hour) + AM/PM → 24-hour HH:mm. 12 AM = 00, 12 PM = 12. Minutes are never rounded. */
export function to24(text: string, period: Period | null): string | null {
  const r = /^\s*(\d{1,2})(?:[:.](\d{2}))?\s*$/.exec(text)
  if (!r || !period) return null
  const h = +r[1], m = r[2] === undefined ? 0 : +r[2]
  if (h < 1 || h > 12 || m > 59) return null
  const H = period === 'AM' ? (h === 12 ? 0 : h) : h === 12 ? 12 : h + 12
  return `${pad(H)}:${pad(m)}`
}

/** 24-hour HH:mm → { text: 'h:mm', period }. */
export function from24(v: string): { text: string; period: Period } | null {
  const r = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(v)
  if (!r) return null
  const H = +r[1]
  return { text: `${H % 12 || 12}:${r[2]}`, period: H < 12 ? 'AM' : 'PM' }
}

/** Pulls a trailing "am"/"pm" typed into the text box into the AM/PM choice. */
export function splitTypedPeriod(text: string): { text: string; period: Period | null } {
  const r = /^(.*?)\s*([ap])\.?\s*m?\.?\s*$/i.exec(text)
  if (r && /\d/.test(r[1])) return { text: r[1], period: r[2].toLowerCase() === 'a' ? 'AM' : 'PM' }
  return { text, period: null }
}

/** Value to store: HH:mm when complete, '' when the text is blank, otherwise "?text|period". */
export function timeValue(text: string, period: Period | null) {
  if (!text.trim()) return ''
  return to24(text, period) ?? `?${text}|${period ?? ''}`
}
export function timeDraft(v: string): { text: string; period: Period | null } {
  if (v.startsWith('?')) {
    const [text, p] = v.slice(1).split('|')
    return { text, period: p === 'AM' || p === 'PM' ? p : null }
  }
  return from24(v) ?? { text: '', period: null }
}
/** Validation message for a stored time value that is not a complete HH:mm, or null if it is fine/blank. */
export function timeProblem(v: string): string | null {
  if (!v || /^([01]\d|2[0-3]):[0-5]\d$/.test(v)) return null
  const { text, period } = timeDraft(v)
  const r = /^\s*(\d{1,2})(?:[:.](\d{2}))?\s*$/.exec(text)
  const shapeOk = !!r && +r[1] >= 1 && +r[1] <= 12 && (r[2] === undefined || +r[2] <= 59)
  if (!shapeOk) return 'Enter a time like 9:30.'
  if (!period) return 'Choose AM or PM.'
  return 'Enter a time like 9:30.'
}
