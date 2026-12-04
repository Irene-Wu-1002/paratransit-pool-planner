import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowUpDown, X, Star, Check, Minus, Plus, Pencil, ArrowLeft, ArrowRight, Accessibility, Footprints, PersonStanding } from 'lucide-react'
import { useStore, navigate, sameTravelNeeds } from '../lib/store'
import type { Draft, Mobility, Place, Trip } from '../lib/types'
import { nyNow, validDate, validTime, formatDate, formatTime, earliestTripMinute, isBookableTripTime, isPastTrip, noticeMin, noticeText } from '../lib/time'
import { DateField, TimeField } from '../components/DateTimeFields'
import { activeProvider, metersBetween } from '../lib/geocode'
import { useMyLocation } from '../lib/location'
import { knownOutside, SERVICE_AREA_TEXT } from '../lib/serviceArea'
import { fetchRoute, pairKey } from '../lib/routing'
import { PICKUP_WINDOW_MIN, pickupLeadMin, samePickup, soonestPickup } from '../lib/pickup'
import { soloMin } from '../lib/pool'
import { usePool } from '../lib/usePool'
import AddressCombobox from '../components/AddressCombobox'
import LateNote from '../components/LateNote'
import { RouteDisclosure, matchSummary, type RouteStatus } from '../components/RoutePreview'
import { Button, Card, Disclosure, Field, SharingInfo, cx, inputCls, describedBy, OsmCredit } from '../components/ui'

type Errors = Partial<Record<'origin' | 'dest' | 'date' | 'time' | 'appointment' | 'companions', string>>
const ORDER1 = ['origin', 'dest', 'date', 'time', 'appointment'] as const

const norm = (s: string) => s.trim().toLowerCase().replace(/[\s,.]+/g, ' ')
function samePlace(a: Place, b: Place, at: string, bt: string) {
  if (a.providerId && a.providerId === b.providerId) return true
  if (a.located && b.located && metersBetween(a, b) < 25) return true
  return norm(at) === norm(bt)
}

/**
 * New pickup times must be at least 1 hour away, and new arrive-by times at least 2 hours. A booked ride keeps its own
 * unchanged time until it passes, so a rider can still fix a gate code or note close to pickup. New addresses change the
 * pickup for an arrive-by time, so they need notice.
 */
function timeAllowed(d: Pick<Draft, 'time' | 'appointment' | 'timeMode' | 'originText' | 'destText'>, date: string, field: 'time' | 'appointment', booked?: Trip) {
  if (isBookableTripTime(date, d[field], new Date(), noticeMin(d.timeMode))) return true
  const unchanged = !!booked?.booking && booked.date === date && booked[field] === d[field] && booked.timeMode === d.timeMode &&
    (d.timeMode === 'depart' || (norm(booked.originText) === norm(d.originText) && norm(booked.destText) === norm(d.destText)))
  return unchanged && validTime(d[field]) && !isPastTrip(date, d[field])
}

/** What the notice rule is for this timing choice. */
const noticeRule = (mode: Draft['timeMode']) =>
  `${mode === 'arrive' ? 'Arrive-by' : 'Pickup'} times must be at least ${noticeText(noticeMin(mode))} from now.`

/** Names the first time that works, matching the picker's 5-minute steps. */
function tooSoonText(date: string, mode: Draft['timeMode']) {
  const first = Math.ceil((earliestTripMinute(date, new Date(), noticeMin(mode)) ?? 1440) / 5) * 5
  if (first >= 1440) return 'No times are left on this date. Choose another date.'
  return `Choose ${formatTime(`${String(Math.floor(first / 60)).padStart(2, '0')}:${String(first % 60).padStart(2, '0')}`)} or later. ${noticeRule(mode)}`
}

const OUTSIDE_AREA = `This address is outside the Access-A-Ride service area. ${SERVICE_AREA_TEXT}`
/** An error for a picked address that Access-A-Ride doesn't serve. */
const areaError = (p: Place | null) => (p && knownOutside(p) ? OUTSIDE_AREA : undefined)

/** `booked` is the saved ride this draft changes, if any. */
export function validateDetails(d: Draft, booked?: Trip): Errors {
  const e: Errors = {}
  const n = nyNow()
  if (!d.originText.trim()) e.origin = 'Enter a pickup address.'
  else if (!d.origin) e.origin = 'Choose an address from the list, or choose “Use as typed”.'
  else e.origin = areaError(d.origin)
  if (!d.destText.trim()) e.dest = 'Enter a destination.'
  else if (!d.dest) e.dest = 'Choose an address from the list, or choose “Use as typed”.'
  else e.dest = areaError(d.dest)
  if (d.origin && d.dest && !e.origin && !e.dest && samePlace(d.origin, d.dest, d.originText, d.destText)) e.dest = 'Destination must be different from the pickup address.'
  if (!d.date) e.date = 'Choose a trip date.'
  else if (!validDate(d.date)) e.date = 'Enter a real date as MM/DD/YYYY.'
  else if (d.date < n.date) e.date = 'Choose today or a future date.'
  if (!d.time) e.time = d.timeMode === 'arrive' ? 'Select the time you need to arrive.' : 'Select a pickup time.'
  else if (!validTime(d.time)) e.time = 'Select the time again.'
  else if (!e.date && !timeAllowed(d, d.date, 'time', booked)) e.time = tooSoonText(d.date, d.timeMode)
  if (d.appointment) {
    if (!validTime(d.appointment)) e.appointment = 'Select the appointment time again.'
    else if (!e.date && !timeAllowed(d, d.date, 'appointment', booked)) e.appointment = tooSoonText(d.date, d.timeMode)
    else if (d.timeMode === 'arrive' && validTime(d.time) && d.appointment < d.time) e.appointment = "Appointment time can't be earlier than your arrive-by time."
  }
  for (const k of Object.keys(e) as (keyof Errors)[]) if (!e[k]) delete e[k]
  return e
}

export const MOBILITY: Record<Mobility, string> = { none: 'No mobility device', walker: 'Cane or walker', wheelchair: 'Wheelchair' }

export default function Planner({ step }: { step: 1 | 2 | 3 }) {
  const { s, setDraft, startDraft, update, saveDraft, announce } = useStore()
  const d = s.draft
  const [routeStatus, setRouteStatus] = useState<RouteStatus>('idle')
  const [errors, setErrors] = useState<Errors>({})
  const { here, status: locationStatus, request: requestLocation } = useMyLocation()
  const [saving, setSaving] = useState(false)
  const refs = useRef<Record<string, HTMLElement | null>>({})
  const heading = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    if (!d && !saving) startDraft()
  }, [d, saving])

  const routeKey = d ? pairKey(d.origin, d.dest) : null
  const wanted = useRef<string | null>(null)
  const calcRoute = (quiet = false) => {
    if (!d?.origin || !d.dest || !routeKey) return
    const key = routeKey
    wanted.current = key
    setRouteStatus('loading')
    // Addresses may change while this loads; only the newest request may change the status.
    fetchRoute(d.origin, d.dest)
      .then((r) => {
        update((x) => (x.draft && pairKey(x.draft.origin, x.draft.dest) === r.key ? { ...x, draft: { ...x.draft, route: r } } : x))
        if (wanted.current !== key) return
        setRouteStatus('idle')
        if (!quiet) announce('Journey estimate ready')
      })
      .catch(() => { if (wanted.current === key) setRouteStatus('error') })
  }
  // The trip length decides which arrive-by times may be late, so look it up as soon as both addresses are known.
  useEffect(() => {
    if (routeKey && d?.route?.key !== routeKey) calcRoute(true)
    else { wanted.current = routeKey; setRouteStatus('idle') }
  }, [routeKey])

  const booked = d?.editing ? s.trips.find((t) => t.id === d.id) : undefined
  const match = usePool(d, booked?.pool)
  const matched = useRef<string | null>(null)
  useEffect(() => {
    const p = step === 3 ? match.pool : null
    if (!p || matched.current === p.key) return
    matched.current = p.key
    announce(matchSummary(p))
  }, [step, match.pool?.key])

  if (!d) return null
  // Confirming waits for the match, because it decides the pickup window.
  const checkingPickup = match.state === 'loading' || (d.timeMode === 'arrive' && routeStatus === 'loading')
  const trip = { ...d, pool: match.pool }
  // Only a ride alone can be late, so that is the trip length the time picker checks.
  const alone = match.state !== 'error' && d.route?.key === routeKey ? soloMin(d.route!.durationS, d.mobility) + PICKUP_WINDOW_MIN : pickupLeadMin(trip)
  // An unchanged booked pickup keeps its own limit; a new one starts 1 hour from now.
  const soonest = booked?.booking && samePickup(booked, d) ? booked.booking.soonestPickup : soonestPickup()
  const showLate = validDate(d.date) && validTime(d.time) && timeAllowed(d, d.date, 'time', booked)
  const set = (patch: Partial<Draft>) => setDraft(patch)
  // Switching to Arrive by needs more notice, so a time that is now too soon is cleared, as when the date changes.
  const changeTimeMode = (mode: Draft['timeMode']) => {
    const next = { ...d, timeMode: mode }
    const clearTime = !!d.time && validDate(d.date) && !timeAllowed(next, d.date, 'time', booked)
    const clearAppointment = !!d.appointment && validDate(d.date) && !timeAllowed(next, d.date, 'appointment', booked)
    set({ timeMode: mode, ...(clearTime ? { time: '' } : {}), ...(clearAppointment ? { appointment: '' } : {}) })
    setErrors((e) => ({ ...e, time: clearTime ? tooSoonText(d.date, mode) : undefined, appointment: clearAppointment ? tooSoonText(d.date, mode) : undefined }))
  }
  const clearErr = (k: keyof Errors) => errors[k] && setErrors((e) => ({ ...e, [k]: undefined }))

  const focusFirst = (e: Errors, order: readonly string[]) => {
    const k = order.find((x) => e[x as keyof Errors])
    if (k) setTimeout(() => { const el = refs.current[k]; el?.focus(); el?.scrollIntoView({ block: 'center', behavior: 'smooth' }) }, 120)
    announce('Please fix the highlighted fields.')
  }

  const next1 = () => {
    const e = validateDetails(d, booked)
    setErrors(e)
    if (Object.keys(e).length) return focusFirst(e, ORDER1)
    const k = pairKey(d.origin, d.dest)
    if (k && d.route?.key !== k && routeStatus !== 'loading') calcRoute()
    navigate('plan/2')
  }
  const next2 = () => {
    const e: Errors = {}
    if (!Number.isInteger(d.companions) || d.companions < 0 || d.companions > 4) e.companions = 'Choose between 0 and 4 companions.'
    setErrors(e)
    if (Object.keys(e).length) return focusFirst(e, ['companions'])
    navigate('plan/3')
  }
  const save = () => {
    if (saving) return
    const e = validateDetails(d, booked)
    if (Object.keys(e).length) {
      setErrors(e)
      navigate('plan/1')
      return focusFirst(e, ORDER1)
    }
    setSaving(true)
    const id = saveDraft({ pool: match.latest() })
    if (id) navigate(`saved/${id}`, { replace: true })
  }

  const titles = ['Trip details', 'Travel needs', 'Review']
  return (
    <div className="mx-auto w-full max-w-2xl px-4 pt-6 pb-16 sm:px-6 md:pt-0">
      {/* Desktop: labeled Back and Close at the top (phones get them in the top bar), so the only large button below each step is the next one. */}
      <div className="hidden items-center justify-between gap-2 pb-3 md:flex md:pt-3">
        <Button kind="ghost" className="-ml-3 px-3" onClick={() => navigate(step > 1 ? `plan/${step - 1}` : d.editing ? `trip/${d.id}` : '')} icon={<ArrowLeft aria-hidden className="size-6" />}>Back</Button>
        <Button kind="ghost" className="-mr-3 px-3" onClick={() => navigate('')} icon={<X aria-hidden className="size-6" />}>Close</Button>
      </div>
      <p className="m-0 text-[1rem] font-bold text-brand-dark">{d.editing ? 'Modify booking' : 'Book a ride'} · Step {step} of 3</p>
      <h1 ref={heading} tabIndex={-1} className="mt-1 mb-3 text-[2rem] leading-tight font-extrabold tracking-[-0.02em] outline-none">{step === 1 ? (d.editing ? 'Modify booking' : 'Book a ride') : titles[step - 1]}</h1>
      <ol aria-label="Progress" className="m-0 mb-6 grid list-none grid-cols-3 gap-2 p-0">
        {titles.map((t, i) => (
          <li key={t} aria-current={i + 1 === step ? 'step' : undefined} className="min-w-0">
            <span aria-hidden className={cx('block h-1.5 rounded-full', i + 1 <= step ? 'bg-brand' : 'bg-line')} />
            <span className={cx('mt-1.5 block text-[0.875rem] leading-tight font-semibold break-words', i + 1 === step ? 'text-ink' : 'text-ink-2')}>
              <span className="sr-only">{i + 1 < step ? 'Completed: ' : i + 1 === step ? 'Current: ' : ''}</span>{t}
            </span>
          </li>
        ))}
      </ol>

      {step === 1 && (
        <form noValidate onSubmit={(e) => { e.preventDefault(); next1() }} className="fade-up space-y-5">
          <Card>
            <h2 className="mt-0 mb-4 text-[1.25rem] font-bold">Where</h2>
            <div className="space-y-4">
              <AddressCombobox
                id="origin" label="From" tone="start" placeholder="Pickup address or place"
                hint={locationStatus === 'ask' || locationStatus === 'waiting' ? 'Allow location to see pickup places near you first.' : undefined}
                onSearch={requestLocation}
                text={d.originText} place={d.origin} near={here ?? d.dest} other={d.dest} saved={s.places} error={errors.origin}
                inputRef={(el) => { refs.current.origin = el }}
                onChange={(text, place) => { set({ originText: text, origin: place }); setErrors((e) => ({ ...e, origin: areaError(place) })) }}
              />
              {d.origin && <SavePlaceInline text={d.originText} place={d.origin} />}
              <div className="flex justify-center">
                <Button
                  kind="ghost" className="min-h-12 px-4 text-[1rem]"
                  onClick={() => { set({ originText: d.destText, origin: d.dest, destText: d.originText, dest: d.origin }); announce('From and To swapped') }}
                  icon={<ArrowUpDown aria-hidden className="size-5" />}
                >
                  Swap From and To
                </Button>
              </div>
              <AddressCombobox
                id="dest" label="To" tone="end" placeholder="Destination address or place"
                text={d.destText} place={d.dest} near={d.origin} other={d.origin} saved={s.places} error={errors.dest}
                inputRef={(el) => { refs.current.dest = el }}
                onChange={(text, place) => { set({ destText: text, dest: place }); setErrors((e) => ({ ...e, dest: areaError(place) })) }}
              />
              {d.dest && <SavePlaceInline text={d.destText} place={d.dest} />}
            </div>
            {activeProvider.id === 'photon' && <p className="mt-4 mb-0"><OsmCredit /></p>}
          </Card>

          <Card>
            <h2 className="mt-0 mb-4 text-[1.25rem] font-bold">When</h2>
            <div className="space-y-5">
              <Field id="date" label="Trip date" hint="Month / day / year" error={errors.date}>
                <DateField
                  id="date" label="Trip date" value={d.date} min={nyNow().date} today={nyNow().date}
                  inputRef={(el) => { refs.current.date = el }}
                  invalid={!!errors.date} describedBy={describedBy('date', true, errors.date)}
                  onChange={(v) => {
                    const clearTime = !!d.time && validDate(v) && !timeAllowed(d, v, 'time', booked)
                    const clearAppointment = !!d.appointment && validDate(v) && !timeAllowed(d, v, 'appointment', booked)
                    set({ date: v, ...(clearTime ? { time: '' } : {}), ...(clearAppointment ? { appointment: '' } : {}) })
                    setErrors((e) => ({ ...e, date: undefined, time: clearTime ? tooSoonText(v, d.timeMode) : e.time, appointment: clearAppointment ? tooSoonText(v, d.timeMode) : e.appointment }))
                  }}
                />
              </Field>
              <fieldset className="m-0 min-w-0 border-0 p-0">
                <legend className="mb-2 p-0 text-[1.0625rem] font-bold">Timing</legend>
                <div className="grid grid-cols-2 gap-2 rounded-2xl bg-canvas p-1.5">
                  {([['arrive', 'Arrive by'], ['depart', 'Pick up at']] as const).map(([k, l]) => (
                    <label key={k} className={cx('flex min-h-12 cursor-pointer items-center justify-center rounded-xl px-2 text-center font-bold has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-[#1F5FBF]', d.timeMode === k ? 'bg-white text-brand-dark shadow-card ring-1 ring-line' : 'text-ink-2')}>
                      <input type="radio" name="timeMode" value={k} checked={d.timeMode === k} onChange={() => changeTimeMode(k)} className="sr-only" />
                      {l}
                    </label>
                  ))}
                </div>
              </fieldset>
              <div className="grid gap-5 sm:grid-cols-2">
                <Field id="time" label={d.timeMode === 'arrive' ? 'Arrive-by time' : 'Pickup time'} error={errors.time}>
                  <TimeField
                    id="time" label={d.timeMode === 'arrive' ? 'Arrive-by time' : 'Pickup time'} emptyLabel="Select time" value={d.time} tripDate={d.date} leadMin={d.timeMode === 'arrive' ? alone : 0} noticeMin={noticeMin(d.timeMode)}
                    inputRef={(el) => { refs.current.time = el }}
                    invalid={!!errors.time} describedBy={describedBy('time', false, errors.time)}
                    onChange={(v) => { set({ time: v }); clearErr('time') }}
                  />
                </Field>
                <Field id="appointment" label="Appointment time" optional error={errors.appointment}>
                  <TimeField
                    id="appointment" label="Appointment time" emptyLabel="Add appointment time" value={d.appointment} tripDate={d.date} noticeMin={noticeMin(d.timeMode)}
                    inputRef={(el) => { refs.current.appointment = el }}
                    invalid={!!errors.appointment} describedBy={describedBy('appointment', false, errors.appointment)}
                    onChange={(v) => { set({ appointment: v }); clearErr('appointment') }}
                  />
                </Field>
              </div>
              {showLate && <LateNote t={trip} soonest={soonest} />}
              <p className="m-0 text-[0.9375rem] text-ink-2">{noticeRule(d.timeMode)} Times are New York time.</p>
            </div>
          </Card>
          <Button type="submit" block icon={<ArrowRight aria-hidden className="size-5" />} className="flex-row-reverse">Continue to travel needs</Button>
        </form>
      )}

      {step === 2 && (
        <form noValidate onSubmit={(e) => { e.preventDefault(); next2() }} className="fade-up space-y-5">
          {!d.editing && s.prefs.usualNeeds && sameTravelNeeds(d, s.prefs.usualNeeds) && (
            <p className="m-0 rounded-2xl bg-tint p-4 text-[1rem] text-brand-dark">Your usual travel needs are filled in. Check them for this ride.</p>
          )}
          <Card>
            <fieldset className="m-0 min-w-0 border-0 p-0">
              <legend className="mb-3 p-0 text-[1.25rem] font-bold">Mobility support</legend>
              <div className="grid gap-2">
                {(Object.keys(MOBILITY) as Mobility[]).map((k) => {
                  const I = k === 'none' ? PersonStanding : k === 'walker' ? Footprints : Accessibility
                  return (
                    <label key={k} className={cx('flex min-h-16 cursor-pointer items-center gap-3 rounded-2xl border px-4 py-3 has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-[#1F5FBF]', d.mobility === k ? 'border-brand bg-tint' : 'border-line-strong bg-white hover:bg-canvas')}>
                      <input type="radio" name="mobility" value={k} checked={d.mobility === k} onChange={() => set({ mobility: k })} className="size-6 shrink-0 accent-brand" />
                      <I aria-hidden className="size-6 shrink-0 text-brand" />
                      <span className="font-bold">{MOBILITY[k]}</span>
                    </label>
                  )
                })}
              </div>
            </fieldset>
          </Card>

          <Card>
            <h2 className="mt-0 mb-4 text-[1.25rem] font-bold">Traveling with you</h2>
            <div className="space-y-5">
              <div>
                <p id="companions-label" className="m-0 text-[1.0625rem] font-bold">Companions</p>
                <p id="companions-hint" className="mt-0.5 mb-2 text-[0.9375rem] text-ink-2">People riding with you, including a care attendant</p>
                <div className="flex items-center gap-3">
                  <button type="button" aria-label="Fewer companions" disabled={d.companions <= 0} onClick={() => set({ companions: d.companions - 1 })} className="grid size-14 place-items-center rounded-2xl border border-line-strong bg-white text-brand-dark hover:bg-tint disabled:opacity-40">
                    <Minus aria-hidden className="size-6" />
                  </button>
                  <output
                    ref={(el) => { refs.current.companions = el }} tabIndex={-1}
                    aria-labelledby="companions-label" aria-live="polite"
                    className="min-w-16 text-center text-[1.75rem] font-extrabold tabular-nums outline-none"
                  >
                    {d.companions}
                  </output>
                  <button type="button" aria-label="More companions" disabled={d.companions >= 4} onClick={() => set({ companions: d.companions + 1 })} className="grid size-14 place-items-center rounded-2xl border border-line-strong bg-white text-brand-dark hover:bg-tint disabled:opacity-40">
                    <Plus aria-hidden className="size-6" />
                  </button>
                </div>
                {errors.companions && <p className="mt-2 font-bold text-red-ink">{errors.companions}</p>}
              </div>
              <label className="flex min-h-16 cursor-pointer items-center gap-3 rounded-2xl border border-line-strong px-4 py-3 has-[:checked]:border-brand has-[:checked]:bg-tint">
                <input type="checkbox" checked={d.serviceAnimal} onChange={(e) => set({ serviceAnimal: e.target.checked })} className="size-6 shrink-0 accent-brand" />
                <span className="font-bold">Traveling with a service animal</span>
              </label>
            </div>
          </Card>

          {/* Optional text fields stay closed unless this ride (or the rider's usual needs) already has some. */}
          <Disclosure
            title="Pickup instructions and notes"
            summary="Optional: entrance, unit, gate codes, where to wait"
            defaultOpen={!!(d.entrance || d.unit || d.instructions || d.notes)}
          >
            <div className="space-y-5">
              <Field id="entrance" label="Entrance or meeting point" optional hint="For example: main lobby on Main Street">
                <input id="entrance" type="text" maxLength={120} value={d.entrance} aria-describedby="entrance-hint" onChange={(e) => set({ entrance: e.target.value })} className={inputCls()} />
              </Field>
              <Field id="unit" label="Apartment, suite or unit" optional>
                <input id="unit" type="text" maxLength={40} autoComplete="address-line2" value={d.unit} onChange={(e) => set({ unit: e.target.value })} className={inputCls()} />
              </Field>
              <Field id="instructions" label="Instructions for the driver" optional hint="Ramps, steps, gate codes or where to wait">
                <textarea id="instructions" rows={3} maxLength={300} value={d.instructions} aria-describedby="instructions-hint" onChange={(e) => set({ instructions: e.target.value })} className={cx(inputCls(), 'resize-y')} />
              </Field>
              <Field id="notes" label="Notes for your transport provider" optional hint="Anything else that helps your ride go smoothly">
                <textarea id="notes" rows={3} maxLength={500} value={d.notes} aria-describedby="notes-hint" onChange={(e) => set({ notes: e.target.value })} className={cx(inputCls(), 'resize-y')} />
              </Field>
            </div>
          </Disclosure>

          <UsualNeedsCard d={d} />

          <Button type="submit" block icon={<ArrowRight aria-hidden className="size-5" />} className="flex-row-reverse">Continue to review</Button>
        </form>
      )}

      {step === 3 && (
        <div className="fade-up space-y-5">
          <Card>
            <ReviewHead title="Where" editLabel="Edit addresses" onEdit={() => navigate('plan/1')} />
            <Stops d={d} />
            <ReviewHead title="When" editLabel="Edit date and time" onEdit={() => navigate('plan/1')} divider />
            <dl className="m-0 grid gap-3">
              <Row k="Date" v={formatDate(d.date)} />
              <Row k={d.timeMode === 'arrive' ? 'Arrive by' : 'Pick up at'} v={formatTime(d.time)} />
              {d.appointment && <Row k="Appointment" v={formatTime(d.appointment)} />}
            </dl>
            {showLate && <LateNote t={trip} soonest={soonest} className="mt-3" />}
            <ReviewHead title="Travel needs" editLabel="Edit travel needs" onEdit={() => navigate('plan/2')} divider />
            <NeedsList d={d} />
          </Card>
          <RouteDisclosure
            t={trip} status={routeStatus} onCalculate={() => calcRoute()} match={match.state} onMatch={match.retry}
          />
          <SharingInfo />
          <Button block onClick={save} busy={saving || checkingPickup} disabled={saving || checkingPickup} icon={<Check aria-hidden className="size-5" />}>{d.editing ? 'Save changes' : 'Confirm booking'}</Button>
        </div>
      )}
    </div>
  )
}

function ReviewHead({ title, editLabel, onEdit, divider }: { title: string; editLabel: string; onEdit: () => void; divider?: boolean }) {
  return (
    <div className={cx('mb-3 flex items-center justify-between gap-2', divider && 'mt-5 border-t border-line pt-4')}>
      <h2 className="m-0 text-[1.25rem] font-bold">{title}</h2>
      <Button kind="ghost" className="-mr-2 min-h-12 px-3 text-[1rem]" onClick={onEdit} icon={<Pencil aria-hidden className="size-4" />} aria-label={editLabel}>Edit</Button>
    </div>
  )
}

export function Row({ k, v }: { k: string; v: ReactNode }) {
  return (
    <div className="grid gap-0.5 sm:grid-cols-[10rem_1fr] sm:gap-4">
      <dt className="text-[0.9375rem] font-semibold text-ink-2">{k}</dt>
      <dd className="m-0 font-bold break-words text-ink">{v}</dd>
    </div>
  )
}

export function Stops({ d }: { d: { originText: string; origin: Place | null; destText: string; dest: Place | null } }) {
  const one = (label: string, text: string, p: Place | null, start: boolean) => (
    <li className="relative flex gap-3 pb-1">
      <span aria-hidden className="mt-1.5 flex w-5 shrink-0 justify-center">
        {start ? <span className="size-4 rounded-full border-[3px] border-ink bg-white" /> : <span className="size-4 rounded-full bg-brand ring-4 ring-tint-2" />}
      </span>
      <div className="min-w-0">
        <p className="m-0 text-[0.9375rem] font-semibold text-ink-2">{label}</p>
        <p className="m-0 font-bold break-words">{p?.name ?? text}</p>
        {p?.name && <p className="m-0 text-[1rem] break-words text-ink-2">{p.label}</p>}
        {p && !p.located && <p className="m-0 text-[0.9375rem] font-semibold text-amber-ink">Address not located</p>}
      </div>
    </li>
  )
  return (
    <ol className="relative m-0 list-none space-y-3 p-0">
      <span aria-hidden className="absolute top-6 bottom-9 left-[9px] w-0.5 bg-line" />
      {one('From', d.originText, d.origin, true)}
      {one('To', d.destText, d.dest, false)}
    </ol>
  )
}

export function NeedsList({ d }: { d: Draft | import('../lib/types').Trip }) {
  return (
    <dl className="m-0 grid gap-3">
      <Row k="Mobility support" v={MOBILITY[d.mobility]} />
      <Row k="Companions" v={d.companions === 0 ? 'None' : d.companions} />
      <Row k="Service animal" v={d.serviceAnimal ? 'Yes' : 'No'} />
      {d.entrance && <Row k="Entrance" v={d.entrance} />}
      {d.unit && <Row k="Unit" v={d.unit} />}
      {d.instructions && <Row k="Driver instructions" v={<span className="whitespace-pre-line">{d.instructions}</span>} />}
      {d.notes && <Row k="Notes" v={<span className="whitespace-pre-line">{d.notes}</span>} />}
    </dl>
  )
}

function SavePlaceInline({ text, place }: { text: string; place: Place }) {
  const { s, addPlace, announce } = useStore()
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [err, setErr] = useState('')
  const existing = s.places.find((p) => (place.providerId && p.place.providerId === place.providerId) || norm(p.text) === norm(text))
  if (existing) {
    return (
      <p className="m-0 -mt-2 flex items-center gap-1.5 text-[0.9375rem] font-semibold text-ink-2">
        <Star aria-hidden className="size-4 fill-brand text-brand" /> Saved as “{existing.nickname}”
      </p>
    )
  }
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="-mt-2 inline-flex min-h-12 items-center gap-1.5 rounded-xl px-2 text-[1rem] font-bold text-brand-dark hover:bg-tint">
        <Star aria-hidden className="size-4" /> Save this place
      </button>
    )
  }
  const id = 'pn-' + (place.providerId ?? norm(text)).replace(/\W/g, '')
  const submit = () => {
    const n = name.trim()
    if (!n) return setErr('Enter a name, such as Home or Clinic.')
    if (s.places.some((p) => p.nickname.toLowerCase() === n.toLowerCase())) return setErr('You already have a place with this name.')
    addPlace({ nickname: n, text, place })
    announce(`Saved ${n}`)
  }
  return (
    <div className="-mt-1 rounded-2xl bg-tint p-4">
      <Field id={id} label="Name for this place" hint="For example: Home, Clinic, Senior center" error={err}>
        <div className="flex flex-wrap gap-2">
          <input
            id={id} type="text" maxLength={40} autoFocus value={name}
            aria-describedby={describedBy(id, true, err)} aria-invalid={!!err || undefined}
            onChange={(e) => { setName(e.target.value); setErr('') }}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); submit() } }}
            className={cx(inputCls(err), 'min-w-0 flex-1 basis-48')}
          />
          <Button onClick={submit} className="shrink-0">Save place</Button>
          <Button kind="ghost" onClick={() => setOpen(false)} className="shrink-0">Cancel</Button>
        </div>
      </Field>
    </div>
  )
}

function UsualNeedsCard({ d }: { d: Draft }) {
  const { s, saveUsualNeeds, removeUsualNeeds } = useStore()
  const saved = s.prefs.usualNeeds
  const matches = !!saved && sameTravelNeeds(d, saved)
  return (
    <section aria-labelledby="usual-h" className="rounded-2xl bg-tint p-4 sm:p-5">
      <h2 id="usual-h" className="m-0 text-[1.125rem] font-bold">Usual travel needs</h2>
      <p className="mt-1 mb-3 text-[1rem] leading-snug text-ink-2" aria-live="polite">
        {matches
          ? 'Saved for future rides on this device.'
          : saved
            ? 'These changes are for this ride only.'
            : 'Fill these in automatically next time.'}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button" kind="secondary" disabled={matches}
          onClick={() => saveUsualNeeds(d)}
          icon={matches ? <Check aria-hidden className="size-5" /> : <Star aria-hidden className="size-5" />}
        >
          {matches ? 'Usual needs saved' : saved ? 'Update my usual needs' : 'Save as my usual needs'}
        </Button>
        {saved && <Button type="button" kind="ghost" onClick={removeUsualNeeds}>Remove saved needs</Button>}
      </div>
    </section>
  )
}
