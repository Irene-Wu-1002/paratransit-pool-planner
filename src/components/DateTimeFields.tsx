import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { CalendarDays, ChevronLeft, ChevronRight, Clock, X } from 'lucide-react'
import { addDateSlashes, dateTextFromValue, dateValueFromText, formatDateText, from24, isRealIsoDate, parseDateText, toIso, type Period } from '../lib/dateInput'
import { cx, inputCls } from './ui'
import { soonestPickup, wallMinutes } from '../lib/pickup'
import { PICKUP_NOTICE_MIN, earliestTripMinute, formatDate, formatTime, isBookableTripTime, noticeText, nyNow } from '../lib/time'

const WEEKDAYS: [string, string][] = [['Sun', 'Sunday'], ['Mon', 'Monday'], ['Tue', 'Tuesday'], ['Wed', 'Wednesday'], ['Thu', 'Thursday'], ['Fri', 'Friday'], ['Sat', 'Saturday']]
const utc = (iso: string) => { const [y, m, d] = iso.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)) }
const isoOf = (dt: Date) => toIso(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate())
const addDays = (iso: string, n: number) => { const dt = utc(iso); dt.setUTCDate(dt.getUTCDate() + n); return isoOf(dt) }
function addMonths(iso: string, n: number) {
  const [y, m, d] = iso.split('-').map(Number)
  const t = new Date(Date.UTC(y, m - 1 + n, 1))
  const last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate()
  return toIso(t.getUTCFullYear(), t.getUTCMonth() + 1, Math.min(d, last))
}
const longDay = (iso: string) => utc(iso).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
const monthTitle = (iso: string) => utc(iso).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' })

/**
 * English date entry: editable MM/DD/YYYY text plus an app-rendered calendar (never the browser's native picker).
 * Stores ISO YYYY-MM-DD; invalid or partial text is kept as a "?" draft so it stays editable and fails validation.
 */
export function DateField({ id, value, onChange, min, today, describedBy, invalid, inputRef, label }: {
  id: string
  value: string
  onChange: (v: string) => void
  /** Earliest selectable ISO date in the calendar. */
  min?: string
  /** "Today" in the trip's time zone (ISO). */
  today: string
  describedBy?: string
  invalid?: boolean
  inputRef?: (el: HTMLInputElement | null) => void
  label: string
}) {
  const [text, setText] = useState(() => dateTextFromValue(value))
  const emitted = useRef(value)
  const opener = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  useEffect(() => {
    if (value !== emitted.current) { emitted.current = value; setText(dateTextFromValue(value)) }
  }, [value])
  const emit = (v: string) => { emitted.current = v; onChange(v) }

  return (
    <>
      <div className="flex min-w-0 gap-2">
        <input
          ref={inputRef}
          id={id}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          spellCheck={false}
          placeholder="MM/DD/YYYY"
          value={text}
          aria-describedby={describedBy}
          aria-invalid={invalid || undefined}
          onChange={(e) => {
            const el = e.target
            // Only while typing at the end: reformatting a fix in the middle would make the cursor jump.
            const next = el.selectionStart === el.value.length ? addDateSlashes(el.value, text) : el.value
            setText(next)
            emit(dateValueFromText(next))
          }}
          onBlur={() => { const iso = parseDateText(text); if (iso) setText(formatDateText(iso)) }}
          className={cx(inputCls(invalid ? 'x' : undefined), 'min-w-0 flex-1')}
        />
        <button
          ref={opener}
          type="button"
          aria-haspopup="dialog"
          aria-label={`Choose ${label.toLowerCase()} from calendar`}
          onClick={() => setOpen(true)}
          className="grid size-14 shrink-0 place-items-center rounded-2xl border border-line-strong bg-white text-brand hover:bg-tint"
        >
          <CalendarDays aria-hidden className="size-6" />
        </button>
      </div>
      {open && (
        <CalendarDialog
          title={`Choose ${label.toLowerCase()}`}
          value={isRealIsoDate(value) ? value : null}
          min={min}
          today={today}
          onSelect={(iso) => { emit(iso); setText(formatDateText(iso)) }}
          onClose={() => { setOpen(false); requestAnimationFrame(() => opener.current?.focus()) }}
        />
      )}
    </>
  )
}

function CalendarDialog({ title, value, min, today, onSelect, onClose }: {
  title: string
  value: string | null
  min?: string
  today: string
  onSelect: (iso: string) => void
  onClose: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const grid = useRef<HTMLDivElement>(null)
  const [focusDay, setFocusDay] = useState(() => value ?? (min && today < min ? min : today))
  const moved = useRef(false)

  useEffect(() => {
    const d = ref.current
    if (d && !d.open) d.showModal()
    return () => { if (d?.open) d.close() }
  }, [])
  // Keep keyboard focus on the active day whenever it changes (and on open).
  useEffect(() => {
    grid.current?.querySelector<HTMLButtonElement>(`[data-iso="${focusDay}"]`)?.focus()
  }, [focusDay])

  const [y, m] = focusDay.split('-').map(Number)
  const first = toIso(y, m, 1)
  const lead = utc(first).getUTCDay()
  const count = new Date(Date.UTC(y, m, 0)).getUTCDate()
  const cells: (string | null)[] = [...Array(lead).fill(null), ...Array.from({ length: count }, (_, i) => toIso(y, m, i + 1))]
  while (cells.length % 7) cells.push(null)
  const weeks = Array.from({ length: cells.length / 7 }, (_, i) => cells.slice(i * 7, i * 7 + 7))
  const disabled = (iso: string) => !!min && iso < min

  const choose = (iso: string) => { if (disabled(iso)) return; onSelect(iso); onClose() }
  const onKey = (e: KeyboardEvent<HTMLButtonElement>, iso: string) => {
    const dow = utc(iso).getUTCDay()
    const map: Record<string, () => string> = {
      ArrowLeft: () => addDays(iso, -1),
      ArrowRight: () => addDays(iso, 1),
      ArrowUp: () => addDays(iso, -7),
      ArrowDown: () => addDays(iso, 7),
      Home: () => addDays(iso, -dow),
      End: () => addDays(iso, 6 - dow),
      PageUp: () => addMonths(iso, e.shiftKey ? -12 : -1),
      PageDown: () => addMonths(iso, e.shiftKey ? 12 : 1),
    }
    const fn = map[e.key]
    if (fn) { e.preventDefault(); moved.current = true; setFocusDay(fn()) }
  }

  return (
    <dialog
      ref={ref}
      lang="en"
      aria-labelledby="cal-title"
      onCancel={(e) => { e.preventDefault(); onClose() }}
      onClick={(e) => { if (e.target === ref.current) onClose() }}
      className="m-auto w-[min(94vw,24rem)] rounded-3xl border border-line bg-white p-0 text-ink shadow-2xl backdrop:bg-black/50 max-sm:mb-0 max-sm:w-full max-sm:max-w-none max-sm:rounded-b-none"
    >
      <div className="p-4 sm:p-5">
        <div className="flex items-center justify-between gap-2">
          <h2 id="cal-title" className="m-0 text-[1.1875rem] font-bold">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Close calendar" className="grid size-12 shrink-0 place-items-center rounded-xl text-ink-2 hover:bg-tint">
            <X aria-hidden className="size-5" />
          </button>
        </div>
        <div className="mt-2 flex items-center justify-between gap-2">
          <button type="button" aria-label="Previous month" onClick={() => setFocusDay(addMonths(focusDay, -1))} className="grid size-12 shrink-0 place-items-center rounded-xl text-brand-dark hover:bg-tint">
            <ChevronLeft aria-hidden className="size-6" />
          </button>
          <p aria-live="polite" className="m-0 text-center text-[1.0625rem] font-bold">{monthTitle(first)}</p>
          <button type="button" aria-label="Next month" onClick={() => setFocusDay(addMonths(focusDay, 1))} className="grid size-12 shrink-0 place-items-center rounded-xl text-brand-dark hover:bg-tint">
            <ChevronRight aria-hidden className="size-6" />
          </button>
        </div>
        <div ref={grid} role="grid" aria-label={monthTitle(first)} className="mt-2">
          <div role="row" className="grid grid-cols-7">
            {WEEKDAYS.map(([s, l]) => (
              <span key={s} role="columnheader" aria-label={l} className="py-1 text-center text-[0.8125rem] font-bold text-ink-2">{s}</span>
            ))}
          </div>
          {weeks.map((w, i) => (
            <div key={i} role="row" className="grid grid-cols-7 gap-0.5">
              {w.map((iso, j) =>
                iso ? (
                  <span key={iso} role="gridcell" aria-selected={iso === value}>
                    <button
                      type="button"
                      data-iso={iso}
                      tabIndex={iso === focusDay ? 0 : -1}
                      aria-label={`${longDay(iso)}${iso === today ? ', today' : ''}`}
                      aria-current={iso === today ? 'date' : undefined}
                      aria-disabled={disabled(iso) || undefined}
                      onClick={() => choose(iso)}
                      onKeyDown={(e) => onKey(e, iso)}
                      className={cx(
                        'grid h-11 w-full place-items-center rounded-xl text-[1rem] font-semibold tabular-nums',
                        iso === value ? 'bg-brand text-white' : disabled(iso) ? 'cursor-not-allowed text-[#A6ACB3] line-through decoration-1' : 'hover:bg-tint',
                        iso === today && iso !== value && 'ring-2 ring-inset ring-brand/50',
                      )}
                    >
                      {Number(iso.slice(8))}
                    </button>
                  </span>
                ) : <span key={`b${j}`} role="gridcell" aria-hidden />,
              )}
            </div>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap justify-between gap-2 border-t border-line pt-3">
          <button type="button" onClick={() => choose(today)} className="min-h-12 rounded-xl px-4 font-bold text-brand-dark hover:bg-tint">Today</button>
          <div className="flex gap-2">
            <button type="button" onClick={() => { onSelect(''); onClose() }} className="min-h-12 rounded-xl px-4 font-bold text-ink-2 hover:bg-tint">Clear</button>
            <button type="button" onClick={onClose} className="min-h-12 rounded-xl px-4 font-bold text-ink hover:bg-tint">Close</button>
          </div>
        </div>
      </div>
    </dialog>
  )
}

const ONE_TO_ELEVEN = Array.from({ length: 11 }, (_, i) => String(i + 1))
/** In clock order: 0 is midnight (12 AM), and 12 is noon. */
const HOURS: Record<Period, string[]> = { AM: ['0', ...ONE_TO_ELEVEN], PM: ['12', ...ONE_TO_ELEVEN] }
const MINUTES = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, '0'))
const PERIODS: Period[] = ['AM', 'PM']
/** Minutes after midnight → 24-hour HH:mm. */
const clock = (min: number) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`
const reducedMotion = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

interface WheelApi { getIndex: () => number }

/**
 * One snap-to-center scrolling wheel (spinbutton semantics). Native touch/trackpad scrolling, mouse drag, tapping a
 * row and keyboard arrows all move it. Scroll position is set only on mount and on explicit moves, never by render.
 */
function Wheel({ label, items, initial, onIndex, apiRef, autoFocus }: {
  label: string
  items: string[]
  initial: number
  onIndex: (i: number) => void
  apiRef: { current: WheelApi | null }
  autoFocus?: boolean
}) {
  const el = useRef<HTMLDivElement>(null)
  const [index, setIndex] = useState(initial)
  const reported = useRef(initial)
  const target = useRef<number | null>(null) // destination of an in-progress programmatic scroll
  const drag = useRef<{ y: number; top: number; moved: boolean } | null>(null)
  const last = items.length - 1
  const rowH = () => el.current?.querySelector<HTMLElement>('[data-row]')?.offsetHeight || 44
  const clamp = (i: number) => Math.max(0, Math.min(last, i))
  const centered = () => (el.current ? clamp(Math.round(el.current.scrollTop / rowH())) : reported.current)
  const report = (i: number) => { if (i !== reported.current) { reported.current = i; setIndex(i); onIndex(i) } }

  apiRef.current = { getIndex: () => target.current ?? centered() }
  useEffect(() => {
    if (el.current) el.current.scrollTop = initial * rowH()
    if (autoFocus) el.current?.focus({ preventScroll: true })
  }, [])

  const moveTo = (i: number) => {
    const n = clamp(i)
    target.current = n
    report(n)
    el.current?.scrollTo({ top: n * rowH(), behavior: reducedMotion() ? 'auto' : 'smooth' })
  }
  const onScroll = () => {
    if (!el.current) return
    if (target.current !== null) {
      if (Math.abs(el.current.scrollTop - target.current * rowH()) < 2) target.current = null
      return
    }
    report(centered())
  }
  const userTakesOver = () => { target.current = null }

  return (
    <div className="group relative min-w-0" style={{ height: 'calc(var(--row) * 5)' }}>
      {/* Keyboard focus shows here: a ring around the whole wheel gets cut off by the fade. */}
      <div aria-hidden className="pointer-events-none group-has-[:focus-visible]:border-brand group-has-[:focus-visible]:ring-2 group-has-[:focus-visible]:ring-brand absolute inset-x-1 rounded-xl border border-brand/40 bg-tint" style={{ top: 'calc(var(--row) * 2)', height: 'var(--row)' }} />
      <div
        ref={el}
        role="spinbutton"
        tabIndex={0}
        aria-label={label}
        aria-valuemin={label === 'AM or PM' ? 0 : Math.min(...items.map(Number))}
        aria-valuemax={label === 'AM or PM' ? last : Math.max(...items.map(Number))}
        aria-valuenow={label === 'AM or PM' ? index : Number(items[index])}
        aria-valuetext={label === 'Hour' && items[index] === '0' ? '0, midnight' : items[index]}
        onScroll={onScroll}
        onWheel={userTakesOver}
        onTouchStart={userTakesOver}
        onKeyDown={(e) => {
          const base = target.current ?? centered()
          const next: Record<string, number> = { ArrowUp: base + 1, ArrowDown: base - 1, PageUp: base + 5, PageDown: base - 5, Home: 0, End: last }
          if (e.key in next) { e.preventDefault(); moveTo(next[e.key]) }
        }}
        onPointerDown={(e) => {
          if (e.pointerType !== 'mouse' || e.button !== 0 || !el.current) return
          target.current = null
          drag.current = { y: e.clientY, top: el.current.scrollTop, moved: false }
        }}
        onPointerMove={(e) => {
          const d = drag.current
          if (!d || !el.current) return
          const dy = e.clientY - d.y
          if (!d.moved && Math.abs(dy) <= 3) return
          if (!d.moved) {
            // Capture only once it is a drag, so a plain click still reaches the tapped row.
            d.moved = true
            el.current.setPointerCapture(e.pointerId)
            el.current.style.scrollSnapType = 'none'
          }
          el.current.scrollTop = d.top - dy
        }}
        onPointerUp={(e) => {
          const d = drag.current
          if (!d || !el.current) return
          drag.current = null
          if (d.moved) {
            if (el.current.hasPointerCapture(e.pointerId)) el.current.releasePointerCapture(e.pointerId)
            el.current.style.scrollSnapType = ''
            moveTo(centered())
            // Swallow the click that follows a drag so it doesn't select the row under the pointer.
            const swallow = (ev: Event) => ev.stopPropagation()
            const node = el.current
            node.addEventListener('click', swallow, { capture: true, once: true })
            setTimeout(() => node.removeEventListener('click', swallow, { capture: true }), 80)
          }
        }}
        className="wheel absolute inset-0 snap-y snap-mandatory overflow-y-auto overscroll-contain rounded-xl outline-none"
        style={{ paddingBlock: 'calc(var(--row) * 2)' }}
      >
        {items.map((it, i) => {
          const dist = Math.abs(i - index)
          return (
            <div
              key={it}
              data-row
              aria-hidden
              onClick={() => moveTo(i)}
              className={cx('relative grid cursor-pointer snap-center place-items-center tabular-nums select-none', dist === 0 ? 'text-[1.375rem] font-extrabold text-brand-dark' : 'text-[1.1875rem] font-semibold text-ink')}
              style={{ height: 'var(--row)', opacity: dist === 0 ? 1 : dist === 1 ? 0.55 : 0.25 }}
            >
              {it}
            </div>
          )
        })}
      </div>
    </div>
  )
}

function TimeSheet({ title, initial, tripDate, step, leadMin, notice, onDone, onClear, onCancel }: {
  title: string
  initial: { h: number; m: number; p: number }
  tripDate?: string
  /** Minutes between wheel values; must divide 60. */
  step: number
  /** For arrive-by times: minutes from pickup to arrival. */
  leadMin: number
  /** Minutes of notice the chosen time needs. */
  notice: number
  onDone: (v: string) => void
  onClear: () => void
  onCancel: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const [now, setNow] = useState(() => new Date())
  const [selection, setSelection] = useState(() => ((initial.h + 1) % 12 + initial.p * 12) * 60 + initial.m)
  const [error, setError] = useState('')
  const hr = useRef<WheelApi | null>(null)
  const mr = useRef<WheelApi | null>(null)
  const pr = useRef<WheelApi | null>(null)
  // Earliest selectable minute, rounded up to the step so every wheel value lands on it (e.g. 10:03 → 10:05).
  const earliest = tripDate === undefined ? 0 : earliestTripMinute(tripDate, now, notice)
  const first = earliest === null ? null : Math.ceil(earliest / step) * step
  const last = 1440 - step
  const available = first !== null && first <= last
  // An older off-step value (e.g. 9:07) previews at the nearest step; nothing is stored until Done.
  const selected = Math.min(last, Math.max(Math.round(selection / step) * step, first ?? 0))
  const hour24 = Math.floor(selected / 60)
  const period: Period = hour24 < 12 ? 'AM' : 'PM'
  const hour = hour24 === 0 ? '0' : String(hour24 % 12 || 12)
  const minute = String(selected % 60).padStart(2, '0')
  const absoluteHour = (h: string, p: Period) => Number(h) % 12 + (p === 'PM' ? 12 : 0)
  const periods = PERIODS.filter((p) => available && (p === 'PM' ? last : 720 - step) >= first!)
  const hours = HOURS[period].filter((h) => available && absoluteHour(h, period) * 60 + 60 - step >= first!)
  const minutes = MINUTES.filter((m) => Number(m) % step === 0 && available && hour24 * 60 + Number(m) >= first!)
  const noTimes = !tripDate || !isRealIsoDate(tripDate)
    ? 'Choose a trip date before selecting a time.'
    : tripDate < nyNow(now).date
      ? 'Choose today or a future date.'
      : `Times must be at least ${noticeText(notice)} from now, so no times are left on this date. For a ride after midnight, choose the next date.`
  // Explains missing earlier times, and arrive-by times the soonest pickup cannot make.
  const limited = tripDate !== undefined && available && first > 0
  const soonest = soonestPickup(now)
  const onTime = tripDate !== undefined && available && leadMin > 0
    ? Math.ceil((wallMinutes(soonest) + leadMin - wallMinutes(`${tripDate}T00:00`)) / 5) * 5
    : 0
  const mayBeLate = available && onTime > first
  const limitText = mayBeLate
    ? `The soonest pickup is ${formatTime(soonest.slice(11))}${onTime < 1440 ? `. If you choose a time before ${formatTime(clock(onTime))}, you may arrive late.` : ', so you may arrive late.'}`
    : `Choose a time at least ${noticeText(notice)} from now.`
  // Midnight starts a new date, so say which one.
  const shortDay = (iso: string) => formatDate(iso, { weekday: 'short', month: 'short', day: 'numeric' })
  const midnightText = tripDate === undefined || !available ? '0 is midnight (12 AM).'
    : tripDate === nyNow(now).date
      ? `For midnight tonight, choose ${shortDay(addDays(tripDate, 1))}.`
      : first < 60 ? `0 is midnight (12 AM), at the start of ${shortDay(tripDate)}.` : ''
  const select = (value: number) => { setSelection(Math.max(value, first ?? 0)); setError('') }

  useLayoutEffect(() => {
    const d = ref.current
    if (d && !d.open) d.showModal()
    return () => { if (d?.open) d.close() }
  }, [])
  useEffect(() => {
    const refresh = () => setNow(new Date())
    const timer = window.setInterval(refresh, 1000)
    window.addEventListener('focus', refresh)
    return () => { window.clearInterval(timer); window.removeEventListener('focus', refresh) }
  }, [])
  const done = () => {
    if (!available) return
    // Read the current scroll destination, including an in-progress tap or keyboard move.
    const h = hours[hr.current?.getIndex() ?? hours.indexOf(hour)]
    const m = minutes[mr.current?.getIndex() ?? minutes.indexOf(minute)]
    const p = periods[pr.current?.getIndex() ?? periods.indexOf(period)]
    const value = h && m && p ? clock(absoluteHour(h, p) * 60 + Number(m)) : null
    if (!value || (tripDate !== undefined && !isBookableTripTime(tripDate, value, new Date(), notice))) {
      setNow(new Date())
      setError('That time is now too soon. Choose a later time.')
      return
    }
    onDone(value)
  }
  return (
    <dialog
      ref={ref}
      lang="en"
      aria-labelledby="time-sheet-title"
      aria-describedby={limited || mayBeLate ? 'time-sheet-limit' : undefined}
      onCancel={(e) => { e.preventDefault(); onCancel() }}
      onClick={(e) => { if (e.target === ref.current) onCancel() }}
      className="m-auto max-h-[100dvh] w-[min(94vw,26rem)] overflow-y-auto rounded-3xl border border-line bg-white p-0 text-ink shadow-2xl backdrop:bg-black/50 max-sm:mb-0 max-sm:w-full max-sm:max-w-none max-sm:rounded-b-none"
      style={{ ['--row' as string]: '2.75rem' }}
    >
      <div className="p-4 pb-[calc(env(safe-area-inset-bottom)+1rem)] sm:p-5">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h2 id="time-sheet-title" className="m-0 text-[1.1875rem] font-bold">{title}</h2>
            {available && <p className="m-0 text-[1.75rem] leading-tight font-extrabold text-brand-dark tabular-nums">{formatTime(clock(selected))}</p>}
          </div>
          <button type="button" onClick={onCancel} aria-label="Cancel and close" className="grid size-12 shrink-0 place-items-center rounded-xl text-ink-2 hover:bg-tint">
            <X aria-hidden className="size-5" />
          </button>
        </div>
        {(limited || mayBeLate) && (
          <div id="time-sheet-limit" className="mt-2 rounded-xl bg-amber-soft px-3 py-2 text-[1rem] leading-snug text-amber-ink">
            {limited && <p className="m-0 font-bold">Earliest time: {formatTime(clock(first))}</p>}
            <p className="m-0">{limitText}</p>
          </div>
        )}
        {available ? <>
          <div className="mt-3 grid grid-cols-3 gap-2 text-center text-[0.875rem] font-bold text-ink-2" aria-hidden>
            <span>Hour</span><span>Minute</span><span>AM/PM</span>
          </div>
          <div className="mt-1 grid grid-cols-3 gap-2" style={{ maskImage: 'linear-gradient(to bottom, transparent, #000 22%, #000 78%, transparent)', WebkitMaskImage: 'linear-gradient(to bottom, transparent, #000 22%, #000 78%, transparent)' }}>
            <Wheel key={`h:${period}:${hours.join(',')}`} label="Hour" items={hours} initial={hours.indexOf(hour)} onIndex={(i) => select(absoluteHour(hours[i], period) * 60 + selected % 60)} apiRef={hr} autoFocus />
            <Wheel key={`m:${hour24}:${minutes.join(',')}`} label="Minute" items={minutes} initial={minutes.indexOf(minute)} onIndex={(i) => select(hour24 * 60 + Number(minutes[i]))} apiRef={mr} />
            <Wheel key={`p:${periods.join(',')}`} label="AM or PM" items={periods} initial={periods.indexOf(period)} onIndex={(i) => select(absoluteHour(hour, periods[i]) * 60 + selected % 60)} apiRef={pr} />
          </div>
          <p className="mt-2 mb-0 text-center text-[0.875rem] text-ink-2">Scroll, tap a number or use the arrow keys.{step > 1 && ` Minutes go in ${step}-minute steps.`} Times are New York time. {midnightText}</p>
        </> : <p role="status" className="my-4 text-[1rem] text-ink-2">{noTimes}</p>}
        {error && <p role="alert" className="mt-2 text-[1rem] font-semibold text-red-ink">{error}</p>}
        {/* Stays in view when the sheet scrolls, so Done is always reachable on small phones and at the largest text size. */}
        <div className="sticky bottom-0 z-10 -mx-4 mt-3 -mb-[calc(env(safe-area-inset-bottom)+1rem)] flex flex-wrap items-center gap-2 border-t border-line bg-white px-4 pt-3 pb-[calc(env(safe-area-inset-bottom)+1rem)] sm:-mx-5 sm:-mb-5 sm:px-5 sm:pb-5">
          <button type="button" onClick={onClear} className="min-h-12 rounded-xl px-3 font-bold text-ink-2 hover:bg-tint">Clear time</button>
          <div className="ml-auto flex flex-1 basis-48 gap-2">
            <button type="button" onClick={onCancel} className="min-h-12 flex-1 rounded-2xl border border-line-strong bg-white px-4 font-bold text-ink hover:bg-tint">Cancel</button>
            <button type="button" onClick={done} disabled={!available} className="min-h-12 flex-1 rounded-2xl bg-brand px-4 font-bold text-white hover:bg-brand-dark disabled:cursor-not-allowed disabled:opacity-40">Done</button>
          </div>
        </div>
      </div>
    </dialog>
  )
}

/**
 * English time selection: a full-width button that opens hour / minute / AM-PM wheels (never a native time picker
 * or a typing field). Stores 24-hour HH:mm; only Done commits. 0 = midnight (12 AM), 12 PM = noon.
 * Minutes move in `minuteStep` steps: 5 by default so riders pick from 12 values, not 60.
 */
export function TimeField({ id, value, onChange, describedBy, invalid, inputRef, label, emptyLabel, tripDate, minuteStep = 5, leadMin = 0, noticeMin = PICKUP_NOTICE_MIN }: {
  id: string
  value: string
  onChange: (v: string) => void
  describedBy?: string
  invalid?: boolean
  inputRef?: (el: HTMLButtonElement | null) => void
  label: string
  emptyLabel: string
  tripDate?: string
  /** Minutes between choices; must divide 60. Use 1 where exact minutes matter. */
  minuteStep?: number
  /** For arrive-by times: minutes from pickup to arrival, to say which choices may be late. */
  leadMin?: number
  /** Minutes of notice the chosen time needs: 60 for a pickup time, 120 for an arrive-by time. */
  noticeMin?: number
}) {
  const [open, setOpen] = useState(false)
  const trigger = useRef<HTMLButtonElement | null>(null)
  const cur = from24(value)
  const shown = cur ? `${cur.text} ${cur.period}` : null
  const initial = cur
    ? { h: Number(cur.text.split(':')[0]) - 1, m: Number(cur.text.split(':')[1]), p: cur.period === 'AM' ? 0 : 1 }
    : { h: 8, m: 0, p: 0 } // 9:00 AM preview only; nothing is stored until Done
  const close = () => { setOpen(false); requestAnimationFrame(() => trigger.current?.focus()) }
  return (
    <>
      <button
        ref={(b) => { trigger.current = b; inputRef?.(b) }}
        id={id}
        type="button"
        aria-haspopup="dialog"
        aria-label={`${label}: ${shown ?? 'not selected'}`}
        aria-describedby={describedBy}
        aria-invalid={invalid || undefined}
        onClick={() => setOpen(true)}
        className={cx(inputCls(invalid ? 'x' : undefined), 'flex items-center gap-3 text-left')}
      >
        <Clock aria-hidden className="size-5 shrink-0 text-brand" />
        <span className={cx('min-w-0 flex-1 truncate', shown ? 'font-bold tabular-nums' : 'text-[#5D636B]')}>{shown ?? emptyLabel}</span>
      </button>
      {open && (
        <TimeSheet
          title={label}
          initial={initial}
          tripDate={tripDate}
          step={minuteStep}
          leadMin={leadMin}
          notice={noticeMin}
          onDone={(v) => { onChange(v); close() }}
          onClear={() => { onChange(''); close() }}
          onCancel={close}
        />
      )}
    </>
  )
}
