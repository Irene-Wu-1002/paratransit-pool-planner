// Run: node src/lib/dateInput.test.ts
import assert from 'node:assert/strict'
import { addDateSlashes, isRealIsoDate, parseDateText, formatDateText, dateValueFromText, dateTextFromValue, to24, from24, timeValue, timeDraft, timeProblem, splitTypedPeriod } from './dateInput.ts'
import { validDate, validTime } from './time.ts'

let n = 0
const test = (name: string, fn: () => void) => { fn(); n++; console.log('ok -', name) }

test('typed MM/DD/YYYY (and M/D, -, ., pasted ISO) → ISO storage', () => {
  assert.equal(parseDateText('11/14/2026'), '2026-11-14')
  assert.equal(parseDateText('1/5/2027'), '2027-01-05')
  assert.equal(parseDateText(' 01-05-2027 '), '2027-01-05')
  assert.equal(parseDateText('01.05.2027'), '2027-01-05')
  assert.equal(parseDateText('2027-01-05'), '2027-01-05')
  assert.equal(formatDateText('2027-01-05'), '01/05/2027')
})

test('impossible dates rejected without rollover', () => {
  for (const s of ['02/30/2027', '04/31/2027', '13/01/2027', '00/10/2027', '12/32/2027', '02/29/2027', '2/29/1900']) assert.equal(parseDateText(s), null, s)
  assert.equal(isRealIsoDate('2027-02-30'), false)
  assert.equal(validDate('2027-02-30'), false, 'validDate no longer uses permissive Date.parse')
  assert.equal(validDate('2027-02-28'), true)
})

test('leap days', () => {
  assert.equal(parseDateText('02/29/2028'), '2028-02-29')
  assert.equal(parseDateText('02/29/2000'), '2000-02-29')
  assert.equal(parseDateText('02/29/2100'), null)
})

test('blank and partial date input stay editable and never reuse a prior valid date', () => {
  assert.equal(dateValueFromText(''), '')
  assert.equal(dateValueFromText('   '), '')
  const partial = dateValueFromText('11/1')
  assert.equal(partial, '?11/1')
  assert.equal(validDate(partial), false)
  assert.equal(dateTextFromValue(partial), '11/1', 'restored after navigation')
  assert.equal(dateTextFromValue('2026-11-14'), '11/14/2026', 'existing saved ISO shown in English format')
  assert.equal(dateValueFromText('02/30/2027'), '?02/30/2027')
})

/** Types (or backspaces, "<") one key at a time, as the date field sees it. */
const typeDate = (keys: string, start = '') => [...keys].reduce((t, k) => addDateSlashes(k === '<' ? t.slice(0, -1) : t + k, t), start)

test('slashes are added while a date is typed', () => {
  assert.equal(typeDate('12'), '12/')
  assert.equal(typeDate('1202'), '12/02/')
  assert.equal(typeDate('12022026'), '12/02/2026')
  assert.equal(typeDate('120220269'), '12/02/2026', 'extra digits are ignored')
  for (const s of ['12/02/2026', '12-02-2026', '12.02.2026']) assert.equal(typeDate(s), '12/02/2026', s)
  assert.equal(typeDate('1/5/2027'), '01/05/2027')
  assert.equal(typeDate('552027'), '05/05/2027', 'one-digit month and day work without a "/" key')
  assert.equal(typeDate('5/5/2027'), '05/05/2027')
})

test('every slash can be deleted and typing can continue', () => {
  assert.equal(typeDate('1202<'), '12/02')
  assert.equal(typeDate('1202<<'), '12/0')
  assert.equal(typeDate('1202<<<<<<'), '')
  assert.equal(typeDate('12<02'), '12/02/')
  assert.equal(typeDate('1202<<32026'), '12/03/2026')
})

test('pasted dates: digits get slashes; ISO and words are left alone', () => {
  assert.equal(addDateSlashes('12022026'), '12/02/2026')
  assert.equal(addDateSlashes('2027-01-05'), '2027-01-05')
  assert.equal(addDateSlashes('Dec 2, 2026'), 'Dec 2, 2026')
})

test('12 AM / 12 PM and minute precision', () => {
  assert.equal(to24('12:00', 'AM'), '00:00')
  assert.equal(to24('12:30', 'AM'), '00:30')
  assert.equal(to24('12:00', 'PM'), '12:00')
  assert.equal(to24('12:45', 'PM'), '12:45')
  assert.equal(to24('1:07', 'PM'), '13:07')
  assert.equal(to24('09:59', 'AM'), '09:59')
  assert.equal(to24('11:59', 'PM'), '23:59')
  assert.equal(to24('9', 'AM'), '09:00')
  for (const bad of ['13:00', '0:30', '9:60', '9:5', 'abc']) assert.equal(to24(bad, 'AM'), null, bad)
})

test('existing saved 24-hour values load into 12-hour fields', () => {
  assert.deepEqual(from24('00:00'), { text: '12:00', period: 'AM' })
  assert.deepEqual(from24('12:00'), { text: '12:00', period: 'PM' })
  assert.deepEqual(from24('10:15'), { text: '10:15', period: 'AM' })
  assert.deepEqual(from24('23:05'), { text: '11:05', period: 'PM' })
  assert.deepEqual(timeDraft('10:30'), { text: '10:30', period: 'AM' })
})

test('empty optional time stays empty; AM/PM on an empty field invents nothing', () => {
  assert.equal(timeValue('', 'AM'), '')
  assert.equal(timeValue('  ', 'PM'), '')
  assert.equal(timeProblem(''), null)
})

test('missing AM/PM or bad shape is an invalid draft with a clear message', () => {
  const v = timeValue('9:30', null)
  assert.equal(v, '?9:30|')
  assert.equal(validTime(v), false)
  assert.equal(timeProblem(v), 'Choose AM or PM.')
  assert.deepEqual(timeDraft(v), { text: '9:30', period: null })
  assert.equal(timeProblem(timeValue('25:00', 'PM')), 'Enter a time like 9:30.')
  assert.equal(timeValue('09:30', null).startsWith('?'), true, '"09:30" without AM/PM is not silently treated as 24-hour')
})

test('typed "am"/"pm" suffix becomes the AM/PM choice', () => {
  assert.deepEqual(splitTypedPeriod('9:30 pm'), { text: '9:30', period: 'PM' })
  assert.deepEqual(splitTypedPeriod('10a'), { text: '10', period: 'AM' })
  assert.deepEqual(splitTypedPeriod('9:30'), { text: '9:30', period: null })
})

test('appointment-vs-arrive-by comparison still works on stored 24-hour strings', () => {
  assert.ok(to24('9:30', 'AM')! < to24('10:00', 'AM')!)
  assert.ok(to24('12:15', 'PM')! > to24('11:45', 'AM')!)
})

console.log(`\n${n} tests passed`)
