import { SharingCard, planShare } from './guidance'
import { useEffect, useState } from 'react'
import { MapPin, Flag, Search, X, ArrowUpDown, Clock, Calendar, Users, Accessibility, Footprints, Timer, CheckCircle2, Car, Route as RouteIcon, Hourglass, WifiOff, Phone, Pencil, Star } from 'lucide-react'
import { useApp, Screen, Button, Card, Row, Notice, Choice, Toggle, Stepper, LinkBtn, Pill, SectionTitle, cx, type Ctx } from './ui'
import RouteMap from './RouteMap'
import {
  PLACES, place, fmt, range, dayLong, dayMed, dayShort, addDays, TIME_OPTIONS, needsLines, companionsLabel, propose, isFail, sig, EMMA, STATUS_LABEL,
  type Draft, type AppState, type NoMatch, type Trip, type Proposal, type Mobility,
  shareParts, stopsText,
} from './data'

// ---------- draft helpers ----------
export function startBooking(app: Ctx, mode: Draft['mode'], trip?: Trip, preset?: Partial<Draft>) {
  const s = app.s
  const key = `req-${s.seq}-${Date.now().toString(36)}`
  let d: Draft
  if (mode === 'edit' && trip) {
    d = { mode, tripId: trip.id, requestKey: key, kind: trip.kind, originId: trip.originId, destId: trip.destId, date: trip.date, appointment: trip.appointment, arriveBy: trip.arriveBy, departAt: trip.departAt, needs: trip.needs }
    d.reviewedSig = sig(d)
  } else if (mode === 'return' && trip) {
    d = { mode, tripId: trip.id, requestKey: key, kind: 'return', originId: trip.destId, destId: trip.originId, date: trip.date, appointment: null, arriveBy: null, departAt: 13 * 60, needs: trip.needs }
  } else {
    d = { mode: 'new', requestKey: key, kind: 'outbound', originId: 'center', destId: '', date: null, appointment: null, arriveBy: null, departAt: null, needs: s.profileNeeds, ...preset }
  }
  app.set((x) => ({ ...x, draft: d, seq: x.seq + 1, submitError: false, submitting: false }))
  app.go(mode === 'edit' ? 'review' : mode === 'return' ? 'when' : 'where')
}

const STEPS: Record<Draft['mode'], string[]> = {
  new: ['where', 'when', 'needs', 'proposal', 'review'],
  return: ['when', 'needs', 'proposal', 'review'],
  edit: [],
}
const STEP_LABEL: Record<string, string> = { where: 'Places', when: 'Date and time', needs: 'Travel needs', proposal: 'Suggested ride', review: 'Review and send' }
function stepOf(d: Draft, name: string): [number, number, string] | undefined {
  const l = STEPS[d.mode]
  const i = l.indexOf(name)
  return i < 0 ? undefined : [i + 1, l.length, STEP_LABEL[name]]
}
function useDraft() {
  const app = useApp()
  const d = app.s.draft!
  const patch = (p: Partial<Draft>) => app.set((s) => ({ ...s, draft: s.draft ? { ...s.draft, ...p } : s.draft }))
  const next = (from: string, viaReview?: boolean) => {
    if (viaReview) return app.back()
    const l = STEPS[d.mode]
    app.go(l[l.indexOf(from) + 1] ?? 'review')
  }
  return { app, d, patch, next }
}
const flowTitle = (d: Draft) => (d.mode === 'return' ? 'Return trip' : d.mode === 'edit' ? 'Changing your trip' : undefined)

function NoDraft() {
  const app = useApp()
  return (
    <Screen title="This booking is no longer open">
      <p className="text-lg text-ink-2">It may have been sent or reset.</p>
      <div className="mt-6">
        <Button onClick={() => app.switchTab('home', [{ name: 'home' }])}>Go to Home</Button>
      </div>
    </Screen>
  )
}

// ---------- shared summary bits ----------
export function PlaceBlock({ id, label, icon }: { id: string; label: string; icon: React.ReactNode }) {
  const p = place(id)
  return (
    <div className="flex gap-3">
      <span className="mt-1 shrink-0 text-teal">{icon}</span>
      <div className="min-w-0">
        <p className="text-base font-semibold text-ink-2">{label}</p>
        <p className="text-lg leading-snug font-bold break-words text-ink">{p.name}</p>
        <p className="text-lg leading-snug text-ink-2">
          {p.addr1}, {p.addr2}
        </p>
      </div>
    </div>
  )
}

export function BigTime({ label, value, sub, tone = 'ink' }: { label: string; value: string; sub?: string; tone?: 'ink' | 'teal' | 'amber' }) {
  return (
    <div>
      <p className="text-base font-semibold text-ink-2">{label}</p>
      <p className={cx('text-[2rem] leading-tight font-extrabold tracking-[-0.02em] tabular-nums', tone === 'teal' ? 'text-teal' : tone === 'amber' ? 'text-amber-ink' : 'text-ink')}>{value}</p>
      {sub && <p className="text-base leading-snug text-ink-2">{sub}</p>}
    </div>
  )
}

// ---------- Step 1: where ----------
export function WhereScreen({ p }: { p?: { from?: string } }) {
  const app = useApp()
  if (!app.s.draft) return <NoDraft />
  return <Where via={p?.from === 'review'} />
}
function Where({ via }: { via: boolean }) {
  const { app, d, patch, next } = useDraft()
  const [err, setErr] = useState('')
  const saved = PLACES.filter((x) => x.saved && x.id !== d.originId)
  const custom = d.destId && !saved.find((x) => x.id === d.destId) ? place(d.destId) : null
  const go = () => {
    if (!d.destId) return setErr('Choose where you are going.')
    if (d.destId === d.originId) return setErr('Your starting point and destination are the same. Choose a different destination.')
    next('where', via)
  }
  return (
    <Screen
      title="Where are you going?"
      eyebrow={flowTitle(d)}
      step={stepOf(d, 'where')}
      footer={<Button onClick={go}>{via ? 'Save and return to review' : 'Continue'}</Button>}
    >
      <Card>
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <PlaceBlock id={d.originId} label="Starting from" icon={<MapPin aria-hidden className="size-6" />} />
          </div>
          <LinkBtn label="Change starting point" onClick={() => app.go('search', { field: 'originId' })}>
            Change
          </LinkBtn>
        </div>
        {d.destId && (
          <div className="mt-3 flex justify-center border-t border-line pt-3">
            <button
              onClick={() => {
                patch({ originId: d.destId, destId: d.originId })
                app.announce('Starting point and destination swapped')
              }}
              className="flex min-h-11 items-center gap-2 rounded-xl px-3 text-lg font-bold text-teal hover:bg-teal-soft"
            >
              <ArrowUpDown aria-hidden className="size-5" /> Swap places
            </button>
          </div>
        )}
      </Card>

      <fieldset className="mt-6" aria-describedby={err ? 'where-err' : undefined}>
        <legend className="mb-3 text-xl font-bold text-ink">Going to</legend>
        <div className="space-y-3">
          {[...saved, ...(custom ? [custom] : [])].map((x) => (
            <Choice
              key={x.id}
              name="dest"
              checked={d.destId === x.id}
              onChange={() => {
                patch({ destId: x.id })
                setErr('')
              }}
              icon={x.saved ? <Star aria-hidden className="size-5" /> : <Flag aria-hidden className="size-5" />}
              title={x.name}
              sub={`${x.addr1}, ${x.addr2}${x.saved ? ' · Saved place' : ''}`}
            />
          ))}
        </div>
      </fieldset>
      {err && (
        <p id="where-err" role="alert" className="mt-3 flex gap-2 text-lg font-bold text-red-ink">
          <X aria-hidden className="mt-1 size-5 shrink-0" />
          {err}
        </p>
      )}
      <div className="mt-4 flex flex-wrap gap-2">
        <Button kind="secondary" icon={<Search aria-hidden className="size-5" />} onClick={() => app.go('search', { field: 'destId' })}>
          Search for another place
        </Button>
        {d.destId && (
          <Button kind="ghost" onClick={() => patch({ destId: '' })}>
            Clear destination
          </Button>
        )}
      </div>
    </Screen>
  )
}

export function SearchScreen({ p }: { p: { field: 'originId' | 'destId' } }) {
  const app = useApp()
  const [q, setQ] = useState('')
  if (!app.s.draft) return <NoDraft />
  const res = PLACES.filter((x) => (x.name + ' ' + x.addr1 + ' ' + x.addr2 + ' ' + x.short).toLowerCase().includes(q.trim().toLowerCase()))
  const pick = (id: string) => {
    app.set((s) => ({ ...s, draft: s.draft && { ...s.draft, [p.field]: id } }))
    app.announce(`${place(id).short} selected`)
    app.back()
  }
  return (
    <Screen title={p.field === 'originId' ? 'Choose starting point' : 'Search for a place'}>
      <label htmlFor="q" className="text-lg font-bold text-ink">
        Place name or address
      </label>
      <div className="relative mt-2">
        <Search aria-hidden className="pointer-events-none absolute top-1/2 left-4 size-6 -translate-y-1/2 text-ink-2" />
        <input
          id="q"
          autoComplete="off"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="For example, Main Street"
          className="min-h-14 w-full rounded-2xl border-2 border-ink-2 bg-white pr-14 pl-12 text-lg text-ink placeholder:text-ink-2 focus:border-teal focus:outline-none"
        />
        {q && (
          <button aria-label="Clear search" onClick={() => setQ('')} className="absolute top-1/2 right-2 grid size-11 -translate-y-1/2 place-items-center rounded-xl text-ink-2 hover:bg-canvas">
            <X aria-hidden className="size-6" />
          </button>
        )}
      </div>
      <p role="status" className="mt-3 text-base text-ink-2">
        {res.length === 0 ? 'No matching places' : `${res.length} ${res.length === 1 ? 'place' : 'places'}${q ? ' found' : ''}`}
      </p>
      {res.length === 0 ? (
        <Card className="mt-3">
          <p className="text-lg font-bold">We couldn't find "{q}".</p>
          <p className="mt-1 text-lg text-ink-2">Try a shorter name, or a street name. This prototype only includes a few sample places.</p>
        </Card>
      ) : (
        <ul className="mt-3 space-y-3">
          {res.map((x) => (
            <li key={x.id}>
              <button onClick={() => pick(x.id)} className="flex w-full items-start gap-3 rounded-2xl border border-line bg-white p-4 text-left hover:border-teal">
                {x.saved ? <Star aria-hidden className="mt-1 size-5 shrink-0 text-teal" /> : <MapPin aria-hidden className="mt-1 size-5 shrink-0 text-teal" />}
                <span className="min-w-0">
                  <span className="block text-lg leading-snug font-bold break-words text-ink">{x.name}</span>
                  <span className="block text-base leading-snug text-ink-2">
                    {x.addr1}, {x.addr2}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Screen>
  )
}

// ---------- Step 2: when ----------
export function WhenScreen({ p }: { p?: { from?: string } }) {
  const app = useApp()
  if (!app.s.draft) return <NoDraft />
  return <When via={p?.from === 'review'} />
}
function TimeSelect({ id, value, onChange, none, invalid, describedBy }: { id: string; value: number | null; onChange: (v: number | null) => void; none?: string; invalid?: boolean; describedBy?: string }) {
  return (
    <select
      id={id}
      value={value ?? ''}
      aria-invalid={invalid || undefined}
      aria-describedby={describedBy}
      onChange={(e) => onChange(e.target.value === '' ? null : Number(e.target.value))}
      className={cx('mt-2 min-h-14 w-full rounded-2xl border-2 bg-white px-4 text-lg font-bold text-ink focus:border-teal focus:outline-none', invalid ? 'border-red-ink' : 'border-ink-2')}
    >
      <option value="">{none ?? 'Choose a time'}</option>
      {TIME_OPTIONS.map((t) => (
        <option key={t} value={t}>
          {fmt(t)}
        </option>
      ))}
    </select>
  )
}
function When({ via }: { via: boolean }) {
  const { app, d, patch, next } = useDraft()
  const [errs, setErrs] = useState<Record<string, string>>({})
  const today = app.s.clock.date
  const days = Array.from({ length: 6 }, (_, i) => addDays('2026-10-08', i))
  const ret = d.kind === 'return'
  const validate = () => {
    const e: Record<string, string> = {}
    if (!d.date) e.date = 'Choose the day you are traveling.'
    if (ret) {
      if (d.departAt == null) e.time = 'Choose when you would like to be picked up.'
    } else {
      if (d.arriveBy == null) e.time = 'Choose the time you want to arrive by.'
      else if (d.appointment != null && d.arriveBy > d.appointment) e.time = `Your arrive-by time (${fmt(d.arriveBy)}) is after your appointment (${fmt(d.appointment)}). Choose an earlier time.`
    }
    setErrs(e)
    if (Object.keys(e).length) {
      app.announce(`${Object.keys(e).length} ${Object.keys(e).length === 1 ? 'thing needs' : 'things need'} attention`)
      return
    }
    next('when', via)
  }
  const tight = !ret && d.arriveBy != null && d.appointment != null && d.arriveBy <= d.appointment && d.appointment - d.arriveBy < 15
  return (
    <Screen
      title={ret ? 'When should we pick you up?' : 'When do you need to arrive?'}
      eyebrow={flowTitle(d)}
      step={stepOf(d, 'when')}
      footer={<Button onClick={validate}>{via ? 'Save and return to review' : 'Continue'}</Button>}
    >
      {Object.keys(errs).length > 0 && (
        <div className="mb-5">
          <Notice tone="error" title="Please check the items marked below" live>
            Everything else you entered is saved.
          </Notice>
        </div>
      )}
      {ret && (
        <div className="mb-5">
          <Card>
            <PlaceBlock id={d.originId} label="Pickup from" icon={<MapPin aria-hidden className="size-6" />} />
            <div className="mt-3 border-t border-line pt-3">
              <PlaceBlock id={d.destId} label="Going back to" icon={<Flag aria-hidden className="size-6" />} />
            </div>
          </Card>
        </div>
      )}
      <fieldset aria-describedby={errs.date ? 'e-date' : undefined}>
        <legend className="mb-1 text-xl font-bold text-ink">Day of travel</legend>
        <p className="mb-3 text-base text-ink-2">Today is {dayMed(today)}.</p>
        {errs.date && (
          <p id="e-date" className="mb-3 text-lg font-bold text-red-ink">
            {errs.date}
          </p>
        )}
        <div className="grid grid-cols-2 gap-3">
          {days.map((iso) => {
            const on = d.date === iso
            return (
              <label key={iso} className={cx('flex min-h-16 cursor-pointer items-center gap-3 rounded-2xl border-2 bg-white p-3 has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-teal', on ? 'border-teal bg-teal-soft/60' : errs.date ? 'border-red-ink' : 'border-line')}>
                <input type="radio" name="day" checked={on} onChange={() => { patch({ date: iso }); setErrs((e) => ({ ...e, date: '' })) }} className="size-5 shrink-0 accent-teal" />
                <span className="min-w-0 leading-tight">
                  <span className="block text-base font-semibold text-ink-2">{iso === addDays(today, 1) ? 'Tomorrow' : dayShort(iso).split(',')[0]}</span>
                  <span className="block text-lg font-bold text-ink">{dayShort(iso).split(', ')[1]}</span>
                </span>
              </label>
            )
          })}
        </div>
      </fieldset>

      {ret ? (
        <div className="mt-7">
          <label htmlFor="dep" className="text-xl font-bold text-ink">
            Pick me up from
          </label>
          <p className="text-base text-ink-2">You asked for this time on your outbound booking. The pickup will be a window, not an exact minute.</p>
          <TimeSelect id="dep" value={d.departAt} onChange={(v) => patch({ departAt: v })} invalid={!!errs.time} describedBy={errs.time ? 'e-time' : undefined} />
          {errs.time && <p id="e-time" className="mt-2 text-lg font-bold text-red-ink">{errs.time}</p>}
          <div className="mt-4">
            <Notice title="This is a separate prebooked trip">Your return is booked as its own trip. You can change or cancel it without affecting your trip to the hospital.</Notice>
          </div>
        </div>
      ) : (
        <>
          <div className="mt-7">
            <label htmlFor="appt" className="text-xl font-bold text-ink">
              Appointment time <span className="font-semibold text-ink-2">(optional)</span>
            </label>
            <p className="text-base text-ink-2">When your appointment starts.</p>
            <TimeSelect id="appt" value={d.appointment} none="No appointment" onChange={(v) => patch({ appointment: v })} />
          </div>
          <div className="mt-6">
            <label htmlFor="arr" className="text-xl font-bold text-ink">
              Arrive by
            </label>
            <p className="text-base text-ink-2">The latest time you want to get there. Leave time to check in.</p>
            <TimeSelect id="arr" value={d.arriveBy} onChange={(v) => { patch({ arriveBy: v }); setErrs((e) => ({ ...e, time: '' })) }} invalid={!!errs.time} describedBy={errs.time ? 'e-time' : undefined} />
            {errs.time && <p id="e-time" className="mt-2 text-lg font-bold text-red-ink">{errs.time}</p>}
            {d.appointment != null && d.arriveBy == null && (
              <button onClick={() => patch({ arriveBy: d.appointment! - 15 })} className="mt-3 min-h-12 rounded-xl border-2 border-teal px-4 text-lg font-bold text-teal hover:bg-teal-soft">
                Use {fmt(d.appointment - 15)} (15 minutes early)
              </button>
            )}
          </div>
          {tight && (
            <div className="mt-4">
              <Notice tone="warn" title="Not much time to check in">
                You'd arrive less than 15 minutes before your appointment. You can keep this, or choose an earlier time.
              </Notice>
            </div>
          )}
          {d.appointment != null && d.arriveBy != null && d.arriveBy < d.appointment && !tight && (
            <div className="mt-4">
              <Notice title={`Appointment ${fmt(d.appointment)} · Arrive by ${fmt(d.arriveBy)}`}>
                We'll plan your ride so you're expected to arrive before {fmt(d.arriveBy)}, giving you {d.appointment - d.arriveBy} minutes to check in.
              </Notice>
            </div>
          )}
        </>
      )}
    </Screen>
  )
}

// ---------- Step 3: needs ----------
export function NeedsScreen({ p }: { p?: { from?: string } }) {
  const app = useApp()
  if (!app.s.draft) return <NoDraft />
  return <NeedsStep via={p?.from === 'review'} />
}
export function NeedsForm({ needs, onChange, name = 'mob' }: { needs: Draft['needs']; onChange: (n: Draft['needs']) => void; name?: string }) {
  const opts: [Mobility, string, string, React.ReactNode][] = [
    ['rollator', 'I use a rollator (walker)', 'I walk to the vehicle with my rollator. It travels with me.', <Footprints key="r" aria-hidden className="size-6" />],
    ['wheelchair', 'I travel in my wheelchair', 'The vehicle needs a ramp or lift and a wheelchair space.', <Accessibility key="w" aria-hidden className="size-6" />],
    ['none', 'No mobility device', 'I walk without a device.', <Users key="n" aria-hidden className="size-6" />],
  ]
  return (
    <>
      <fieldset>
        <legend className="mb-3 text-xl font-bold text-ink">How do you get around?</legend>
        <div className="space-y-3">
          {opts.map(([v, t, sub, ic]) => (
            <Choice key={v} name={name} checked={needs.mobility === v} onChange={() => onChange({ ...needs, mobility: v })} title={t} sub={sub} icon={ic} />
          ))}
        </div>
      </fieldset>
      <Card className="mt-5">
        <Toggle checked={needs.extraTime} onChange={(v) => onChange({ ...needs, extraTime: v })} label="I need extra time to board" sub="The driver will expect you to take a few more minutes." />
        {needs.mobility !== 'wheelchair' && (
          <div className="border-t border-line">
            <Toggle checked={needs.transfer} onChange={(v) => onChange({ ...needs, transfer: v })} label="I can move into a vehicle seat" sub="With my rollator stored nearby." />
          </div>
        )}
      </Card>
    </>
  )
}
function NeedsStep({ via }: { via: boolean }) {
  const { app, d, patch, next } = useDraft()
  const changedSinceReview = d.reviewedSig && d.reviewedSig !== sig(d)
  return (
    <Screen
      title="What do you need for this ride?"
      eyebrow={flowTitle(d)}
      step={stepOf(d, 'needs')}
      footer={<Button onClick={() => next('needs', via)}>{via ? 'Save and return to review' : 'Continue'}</Button>}
    >
      <p className="-mt-2 mb-5 text-lg text-ink-2">We filled this in from your saved travel needs. Change anything that's different for this trip.</p>
      {changedSinceReview && (
        <div className="mb-5">
          <Notice tone="warn" title="This changes your arrangement" live>
            We'll need to find a ride that fits these needs. You'll review the new arrangement before anything is sent.
          </Notice>
        </div>
      )}
      <NeedsForm needs={d.needs} onChange={(n) => patch({ needs: n })} />
      <SectionTitle>People traveling with you</SectionTitle>
      <Card>
        <p className="text-lg text-ink">Anyone riding along, such as a companion or personal care attendant.</p>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <Stepper label="People traveling with you" value={d.needs.companions} onChange={(c) => patch({ needs: { ...d.needs, companions: c } })} />
          <p className="text-lg font-bold text-ink">{companionsLabel(d.needs.companions)}</p>
        </div>
      </Card>
      <div className="mt-4">
        <Notice title={app.s.emma.status === 'active' ? `${EMMA.name} gets updates, but isn't riding` : 'Sharing updates is separate'}>
          {app.s.emma.status === 'active'
            ? `${EMMA.name} receives trip updates. That doesn't add her as a passenger. Count her above only if she's riding with you.`
            : 'Someone receiving trip updates is not the same as riding with you. Only count people who will be in the vehicle.'}
        </Notice>
      </div>
    </Screen>
  )
}

// ---------- Step 4: proposal ----------
export function ProposalScreen({ p }: { p?: { from?: string } }) {
  const app = useApp()
  const [loading, setLoading] = useState(true)
  const d = app.s.draft
  const key = d ? sig(d) + app.s.noMatch : ''
  useEffect(() => {
    setLoading(true)
    const t = setTimeout(() => setLoading(false), app.s.prefs.reducedMotion ? 400 : 1100)
    return () => clearTimeout(t)
  }, [key])
  if (!d) return <NoDraft />
  const via = p?.from === 'review'
  if (loading)
    return (
      <Screen title="Finding a ride that fits" eyebrow={flowTitle(d)} step={stepOf(d, 'proposal')}>
        <div role="status" className="flex flex-col items-center gap-4 py-12 text-center">
          <Hourglass aria-hidden className="size-12 text-teal" />
          <p className="text-xl font-bold text-ink">Checking shared rides for {d.date ? dayMed(d.date) : 'your day'}…</p>
          <p className="text-lg text-ink-2">Looking for people going a similar way who can be picked up without making you late.</p>
        </div>
      </Screen>
    )
  const r = propose(d, app.s.noMatch)
  if (isFail(r)) return <NoMatchView d={d} r={r} />
  return <ProposalView d={d} pr={r} via={via} />
}

function NoMatchView({ d, r }: { d: Draft; r: NoMatch }) {
  const app = useApp()
  return (
    <Screen title="We couldn't find a shared ride that fits" eyebrow={flowTitle(d)} step={stepOf(d, 'proposal')}>
      <Notice tone="warn" title={r.title} live>
        {r.detail}
      </Notice>
      <Card className="mt-5">
        <h2 className="text-xl font-bold">What this means</h2>
        <ul className="mt-2 space-y-2 text-lg leading-snug text-ink">
          <li>• Nothing has been booked, and nothing about your account has changed.</li>
          <li>• We have not changed your travel needs to make a ride fit.</li>
          <li>• Your details are saved. You can adjust them and try again.</li>
        </ul>
      </Card>
      <SectionTitle>What you can do</SectionTitle>
      <div className="space-y-3">
        {r.reason === 'wheelchair' ? (
          <Button onClick={() => app.go('when', { from: 'review' })} icon={<Clock aria-hidden className="size-5" />}>Try a different time</Button>
        ) : (
          <Button onClick={() => app.go('when', { from: 'review' })} icon={<Clock aria-hidden className="size-5" />}>Change my arrive-by time</Button>
        )}
        <Button kind="secondary" onClick={() => app.go('when', { from: 'review' })} icon={<Calendar aria-hidden className="size-5" />}>Choose a different day</Button>
        <Button kind="secondary" onClick={() => app.go('contact', { topic: 'Finding a ride that fits my needs' })} icon={<Phone aria-hidden className="size-5" />}>Get help with this trip</Button>
      </div>
    </Screen>
  )
}

export function ProposalCore({ d, pr, compact }: { d: Pick<Draft, 'arriveBy' | 'appointment' | 'needs' | 'kind' | 'departAt' | 'destId' | 'originId'>; pr: Proposal; compact?: boolean }) {
  const ret = d.kind === 'return'
  return (
    <>
      <Card className="p-0">
        <div className="grid gap-0 divide-y divide-line">
          <div className="p-4">
            <div className="flex items-center gap-2 text-teal">
              <Clock aria-hidden className="size-5" />
              <span className="text-lg font-bold">Be ready</span>
            </div>
            <BigTime label="Proposed pickup window" value={range(pr.pickup)} sub={`Be at the entrance with your ${d.needs.mobility === 'rollator' ? 'rollator ' : ''}by ${fmt(pr.pickup[0])}. The vehicle can arrive any time in this window.`} tone="teal" />
          </div>
          <div className="p-4">
            <div className="flex items-center gap-2 text-ink">
              <Flag aria-hidden className="size-5" />
              <span className="text-lg font-bold">Arrive</span>
            </div>
            <BigTime label="Expected arrival (estimate)" value={range(pr.arrive)} />
            {!ret && d.arriveBy != null && (
              <p className="mt-2 flex items-start gap-2 text-lg leading-snug text-ink">
                <CheckCircle2 aria-hidden className="mt-1 size-5 shrink-0 text-teal" />
                <span>
                  Before your arrive-by time of <strong>{fmt(d.arriveBy)}</strong>
                  {d.appointment != null && <> · appointment at {fmt(d.appointment)}</>}
                </span>
              </p>
            )}
          </div>
        </div>
      </Card>

      <SectionTitle>What sharing changes</SectionTitle>
      <Card>
        {pr.others === 0 ? (
          <p className="text-lg leading-snug">No other riders are planned on this trip right now. Rides are shared, so this could change before your trip.</p>
        ) : (
          <ul className="space-y-3 text-lg leading-snug">
            <li className="flex gap-3">
              <Users aria-hidden className="mt-0.5 size-6 shrink-0 text-teal" />
              <span>
                <strong>{pr.others === 1 ? '1 other rider' : `${pr.others} other riders`}</strong> traveling in the same direction
              </span>
            </li>
            <li className="flex gap-3">
              <MapPin aria-hidden className="mt-0.5 size-6 shrink-0 text-teal" />
              <span>
                <strong>{stopsText(pr.stops)}</strong> before your drop-off{shareParts(pr).pickups ? `: ${shareParts(pr).pickups} shared pickup on Roosevelt Island, ${shareParts(pr).dropoffs} shared drop-offs on the Upper East Side` : ''}
              </span>
            </li>
            <li className="flex gap-3">
              <Timer aria-hidden className="mt-0.5 size-6 shrink-0 text-teal" />
              <span>
                About <strong>{pr.extra} more minutes</strong> than a sample direct ride
              </span>
            </li>
          </ul>
        )}
        <p className="mt-3 border-t border-line pt-3 text-base leading-snug text-ink-2">For privacy, we don't show other riders' names, addresses, or reasons for travel. They don't see yours either.</p>
      </Card>

      <SectionTitle>Your travel needs</SectionTitle>
      <Card>
        <p className="flex items-start gap-2 text-lg leading-snug font-bold text-teal-dark">
          <CheckCircle2 aria-hidden className="mt-1 size-5 shrink-0" />
          Included in this arrangement
        </p>
        <ul className="mt-2 space-y-1 text-lg leading-snug">
          {needsLines(d.needs).map((l) => (
            <li key={l}>• {l}</li>
          ))}
          <li>• {companionsLabel(d.needs.companions)}</li>
        </ul>
        <p className="mt-3 border-t border-line pt-3 text-base leading-snug text-ink-2">
          Planned vehicle: {pr.vehicle}{d.needs.mobility === 'wheelchair' ? ' with a reserved wheelchair space' : ', with room for your rollator'}.
        </p>
      </Card>

      {!compact && (
        <>
          <SectionTitle>Route</SectionTitle>
          {(['center', 'hospital'].includes(d.originId) && ['center', 'hospital'].includes(d.destId)) ? (
            <RouteMap reverse={ret} shared={pr.others > 0} label={`Illustrative map: from ${place(d.originId).short} over the Roosevelt Island Bridge into Queens${pr.others ? ', with shared stops on Roosevelt Island and the Upper East Side,' : ''} then over the Queensboro Bridge to ${place(d.destId).short}.`} />
          ) : (
            <Card><p className="text-lg text-ink-2">A map isn't available for this sample place. The journey summary below has the details.</p></Card>
          )}
          <ol className="mt-4 space-y-0 border-l-2 border-teal pl-5">
            {(ret
              ? [
                  [`Pickup at ${place(d.originId).short}`, range(pr.pickup)],
                  ...(pr.others ? [['Shared stops on the way', `${stopsText(pr.stops)} for other riders`]] : []),
                  ['Roosevelt Island Bridge onto the island', ''],
                  [`Drop-off at ${place(d.destId).short}`, `Expected ${range(pr.arrive)}`],
                ]
              : [
                  [`Pickup at ${place(d.originId).short}`, range(pr.pickup)],
                  ...(shareParts(pr).pickups ? [['Shared pickup on Roosevelt Island', 'Another rider gets on']] : []),
                  ['Roosevelt Island Bridge into Queens', ''],
                  ['Queensboro Bridge into Manhattan', ''],
                  ...(shareParts(pr).dropoffs ? [[`${shareParts(pr).dropoffs === 1 ? 'Shared drop-off' : `${shareParts(pr).dropoffs} shared drop-offs`} on the Upper East Side`, 'Other riders get off first']] : []),
                  [`Drop-off at ${place(d.destId).short}`, `Expected ${range(pr.arrive)}`],
                ]
            ).map(([a, b], i) => (
              <li key={i} className="relative pb-4">
                <span aria-hidden className="absolute top-1.5 -left-[1.95rem] size-3.5 rounded-full border-2 border-teal bg-white" />
                <p className="text-lg leading-snug font-bold">{a}</p>
                {b && <p className="text-base text-ink-2">{b}</p>}
              </li>
            ))}
          </ol>
        </>
      )}
    </>
  )
}

function ProposalView({ d, pr, via }: { d: Draft; pr: Proposal; via: boolean }) {
  const app = useApp()
  const accept = () => {
    app.set((s) => ({ ...s, draft: s.draft && { ...s.draft, reviewedSig: sig(s.draft) } }))
    if (via) app.back()
    else app.go('review')
  }
  return (
    <Screen
      title="Review the suggested shared ride"
      eyebrow={flowTitle(d)}
      step={stepOf(d, 'proposal')}
      footer={
        <>
          <Button onClick={accept}>Continue with this arrangement</Button>
          <div className="grid grid-cols-2 gap-2">
            <Button kind="secondary" onClick={() => app.go(d.mode === 'return' ? 'when' : 'when', { from: 'review' })}>Change my trip</Button>
            <Button kind="ghost" onClick={() => app.go('contact', { topic: 'Questions about my shared arrangement' })}>Get help</Button>
          </div>
        </>
      }
    >
      <p className="-mt-2 mb-4 text-lg leading-snug text-ink-2">
        {d.date && dayLong(d.date)}. {place(d.originId).short} to {place(d.destId).short}. Times are estimates.
      </p>
      <ProposalCore d={d} pr={pr} />
      <div className="mt-4">
        <Notice title="Nothing is booked yet">On the next screen you'll check every detail before sending your request.</Notice>
      </div>
    </Screen>
  )
}

// ---------- Step 5: review & submit ----------
export function ReviewScreen() {
  const app = useApp()
  const d = app.s.draft
  if (!d) return <NoDraft />
  return <Review d={d} />
}
function SumRow({ label, children, edit, icon }: { label: string; children: React.ReactNode; edit?: () => void; icon: React.ReactNode }) {
  return (
    <Row icon={icon} label={label} action={edit && <LinkBtn label={`Edit ${label.toLowerCase()}`} onClick={edit}>Edit</LinkBtn>}>
      {children}
    </Row>
  )
}
function Review({ d }: { d: Draft }) {
  const app = useApp()
  const { s } = app
  const stale = d.reviewedSig !== sig(d)
  const r = propose(d, s.noMatch)
  const pr = !isFail(r) ? r : null
  const editing = d.mode === 'edit'
  const orig = editing ? s.trips.find((t) => t.id === d.tripId) : undefined
  const unchanged = editing && orig && sig(orig) === sig(d)
  const ed = (name: string) => () => app.go(name, { from: 'review' })
  return (
    <Screen
      title={editing ? 'Change your trip' : 'Review and send your request'}
      eyebrow={flowTitle(d)}
      step={stepOf(d, 'review')}
      footer={
        stale ? (
          <Button onClick={() => app.go('proposal', { from: 'review' })} icon={<RouteIcon aria-hidden className="size-5" />}>
            Review updated arrangement
          </Button>
        ) : unchanged ? (
          <Button kind="secondary" onClick={() => app.back()}>No changes — go back</Button>
        ) : (
          <>
            <Button onClick={() => submitDraft(app)} busy={s.submitting} aria-describedby="send-note">
              {s.submitting ? 'Sending…' : s.submitError ? 'Try sending again' : editing ? 'Send change request' : 'Send ride request'}
            </Button>
            <p id="send-note" className="text-center text-base text-ink-2">
              {editing ? 'Your current booking stays in place until the change is confirmed.' : "This sends a request. You'll see when it's confirmed."}
            </p>
          </>
        )
      }
    >
      {s.submitError && (
        <div className="mb-5">
          <Notice tone="error" title={s.offline ? 'No internet connection' : 'Your request was not sent'} live>
            We couldn't reach the booking service. Your details are saved on this phone. {s.offline ? 'When the connection is back, ' : ''}Tap "Try sending again". Only one request will be made.
          </Notice>
        </div>
      )}
      {!s.submitError && s.offline && (
        <div className="mb-5">
          <Notice tone="warn" title="You're offline">You can review your details. Sending needs a connection.</Notice>
        </div>
      )}
      {stale && (
        <div className="mb-5">
          <Notice tone="warn" title="Your trip details changed" live>
            The previous arrangement no longer applies{d.needs.mobility === 'wheelchair' ? ' — it did not include a wheelchair space' : ''}. Review the updated arrangement before sending.
          </Notice>
        </div>
      )}
      {editing && orig && !stale && !unchanged && pr && (
        <div className="mb-5">
          <Notice title="What's changing">
            Pickup {range(orig.proposal.pickup)} → <strong>{range(pr.pickup)}</strong>. Expected arrival {range(orig.proposal.arrive)} → <strong>{range(pr.arrive)}</strong>.
          </Notice>
        </div>
      )}
      <Card className="divide-y divide-line py-1">
        <SumRow label="From" icon={<MapPin aria-hidden className="size-6" />} edit={d.kind === 'return' ? undefined : ed('where')}>
          <span className="font-bold break-words">{place(d.originId).name}</span>
          <br />
          <span className="text-ink-2">{place(d.originId).addr1}, {place(d.originId).addr2}</span>
        </SumRow>
        <SumRow label="To" icon={<Flag aria-hidden className="size-6" />} edit={d.kind === 'return' ? undefined : ed('where')}>
          <span className="font-bold break-words">{place(d.destId).name}</span>
          <br />
          <span className="text-ink-2">{place(d.destId).addr1}, {place(d.destId).addr2}</span>
        </SumRow>
        <SumRow label="Date" icon={<Calendar aria-hidden className="size-6" />} edit={ed('when')}>
          <span className="font-bold">{d.date ? dayLong(d.date) : 'Not chosen'}</span>
        </SumRow>
        {d.kind === 'return' ? (
          <SumRow label="Pickup requested from" icon={<Clock aria-hidden className="size-6" />} edit={ed('when')}>
            <span className="font-bold">{d.departAt != null ? fmt(d.departAt) : 'Not chosen'}</span>
          </SumRow>
        ) : (
          <SumRow label="Arrive by" icon={<Clock aria-hidden className="size-6" />} edit={ed('when')}>
            <span className="font-bold">{d.arriveBy != null ? fmt(d.arriveBy) : 'Not chosen'}</span>
            {d.appointment != null && <span className="block text-ink-2">Appointment at {fmt(d.appointment)}</span>}
          </SumRow>
        )}
        {pr && !stale && (
          <SumRow label="Suggested shared ride" icon={<Car aria-hidden className="size-6" />} edit={ed('proposal')}>
            <span className="block">Pickup window <strong>{range(pr.pickup)}</strong></span>
            <span className="block">Expected arrival <strong>{range(pr.arrive)}</strong></span>
            <span className="block text-ink-2">{pr.others ? `${pr.others} other ${pr.others === 1 ? 'rider' : 'riders'}, ${stopsText(pr.stops)}, about ${pr.extra} more minutes` : 'No other riders planned yet'}</span>
          </SumRow>
        )}
        {stale && (
          <SumRow label="Suggested shared ride" icon={<Car aria-hidden className="size-6" />}>
            <Pill tone="amber">Needs a new review</Pill>
          </SumRow>
        )}
        <SumRow label="Travel needs" icon={<Accessibility aria-hidden className="size-6" />} edit={ed('needs')}>
          {needsLines(d.needs).map((l) => (
            <span key={l} className="block">{l}</span>
          ))}
        </SumRow>
        <SumRow label="People traveling with you" icon={<Users aria-hidden className="size-6" />} edit={ed('needs')}>
          {companionsLabel(d.needs.companions)}
        </SumRow>
      </Card>
      {pr && !stale && d.kind !== 'return' && pr.stops > 0 && (
        <div className="mt-4">
          <SharingCard v={planShare(pr, d.arriveBy, d.appointment)} onSetAppt={(m) => app.set((x) => (x.draft ? { ...x, draft: { ...x.draft, appointment: m } } : x))} />
        </div>
      )}
      <Card className="mt-4">
        <p className="text-lg font-bold">Fare</p>
        <p className="text-lg leading-snug text-ink-2">Your usual Access-A-Ride fare. This concept doesn't change your fare arrangement.</p>
      </Card>
    </Screen>
  )
}

// One submission per requestKey. Repeated taps, retries after failure, or double clicks never create a second trip.
export function submitDraft(app: Ctx) {
  const s0 = app.get()
  const d = s0.draft
  if (!d || s0.submitting) return
  const existing = s0.trips.find((t) => t.requestKey === d.requestKey || t.pending?.requestKey === d.requestKey)
  if (existing) return app.replace('submitted', { tripId: existing.id })
  app.set((s) => ({ ...s, submitting: true, submitError: false }))
  app.announce('Sending your request')
  setTimeout(() => {
    const s = app.get()
    if (s.offline) {
      app.set((x) => ({ ...x, submitting: false, submitError: true }))
      app.announce('Your request was not sent. No connection. Your details are saved.')
      return
    }
    const r = propose(d, s.noMatch)
    if (isFail(r)) {
      app.set((x) => ({ ...x, submitting: false }))
      return app.go('proposal', { from: 'review' })
    }
    const now = 'Oct 7, ' + fmt(s.clock.min)
    const id = d.mode === 'edit' ? d.tripId! : `trip-${d.requestKey}`
    app.set((x) => {
      if (x.trips.some((t) => t.requestKey === d.requestKey || t.pending?.requestKey === d.requestKey)) return { ...x, submitting: false }
      if (d.mode === 'edit') {
        return {
          ...x,
          submitting: false,
          trips: x.trips.map((t) => (t.id === d.tripId ? { ...t, pending: { draft: d, proposal: r, requestKey: d.requestKey }, updated: now } : t)),
        }
      }
      const t: Trip = {
        id, requestKey: d.requestKey, kind: d.kind, linkedId: d.mode === 'return' ? d.tripId : undefined,
        originId: d.originId, destId: d.destId, date: d.date!, appointment: d.appointment, arriveBy: d.arriveBy, departAt: d.departAt,
        needs: d.needs, proposal: r, status: 'requested', help: 'none', updated: now,
      }
      const trips = x.trips.map((o) => (d.mode === 'return' && o.id === d.tripId ? { ...o, linkedId: id } : o))
      return { ...x, submitting: false, trips: [...trips, t] }
    })
    app.announce('Request received. Waiting for confirmation.')
    app.replace('submitted', { tripId: id })
  }, 1300)
}

export function SubmittedScreen({ p }: { p: { tripId: string } }) {
  const app = useApp()
  const t = app.s.trips.find((x) => x.id === p.tripId)
  if (!t) return <NoDraft />
  const changing = !!t.pending
  const confirmed = !changing && t.status !== 'requested'
  const pr = t.pending?.proposal ?? t.proposal
  const finish = () => {
    app.set((s) => ({ ...s, draft: null }))
    app.switchTab('trips', [{ name: 'trips' }, { name: 'trip', p: { id: t.id } }])
  }
  return (
    <Screen
      back={false}
      title={confirmed ? (t.kind === 'return' ? 'Your return trip is confirmed' : 'Your ride is confirmed') : changing ? 'Change request received' : 'Request received'}
      footer={
        <>
          <Button onClick={finish}>View trip details</Button>
          {confirmed && t.kind === 'outbound' && !t.linkedId && (
            <Button kind="secondary" onClick={() => { app.set((s) => ({ ...s, draft: null })); startBooking(app, 'return', t) }}>Add a return trip</Button>
          )}
          <Button kind="ghost" onClick={() => { app.set((s) => ({ ...s, draft: null })); app.switchTab('home', [{ name: 'home' }]) }}>Go to Home</Button>
        </>
      }
    >
      <div role="status" aria-live="polite">
        <ol className="mb-5 grid grid-cols-2 gap-2" aria-label="Request progress">
          <li className="flex items-center gap-2 rounded-xl bg-teal-soft p-3 text-lg font-bold text-teal-dark">
            <CheckCircle2 aria-hidden className="size-6" /> Sent
          </li>
          <li className={cx('flex items-center gap-2 rounded-xl p-3 text-lg font-bold', confirmed ? 'bg-teal-soft text-teal-dark' : 'border-2 border-dashed border-line text-ink-2')}>
            {confirmed ? <CheckCircle2 aria-hidden className="size-6" /> : <Hourglass aria-hidden className="size-6" />} {confirmed ? 'Confirmed' : 'Confirming'}
          </li>
        </ol>
        {confirmed ? (
          <Notice tone="success" title={`Booked for ${dayMed(t.date)}`}>We'll send you a reminder the evening before, and again when the vehicle is on the way.</Notice>
        ) : (
          <Notice title={changing ? 'Your current booking is still in place' : 'Not confirmed yet'}>
            {changing ? "We're checking the change. If it can't be made, your original trip stays as it is." : "We're checking your request. This usually takes a moment. You'll see a message here and on Home when it's confirmed."}
          </Notice>
        )}
      </div>
      <Card className="mt-5">
        <BigTime label="Proposed pickup window" value={range(pr.pickup)} tone="teal" />
        <div className="mt-3 border-t border-line pt-3">
          <BigTime label="Expected arrival (estimate)" value={range(pr.arrive)} />
        </div>
        <p className="mt-3 border-t border-line pt-3 text-lg leading-snug">
          {place(t.originId).short} → {place(t.destId).short}
          <br />
          <span className="text-ink-2">{dayLong(t.pending?.draft.date ?? t.date)}</span>
        </p>
        <p className="mt-2 text-base text-ink-2">Reference {t.id.slice(-6).toUpperCase()}</p>
      </Card>
      {app.s.offline && (
        <div className="mt-4">
          <Notice tone="warn" title="Waiting for connection">We'll update this when you're back online.</Notice>
        </div>
      )}
      {!confirmed && <p className="mt-4 text-base text-ink-2">{STATUS_LABEL.requested}.</p>}
    </Screen>
  )
}

export type { AppState }
export { Pencil, WifiOff }
