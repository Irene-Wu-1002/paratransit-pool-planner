import { FindPickupBtn, TripLiveStatus } from './guidance'
import { ReturnToRide, EmmaRide, resetRideView } from './ridescreens'
import { rideActive, isPreBoard, derive } from './ride'
import { canTrack, startTracking, trackStart, focusTrip } from './rideActions'
import { useState, type ReactNode } from 'react'
import {
  MapPin, Flag, Clock, Calendar, Users, Accessibility, Car, Phone, MessageSquare, Repeat, Plus, CalendarX, Pause, Play, Bell, Eye, ShieldCheck,
  UserRound, Type, Info, Star, HeartHandshake, CheckCircle2, CircleHelp, ArrowRight, Pencil, X, WifiOff, Hourglass, BookOpen, LogOut, Navigation, FlaskConical,
} from 'lucide-react'
import { useApp, Screen, Button, Card, Row, Notice, Choice, Toggle, LinkBtn, Pill, SectionTitle, NavRow, Dialog, cx, type Ctx } from './ui'
import RouteMap from './RouteMap'
import { startBooking, PlaceBlock, BigTime, NeedsForm } from './booking'
import {
  PLACES, place, fmt, range, dayLong, dayMed, dayShort, addDays, relDay, needsLines, companionsLabel, expectedArrive, STATUS_LABEL, AMY, EMMA, DRIVER, WEEKDAYS, TIME_OPTIONS, schedPickup,
  type Trip, type Series, type AppState,
} from './data'

const ACTIVE: Trip['status'][] = ['requested', 'confirmed', 'onway', 'arrived', 'onboard']
export const upcoming = (s: AppState) =>
  s.trips.filter((t) => ACTIVE.includes(t.status)).sort((a, b) => (a.date + (a.proposal.pickup[0] + 10000)).localeCompare(b.date + (b.proposal.pickup[0] + 10000)))
const arrText = (s: AppState, t: Trip) => (focusTrip(s)?.id === t.id && rideActive(s.ride) ? `about ${fmt(Math.round(derive(s).arrival))}` : range(expectedArrive(t)))
const lastUpdated = (s: AppState) => 'Last updated ' + fmt(s.clock.min) + ' — not live'

function statusTone(t: Trip): 'teal' | 'amber' | 'grey' | 'red' {
  if (t.delayed && ACTIVE.includes(t.status)) return 'amber'
  if (t.status === 'requested' || t.pending) return 'amber'
  if (t.status === 'cancelled') return 'red'
  if (t.status === 'completed') return 'grey'
  return 'teal'
}
function statusText(t: Trip) {
  if (t.pending) return 'Change requested'
  if (t.delayed && ACTIVE.includes(t.status) && t.status !== 'requested') return 'Running late'
  if (t.status === 'requested') return 'Waiting for confirmation'
  return STATUS_LABEL[t.status]
}

export function OfflineBar() {
  const { s } = useApp()
  if (!s.offline) return null
  return (
    <div role="status" className="flex items-center gap-2 bg-ink px-5 py-2 text-base font-bold text-white">
      <WifiOff aria-hidden className="size-5 shrink-0" /> No connection. Showing information from {fmt(s.clock.min)}.
    </div>
  )
}

// ---------- Intro ----------
export function IntroScreen() {
  const app = useApp()
  return (
    <div className="flex flex-1 flex-col overflow-y-auto bg-canvas px-5 pt-10 pb-6">
      <Logo />
      <p className="mt-2 inline-flex w-fit rounded-md border border-line bg-white px-2 py-1 text-sm font-semibold text-ink-2">Cornell Tech research prototype</p>
      <h1 tabIndex={-1} className="mt-8 text-[2rem] leading-tight font-extrabold tracking-[-0.02em] text-ink outline-none">
        Shared rides, explained clearly.
      </h1>
      <p className="mt-4 text-xl leading-snug text-ink-2">See when to be ready, when you're expected to arrive, and who else is riding along — before you agree.</p>
      <ul className="mt-8 space-y-4 text-lg leading-snug">
        {[
          [Clock, 'Know your pickup window and expected arrival'],
          [Accessibility, 'Your travel needs come with every booking'],
          [HeartHandshake, 'Share updates with family, only if you choose'],
        ].map(([I, t]: any) => (
          <li key={t} className="flex items-start gap-3">
            <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-teal-soft text-teal"><I aria-hidden className="size-6" /></span>
            <span className="pt-2">{t}</span>
          </li>
        ))}
      </ul>
      <div className="mt-auto pt-10">
        <Button onClick={() => app.set((s) => ({ ...s, introSeen: true }))} icon={<ArrowRight aria-hidden className="size-5" />}>
          Continue as Amy
        </Button>
        <p className="mt-3 text-center text-base text-ink-2">Uses fictional sample data. Not an official MTA app.</p>
      </div>
    </div>
  )
}
export function Logo({ light }: { light?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <svg aria-hidden viewBox="0 0 32 32" className="size-9">
        <rect width="32" height="32" rx="9" fill={light ? '#fff' : '#006B63'} />
        <circle cx="11" cy="16" r="5" fill="none" stroke={light ? '#006B63' : '#fff'} strokeWidth="3" />
        <circle cx="21" cy="16" r="5" fill="none" stroke={light ? '#112747' : '#9FE0D7'} strokeWidth="3" />
      </svg>
      <span className={cx('text-xl font-extrabold tracking-[-0.01em]', light ? 'text-white' : 'text-ink')}>Paratransit Pool</span>
    </div>
  )
}

// ---------- Home ----------
export function HomeScreen() {
  const app = useApp()
  const { s } = app
  const next = upcoming(s)[0]
  const greet = s.clock.min < 12 * 60 ? 'Good morning' : s.clock.min < 17 * 60 ? 'Good afternoon' : 'Good evening'
  const notes = s.notes.filter((n) => !n.read).slice(-2).reverse()
  const pendingSeries = s.series.filter((x) => x.status === 'pending')
  return (
    <Screen title={`${greet}, ${AMY.name}`} back={false} help={false} eyebrow={dayMed(s.clock.date)}>
      <ReturnToRide />
      {notes.map((n) => (
        <div key={n.id} className="mb-3">
          <Notice tone={n.tone} title={n.title}>
            <p>{n.body}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {next && <LinkBtn onClick={() => (rideActive(s.ride) ? app.go('ride') : app.go('trip', { id: next.id }))}>{rideActive(s.ride) ? 'Open ride' : 'View trip'}</LinkBtn>}
              <LinkBtn onClick={() => app.set((x) => ({ ...x, notes: x.notes.map((y) => (y.id === n.id ? { ...y, read: true } : y)) }))} label={`Dismiss message: ${n.title}`}>Dismiss</LinkBtn>
            </div>
          </Notice>
        </div>
      ))}

      {next ? <TripCard t={next} big /> : (
        <Card className="bg-white">
          <div className="flex items-start gap-3">
            <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-canvas text-ink-2"><Calendar aria-hidden className="size-6" /></span>
            <div>
              <h2 className="text-xl font-bold">No rides booked</h2>
              <p className="mt-1 text-lg leading-snug text-ink-2">When you book a ride, it will show here with your pickup window and expected arrival.</p>
            </div>
          </div>
        </Card>
      )}

      <div className="mt-5">
        <button
          onClick={() => startBooking(app, 'new')}
          className="flex min-h-20 w-full items-center justify-between gap-3 rounded-2xl bg-teal px-5 py-4 text-left text-white shadow-[0_6px_16px_-8px_rgba(0,107,99,.6)] hover:bg-teal-dark"
        >
          <span>
            <span className="block text-2xl font-extrabold">Book a ride</span>
            <span className="block text-base text-white/90">Tell us where and when you need to arrive</span>
          </span>
          <ArrowRight aria-hidden className="size-7 shrink-0" />
        </button>
      </div>

      <SectionTitle>Your saved places</SectionTitle>
      <div className="space-y-3">
        <PlaceShortcut id="hospital" onClick={() => startBooking(app, 'new', undefined, { originId: 'center', destId: 'hospital' })} />
        <PlaceShortcut id="center" onClick={() => startBooking(app, 'new', undefined, { originId: 'hospital', destId: 'center' })} />
      </div>

      {pendingSeries.length > 0 && (
        <div className="mt-5">
          <Notice title="Repeating trip request under review">
            {pendingSeries[0].days.join(', ')} from {dayShort(pendingSeries[0].start)}. We'll let you know when it's active.
          </Notice>
        </div>
      )}
    </Screen>
  )
}
function PlaceShortcut({ id, onClick }: { id: string; onClick: () => void }) {
  const p = place(id)
  return (
    <button onClick={onClick} className="flex w-full items-start gap-3 rounded-2xl border border-line bg-white p-4 text-left hover:border-teal">
      <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-teal-soft text-teal"><Star aria-hidden className="size-5" /></span>
      <span className="min-w-0 flex-1">
        <span className="block text-base font-semibold text-teal">Ride to</span>
        <span className="block text-lg leading-snug font-bold break-words text-ink">{p.short}</span>
        <span className="block text-base text-ink-2">{p.addr1}</span>
      </span>
      <ArrowRight aria-hidden className="mt-3 size-6 shrink-0 text-teal" />
    </button>
  )
}

const PICKUP_OK = ['requested', 'confirmed', 'onway', 'arrived']
export function TripCard({ t, big }: { t: Trip; big?: boolean }) {
  const app = useApp()
  const rel = relDay(t.date, app.s.clock.date)
  const arr = expectedArrive(t)
  // While the ride is live, show the same estimate as the ride screen instead of the booked window.
  const live = focusTrip(app.s)?.id === t.id && rideActive(app.s.ride) && !['completed', 'cancelled'].includes(t.status)
  const liveArr = live ? `about ${fmt(Math.round(derive(app.s).arrival))}` : null
  return (
    <div className={cx('rounded-2xl border bg-white shadow-[0_1px_2px_rgba(17,39,71,.05)]', t.delayed && ACTIVE.includes(t.status) ? 'border-amber-line border-2' : 'border-line')}>
      <button onClick={() => app.go('trip', { id: t.id })} className="block w-full rounded-2xl p-4 text-left hover:bg-canvas/60">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-base font-bold text-ink-2">
            {big ? 'Next ride · ' : ''}
            {rel ? `${rel}, ` : ''}
            {dayShort(t.date)}
          </p>
          <Pill tone={statusTone(t)}>{statusText(t)}</Pill>
        </div>
        <p className="mt-2 text-xl leading-snug font-bold break-words text-ink">
          {t.kind === 'return' ? 'Return to ' : 'To '}
          {place(t.destId).short}
        </p>
        {t.status !== 'cancelled' && (
          <div className={cx('mt-3 grid gap-3', big ? 'grid-cols-1 min-[360px]:grid-cols-2' : 'grid-cols-2')}>
            <div>
              <p className="text-base font-semibold text-ink-2">Scheduled pickup</p>
              <p className={cx('font-extrabold text-teal tabular-nums', big ? 'text-2xl' : 'text-xl')}>{fmt(schedPickup(t))}</p>
              <p className="text-base text-ink-2 tabular-nums">Window {range(t.proposal.pickup)}</p>
            </div>
            <div>
              <p className="text-base font-semibold text-ink-2">Expected arrival</p>
              <p className={cx('font-extrabold tabular-nums', big ? 'text-2xl' : 'text-xl', t.delayed ? 'text-amber-ink' : 'text-ink')}>{liveArr ?? range(arr)}</p>
            </div>
          </div>
        )}
        <span className="mt-3 flex items-center gap-1 text-lg font-bold text-teal">
          View trip <ArrowRight aria-hidden className="size-5" />
        </span>
      </button>
      <TrackEntry t={t} inCard />
      {PICKUP_OK.includes(t.status) && !t.pending && <div className={cx('px-4 pb-4', !canTrack(app.s, t) && 'border-t border-line pt-3')}><FindPickupBtn tripId={t.id} /></div>}
    </div>
  )
}

// Tracking opens 15 minutes before the scheduled pickup on the shared demo clock, and switches on by itself.
export function TrackEntry({ t, inCard }: { t: Trip; inCard?: boolean }) {
  const app = useApp()
  const { s } = app
  if (!['confirmed', 'onway', 'arrived', 'onboard'].includes(t.status) || t.pending) return null
  const start = trackStart(t)
  const isFocus = focusTrip(s)?.id === t.id
  const open = canTrack(s, t)
  const pad = inCard ? 'border-t border-line px-4 pt-3 pb-4' : 'mb-4'
  const goRide = (preview: boolean) => {
    if (preview) resetRideView()
    app.set((x) => startTracking(x, preview))
    app.go('ride')
    app.announce(t.status === 'onboard' ? 'Opening your live ride' : 'Your vehicle is on the way')
  }
  if (open) {
    const onboard = !isPreBoard(s.ride.phase)
    return (
      <div className={pad}>
        <button onClick={() => goRide(false)} className="flex min-h-16 w-full items-center gap-3 rounded-2xl bg-blue px-4 py-3 text-left text-white shadow-[0_8px_20px_-12px_rgba(45,108,223,.9)] hover:brightness-110">
          <span className="relative grid size-11 shrink-0 place-items-center rounded-full bg-white/20">
            <span aria-hidden className="pulse-ring absolute inset-0 rounded-full bg-white/30" />
            <Navigation aria-hidden className="relative size-6" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-xl leading-tight font-extrabold">{onboard ? 'Open live ride' : 'Track my vehicle'}</span>
            <span className="block text-base text-white/90">{s.ride.phase === 'arrived' || ['code', 'wrongCode', 'verifyHelp', 'verified'].includes(s.ride.phase) ? 'Your vehicle has arrived' : onboard ? 'See your route and arrival' : 'Live location, simulated'}</span>
          </span>
          <ArrowRight aria-hidden className="size-6 shrink-0" />
        </button>
      </div>
    )
  }
  const sameDay = s.clock.date === t.date
  return (
    <div className={pad}>
      <p className="flex items-start gap-2 rounded-xl bg-canvas px-3 py-2.5 text-lg leading-snug">
        <Navigation aria-hidden className="mt-0.5 size-5 shrink-0 text-ink-2" />
        <span>Vehicle tracking available at <strong className="tabular-nums">{fmt(start)}</strong>{!sameDay && <> on {dayShort(t.date)}</>}</span>
      </p>
      {isFocus && (
        <button onClick={() => goRide(true)} className="mt-2 flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-ink-2/40 px-3 text-base font-semibold text-ink-2 hover:bg-canvas">
          <FlaskConical aria-hidden className="size-4" /> Prototype: preview 15 minutes before pickup
        </button>
      )}
    </div>
  )
}

// ---------- My trips ----------
export function TripsScreen({ p }: { p?: { tab?: string } }) {
  const app = useApp()
  const { s } = app
  const [tab, setTab] = useState<string>(p?.tab ?? 'up')
  const up = upcoming(s)
  const past = s.trips.filter((t) => !ACTIVE.includes(t.status)).sort((a, b) => b.date.localeCompare(a.date))
  const series = s.series.filter((x) => x.status !== 'cancelled')
  const tabs: [string, string, number][] = [['up', 'Upcoming', up.length], ['past', 'Past', past.length], ['rep', 'Repeating', series.length]]
  return (
    <Screen title="My trips" back={false} help={false}>
      <div role="tablist" aria-label="Trip lists" className="grid grid-cols-3 gap-1 rounded-2xl bg-white p-1 ring-1 ring-line">
        {tabs.map(([k, l, n]) => (
          <button
            key={k}
            role="tab"
            id={`tab-${k}`}
            aria-selected={tab === k}
            aria-controls={`panel-${k}`}
            onClick={() => setTab(k)}
            className={cx('min-h-12 rounded-xl px-1 text-base leading-tight font-bold', tab === k ? 'bg-teal text-white' : 'text-ink hover:bg-canvas')}
          >
            {l}
            <span className="sr-only">, {n}</span>
          </button>
        ))}
      </div>
      {s.offline && <p className="mt-3 text-base font-semibold text-ink-2">{lastUpdated(s)}</p>}
      <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`} className="mt-5 space-y-3">
        {tab === 'up' &&
          (up.length ? up.map((t) => <TripCard key={t.id} t={t} />) : <Empty icon={<Calendar className="size-6" />} title="No upcoming rides" body="Rides you book will appear here." action={<Button onClick={() => { app.switchTab('home'); startBooking(app, 'new') }}>Book a ride</Button>} />)}
        {tab === 'past' && (past.length ? past.map((t) => <TripCard key={t.id} t={t} />) : <Empty icon={<Clock className="size-6" />} title="No past rides" body="Completed and cancelled rides appear here." />)}
        {tab === 'rep' && (
          <>
            {series.length ? series.map((x) => <SeriesCard key={x.id} x={x} />) : <Empty icon={<Repeat className="size-6" />} title="No repeating trips" body="Going somewhere on the same days each week? Ask for a repeating trip instead of booking each one." />}
            <Button kind="secondary" icon={<Plus aria-hidden className="size-5" />} onClick={() => app.go('series-new')}>Set up a repeating trip</Button>
          </>
        )}
      </div>
    </Screen>
  )
}
function Empty({ icon, title, body, action }: { icon: ReactNode; title: string; body: string; action?: ReactNode }) {
  return (
    <Card className="text-center">
      <span aria-hidden className="mx-auto grid size-12 place-items-center rounded-xl bg-canvas text-ink-2">{icon}</span>
      <h2 className="mt-3 text-xl font-bold">{title}</h2>
      <p className="mt-1 text-lg leading-snug text-ink-2">{body}</p>
      {action && <div className="mt-4">{action}</div>}
    </Card>
  )
}

// ---------- Trip detail ----------
const STAGES: [Trip['status'], string][] = [['confirmed', 'Scheduled'], ['onway', 'On the way'], ['arrived', 'Arrived'], ['onboard', 'On board'], ['completed', 'Completed']]
export function TripScreen({ p }: { p: { id: string } }) {
  const app = useApp()
  const { s } = app
  const t = s.trips.find((x) => x.id === p.id)
  const [cancelOpen, setCancelOpen] = useState(false)
  const [scope, setScope] = useState<'this' | 'both'>('this')
  const [readyMsg, setReadyMsg] = useState(false)
  const [callOpen, setCallOpen] = useState(false)
  if (!t) return <Screen title="Trip not found"><Button onClick={() => app.switchTab('trips')}>Go to My trips</Button></Screen>
  const linked = t.linkedId ? s.trips.find((x) => x.id === t.linkedId && ACTIVE.includes(x.status)) : undefined
  const active = ACTIVE.includes(t.status)
  const before = t.status === 'requested' || t.status === 'confirmed'
  const live = ['onway', 'arrived', 'onboard'].includes(t.status)
  const arr = expectedArrive(t)
  const stageIdx = STAGES.findIndex(([k]) => k === t.status)
  const ret = t.kind === 'return'
  const isMapPair = ['center', 'hospital'].includes(t.originId) && ['center', 'hospital'].includes(t.destId)
  const veh = t.status === 'onway' ? 'queens' : t.status === 'arrived' ? 'pickup' : t.status === 'onboard' ? 'bridge' : t.status === 'completed' ? 'dest' : 'none'
  const doCancel = () => {
    const ids = scope === 'both' && linked ? [t.id, linked.id] : [t.id]
    app.set((x) => ({
      ...x,
      trips: x.trips.map((y) => (ids.includes(y.id) ? { ...y, status: 'cancelled', pending: undefined, delayed: false } : y)),
      notes: [...x.notes, { id: 'n' + x.seq, tone: 'info', title: ids.length > 1 ? 'Both trips cancelled' : `${y(t)} cancelled`, body: `${dayMed(t.date)}. ${ids.length > 1 ? 'Your trip there and your return are cancelled.' : linked ? `Your ${linked.kind === 'return' ? 'return trip' : 'trip there'} is still booked.` : ''}`, read: false }],
      seq: x.seq + 1,
    }))
    setCancelOpen(false)
    app.announce(ids.length > 1 ? 'Both trips cancelled' : 'Trip cancelled')
  }
  const y = (tr: Trip) => (tr.kind === 'return' ? 'Return trip' : 'Trip to ' + place(tr.destId).short)

  return (
    <Screen title={ret ? `Return to ${place(t.destId).short}` : `Ride to ${place(t.destId).short}`} eyebrow={`${relDay(t.date, s.clock.date) ? relDay(t.date, s.clock.date) + ', ' : ''}${dayLong(t.date)}`}>
      <div className="mb-4 flex flex-wrap items-center gap-2" role="status">
        <Pill tone={statusTone(t)}>{statusText(t)}</Pill>
        {s.offline && <span className="text-base font-semibold text-ink-2">{lastUpdated(s)}</span>}
      </div>
      <TrackEntry t={t} />
      <TripLiveStatus trip={t} />
      {PICKUP_OK.includes(t.status) && <div className="mb-4"><FindPickupBtn tripId={t.id} /></div>}

      {t.status === 'requested' && <div className="mb-4"><Notice title="Request received — not confirmed yet">We're checking your request. You'll see a message when it's confirmed.</Notice></div>}
      {t.pending && (
        <div className="mb-4">
          <Notice tone="warn" title="Change requested">
            Your current booking below stays in place until the change is confirmed. Requested: pickup {range(t.pending.proposal.pickup)}, expected arrival {range(t.pending.proposal.arrive)} on {dayShort(t.pending.draft.date!)}.
          </Notice>
        </div>
      )}
      {t.delayed && active && !(focusTrip(s)?.id === t.id && rideActive(s.ride)) && (
        <div className="mb-4">
          <Notice tone="warn" title="Your ride is running late" live>
            Expected arrival is now <strong>{range(arr)}</strong>. This may be after your requested arrival of <strong>{t.arriveBy != null ? fmt(t.arriveBy) : ''}</strong>
            {t.appointment != null && <> and close to your {fmt(t.appointment)} appointment</>}. We'll keep updating this.
            <div className="mt-3">
              {t.help === 'none' || !t.help ? (
                <Button kind="primary" icon={<Phone aria-hidden className="size-5" />} onClick={() => requestHelp(app, t.id)}>Get help with this trip</Button>
              ) : null}
            </div>
          </Notice>
        </div>
      )}
      {t.help && t.help !== 'none' && active && (
        <div className="mb-4">
          <Notice tone={t.help === 'received' ? 'success' : 'info'} title={t.help === 'sent' ? 'Help request sent' : 'A team member is on it'} live>
            {t.help === 'sent'
              ? `We've asked the trip team to call you at ${AMY.phone}. Keep your phone nearby. (Simulated — no real call is made.)`
              : `Simulated: a dispatcher will call you at ${AMY.phone} about your arrival. Your ride is still running late — nothing has been changed yet.`}
          </Notice>
        </div>
      )}
      {t.status === 'arrived' && (
        <div className="mb-4 rounded-2xl bg-teal p-5 text-white on-dark" role="status">
          <p className="text-base font-semibold text-white/90">Your vehicle is here</p>
          <p className="mt-1 text-2xl leading-tight font-extrabold">{DRIVER.vehicle}, plate {DRIVER.plate}</p>
          <p className="mt-2 text-lg">Driver: {DRIVER.name}. {t.needs.extraTime ? "They know you'll need a little extra time to board." : ''}</p>
        </div>
      )}
      {t.status === 'cancelled' && <div className="mb-4"><Notice tone="error" title="This trip is cancelled">No vehicle will come for this trip.</Notice></div>}

      {/* times */}
      {t.status !== 'cancelled' && (
        <Card className="p-0">
          <div className="divide-y divide-line">
            {t.status !== 'onboard' && t.status !== 'completed' && (
              <div className="p-4">
                <BigTime label="Scheduled pickup" value={fmt(schedPickup(t))} tone="teal" sub={`Pickup window ${range(t.proposal.pickup)}. ${t.status === 'onway' ? 'Please be at the entrance now.' : `Be ready at ${place(t.originId).short} by ${fmt(t.proposal.pickup[0])}.`}`} />
              </div>
            )}
            <div className="p-4">
              <BigTime label={t.status === 'completed' ? 'Arrived' : 'Expected arrival (estimate)'} value={t.status === 'completed' ? fmt(arr[0] + 6) : focusTrip(s)?.id === t.id && rideActive(s.ride) ? `about ${fmt(Math.round(derive(s).arrival))}` : range(arr)} tone={t.delayed && active ? 'amber' : 'ink'} />
              {!ret && t.arriveBy != null && (
                <p className="mt-1 text-lg leading-snug text-ink">
                  Arrive by <strong>{fmt(t.arriveBy)}</strong>
                  {t.appointment != null && <span className="text-ink-2"> · Appointment {fmt(t.appointment)}</span>}
                </p>
              )}
              {ret && t.departAt != null && <p className="mt-1 text-lg text-ink-2">You asked to be picked up from {fmt(t.departAt)}.</p>}
            </div>
          </div>
        </Card>
      )}

      {/* progress */}
      {t.status !== 'cancelled' && t.status !== 'requested' && (
        <>
          <SectionTitle>Trip progress</SectionTitle>
          <ol className="grid grid-cols-5 gap-1" aria-label="Trip progress">
            {STAGES.map(([k, l], i) => (
              <li key={k} aria-current={i === stageIdx ? 'step' : undefined} className="text-center">
                <span className={cx('mx-auto block h-2 rounded-full', i <= stageIdx ? 'bg-teal' : 'bg-line')} />
                <span className={cx('mt-1.5 block text-sm leading-tight', i === stageIdx ? 'font-extrabold text-ink' : 'font-semibold text-ink-2')}>{l}</span>
              </li>
            ))}
          </ol>
        </>
      )}

      {live && (
        <>
          <SectionTitle>Vehicle and driver</SectionTitle>
          <Card>
            <Row icon={<Car aria-hidden className="size-6" />} label="Vehicle">{DRIVER.vehicle} · plate {DRIVER.plate}</Row>
            <Row icon={<UserRound aria-hidden className="size-6" />} label="Driver">{DRIVER.name}</Row>
            <Button kind="secondary" icon={<Phone aria-hidden className="size-5" />} onClick={() => setCallOpen(true)}>Call the driver</Button>
          </Card>
        </>
      )}

      {ret && before && s.clock.date === t.date && (
        <div className="mt-4">
          {readyMsg ? (
            <Notice tone="success" title="We've let the trip team know" live>Your pickup window is still {range(t.proposal.pickup)}. A vehicle may not be able to come sooner.</Notice>
          ) : (
            <Button kind="secondary" onClick={() => setReadyMsg(true)}>I'm ready early</Button>
          )}
        </div>
      )}

      <SectionTitle>Where</SectionTitle>
      <Card>
        <PlaceBlock id={t.originId} label="Pickup" icon={<MapPin aria-hidden className="size-6" />} />
        {place(t.originId).note && <p className="mt-2 ml-9 text-base leading-snug text-ink-2">{place(t.originId).note}</p>}
        <div className="mt-4 border-t border-line pt-4">
          <PlaceBlock id={t.destId} label="Drop-off" icon={<Flag aria-hidden className="size-6" />} />
          {place(t.destId).note && <p className="mt-2 ml-9 text-base leading-snug text-ink-2">{place(t.destId).note}</p>}
        </div>
      </Card>
      {isMapPair && t.status !== 'cancelled' && (
        <div className="mt-4">
          <RouteMap reverse={ret} vehicle={veh as any} shared={t.proposal.others > 0} label={`Illustrative map of the route via the Roosevelt Island Bridge, Queens and the Queensboro Bridge.${veh !== 'none' ? ' Yellow dot shows approximate vehicle position.' : ''}`} />
        </div>
      )}

      <SectionTitle>Your ride</SectionTitle>
      <Card className="divide-y divide-line py-1">
        <Row icon={<Users aria-hidden className="size-6" />} label="Sharing">
          {t.proposal.others ? `${t.proposal.others} other ${t.proposal.others === 1 ? 'rider' : 'riders'}, ${t.proposal.stops} extra stop, about ${t.proposal.extra} more minutes` : 'No other riders planned'}
        </Row>
        <Row icon={<Accessibility aria-hidden className="size-6" />} label="Travel needs">
          {needsLines(t.needs).map((l) => <span key={l} className="block">{l}</span>)}
        </Row>
        <Row icon={<Users aria-hidden className="size-6" />} label="People traveling with you">{companionsLabel(t.needs.companions)}</Row>
        {s.emma.status === 'active' && <Row icon={<Bell aria-hidden className="size-6" />} label="Updates shared with">{EMMA.name} (not riding)</Row>}
      </Card>

      {t.linkedId && (
        <>
          <SectionTitle>{ret ? 'Trip there' : 'Return trip'}</SectionTitle>
          {(() => {
            const l = s.trips.find((x) => x.id === t.linkedId)
            return l ? <TripCard t={l} /> : null
          })()}
        </>
      )}

      {before && (
        <>
          <SectionTitle>Manage this trip</SectionTitle>
          <div className="space-y-3">
            {!t.pending && t.status === 'confirmed' && <Button kind="secondary" icon={<Pencil aria-hidden className="size-5" />} onClick={() => startBooking(app, 'edit', t)}>Change this trip</Button>}
            {!ret && !t.linkedId && t.status === 'confirmed' && <Button kind="secondary" icon={<Plus aria-hidden className="size-5" />} onClick={() => startBooking(app, 'return', t)}>Add a return trip</Button>}
            {s.emma.status === 'none' && <Button kind="ghost" icon={<HeartHandshake aria-hidden className="size-5" />} onClick={() => app.switchTab('account', [{ name: 'account' }, { name: 'contacts' }, { name: 'emma-choose' }])}>Share updates with family</Button>}
            <Button kind="warn" icon={<CalendarX aria-hidden className="size-5" />} onClick={() => { setScope('this'); setCancelOpen(true) }}>Cancel {ret ? 'return trip' : 'trip'}</Button>
          </div>
        </>
      )}
      {active && !t.delayed && (
        <div className="mt-4">
          <Button kind="ghost" icon={<CircleHelp aria-hidden className="size-5" />} onClick={() => app.go('contact', { topic: 'My upcoming trip', tripId: t.id })}>Get help with this trip</Button>
        </div>
      )}
      {t.status === 'completed' && !ret && (
        <div className="mt-6">
          <Button kind="secondary" icon={<Repeat aria-hidden className="size-5" />} onClick={() => startBooking(app, 'new', undefined, { originId: t.originId, destId: t.destId, appointment: t.appointment, arriveBy: t.arriveBy, needs: t.needs })}>Book this trip again</Button>
        </div>
      )}

      <Dialog open={cancelOpen} title={`Cancel ${ret ? 'your return trip' : 'this trip'}?`} onClose={() => setCancelOpen(false)}>
        <p className="text-lg leading-snug">
          {y(t)} on <strong>{dayMed(t.date)}</strong>, pickup {range(t.proposal.pickup)}. No vehicle will come for it.
        </p>
        {linked && (
          <fieldset className="space-y-2">
            <legend className="mb-2 text-lg font-bold">You also have a {linked.kind === 'return' ? 'return trip' : 'trip there'} that day.</legend>
            <Choice name="scope" checked={scope === 'this'} onChange={() => setScope('this')} title={`Cancel only the ${ret ? 'return trip' : 'trip there'}`} sub={`Keep the ${linked.kind === 'return' ? 'return' : 'trip there'} at ${range(linked.proposal.pickup)}`} />
            <Choice name="scope" checked={scope === 'both'} onChange={() => setScope('both')} title="Cancel both trips" sub="The trip there and the return" />
          </fieldset>
        )}
        <Button kind="danger" onClick={doCancel}>{scope === 'both' && linked ? 'Yes, cancel both trips' : `Yes, cancel ${ret ? 'return trip' : 'this trip'}`}</Button>
        <Button kind="secondary" onClick={() => setCancelOpen(false)}>Keep my {scope === 'both' && linked ? 'trips' : 'trip'}</Button>
      </Dialog>
      <Dialog open={callOpen} title="Call the driver?" onClose={() => setCallOpen(false)}>
        <p className="text-lg leading-snug">In this prototype, no real call is made. In a real service, your phone would call the driver through a private number.</p>
        <Button onClick={() => { setCallOpen(false); app.announce('Simulated call ended') }}>OK</Button>
      </Dialog>
    </Screen>
  )
}

export function requestHelp(app: Ctx, tripId?: string) {
  if (tripId) app.set((x) => ({ ...x, trips: x.trips.map((t) => (t.id === tripId ? { ...t, help: 'sent' } : t)) }))
  app.announce('Help request sent')
  setTimeout(() => {
    if (tripId) app.set((x) => ({ ...x, trips: x.trips.map((t) => (t.id === tripId && t.help === 'sent' ? { ...t, help: 'received' } : t)) }))
  }, 4000)
}

// ---------- Repeating trips ----------
const nextDates = (x: Pick<Series, 'days' | 'start' | 'end'>, n = 4) => {
  const out: string[] = []
  let d = x.start
  for (let i = 0; i < 120 && out.length < n && d <= x.end; i++) {
    if (x.days.includes(dayShort(d).slice(0, 3))) out.push(d)
    d = addDays(d, 1)
  }
  return out
}
function SeriesCard({ x }: { x: Series }) {
  const app = useApp()
  const tone = x.status === 'active' ? 'teal' : x.status === 'pending' ? 'amber' : 'grey'
  const label = { pending: 'Waiting for review', active: 'Active', paused: 'Paused', cancelled: 'Cancelled' }[x.status]
  return (
    <button onClick={() => app.go('series', { id: x.id })} className="block w-full rounded-2xl border border-line bg-white p-4 text-left hover:border-teal">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-base font-bold text-ink-2">Every {x.days.join(', ')}</p>
        <Pill tone={tone}>{label}</Pill>
      </div>
      <p className="mt-2 text-xl leading-snug font-bold">To {place(x.destId).short}</p>
      <p className="text-lg text-ink-2">Arrive by {fmt(x.arriveBy)} · {dayShort(x.start)} – {dayShort(x.end)}</p>
    </button>
  )
}
export function SeriesNewScreen() {
  const app = useApp()
  const d = app.s.seriesDraft ?? { days: ['Thu'], start: '2026-10-15', end: '2026-12-17', arriveBy: 10 * 60 + 45, originId: 'center', destId: 'hospital', withReturn: true }
  const [err, setErr] = useState('')
  const patch = (p: Partial<typeof d>) => app.set((s) => ({ ...s, seriesDraft: { ...d, ...p } }))
  const starts = ['2026-10-15', '2026-10-19', '2026-10-22', '2026-11-02']
  const ends = ['2026-11-26', '2026-12-17', '2027-01-28', '2027-03-25']
  const go = () => {
    if (!d.days.length) return setErr('Choose at least one day of the week.')
    if (d.end <= d.start) return setErr('The end date must be after the start date.')
    app.set((s) => ({ ...s, seriesDraft: d }))
    app.go('series-review')
  }
  return (
    <Screen title="Set up a repeating trip" footer={<Button onClick={go}>Review request</Button>}>
      <p className="-mt-2 mb-5 text-lg leading-snug text-ink-2">The same journey on the same days each week. Separate from any one-time rides you've booked.</p>
      {err && <div className="mb-4"><Notice tone="error" title={err} live /></div>}
      <Card>
        <PlaceBlock id={d.originId} label="From" icon={<MapPin aria-hidden className="size-6" />} />
        <div className="mt-3 border-t border-line pt-3">
          <PlaceBlock id={d.destId} label="To" icon={<Flag aria-hidden className="size-6" />} />
        </div>
        <div className="mt-2 flex justify-end">
          <LinkBtn onClick={() => patch({ originId: d.destId, destId: d.originId })}>Swap places</LinkBtn>
        </div>
      </Card>
      <fieldset className="mt-6">
        <legend className="mb-3 text-xl font-bold">Which days?</legend>
        <div className="grid grid-cols-4 gap-2">
          {WEEKDAYS.slice(0, 7).map((w) => {
            const on = d.days.includes(w)
            return (
              <label key={w} className={cx('flex min-h-14 cursor-pointer items-center justify-center gap-1.5 rounded-xl border-2 text-lg font-bold has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-teal', on ? 'border-teal bg-teal text-white' : 'border-line bg-white text-ink')}>
                <input type="checkbox" className="sr-only" checked={on} onChange={() => { setErr(''); patch({ days: on ? d.days.filter((x) => x !== w) : WEEKDAYS.filter((x) => x === w || d.days.includes(x)) }) }} />
                {w}
              </label>
            )
          })}
        </div>
      </fieldset>
      <div className="mt-6 grid gap-5">
        <SelectField id="ss" label="Starting" value={d.start} onChange={(v) => patch({ start: v })} options={starts.map((x) => [x, dayLong(x)])} />
        <SelectField id="se" label="Ending" value={d.end} onChange={(v) => patch({ end: v })} options={ends.map((x) => [x, dayLong(x)])} />
        <SelectField id="sa" label="Arrive by" value={String(d.arriveBy)} onChange={(v) => patch({ arriveBy: Number(v) })} options={TIME_OPTIONS.map((x) => [String(x), fmt(x)])} />
      </div>
      <Card className="mt-5">
        <Toggle checked={d.withReturn} onChange={(v) => patch({ withReturn: v })} label="Include a return trip" sub="Pickup requested from 1:00 PM each time" />
      </Card>
    </Screen>
  )
}
function SelectField({ id, label, value, onChange, options }: { id: string; label: string; value: string; onChange: (v: string) => void; options: [string, string][] }) {
  return (
    <div>
      <label htmlFor={id} className="text-xl font-bold">{label}</label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className="mt-2 min-h-14 w-full rounded-2xl border-2 border-ink-2 bg-white px-4 text-lg font-bold focus:border-teal focus:outline-none">
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </div>
  )
}
export function SeriesReviewScreen() {
  const app = useApp()
  const d = app.s.seriesDraft
  if (!d) return <Screen title="Nothing to review"><Button onClick={() => app.back()}>Go back</Button></Screen>
  const dates = nextDates(d)
  const send = () => {
    const id = 'series-' + app.s.seq
    app.set((s) => ({ ...s, series: [...s.series, { ...d, id, status: 'pending' }], seriesDraft: null, seq: s.seq + 1 }))
    app.announce('Repeating trip request sent. Waiting for review.')
    app.switchTab('trips', [{ name: 'trips', p: { tab: 'rep' } }, { name: 'series', p: { id } }])
  }
  return (
    <Screen title="Review your repeating trip" footer={<><Button onClick={send}>Send repeating trip request</Button><p className="text-center text-base text-ink-2">The request will be reviewed before it becomes active.</p></>}>
      <Card className="divide-y divide-line py-1">
        <Row icon={<Repeat aria-hidden className="size-6" />} label="Repeats" action={<LinkBtn onClick={app.back} label="Edit days">Edit</LinkBtn>}>Every {d.days.join(', ')}</Row>
        <Row icon={<Calendar aria-hidden className="size-6" />} label="Dates" action={<LinkBtn onClick={app.back} label="Edit dates">Edit</LinkBtn>}>{dayMed(d.start)} to {dayMed(d.end)}</Row>
        <Row icon={<Clock aria-hidden className="size-6" />} label="Arrive by" action={<LinkBtn onClick={app.back} label="Edit arrive-by time">Edit</LinkBtn>}>{fmt(d.arriveBy)}</Row>
        <Row icon={<MapPin aria-hidden className="size-6" />} label="Journey"><span className="break-words">{place(d.originId).short} → {place(d.destId).short}</span></Row>
        <Row icon={<ArrowRight aria-hidden className="size-6" />} label="Return trip">{d.withReturn ? 'Yes, pickup from 1:00 PM' : 'No'}</Row>
        <Row icon={<Accessibility aria-hidden className="size-6" />} label="Travel needs">{needsLines(app.s.profileNeeds).join(', ')}</Row>
      </Card>
      <SectionTitle>First rides</SectionTitle>
      <Card><ul className="space-y-1 text-lg">{dates.map((x) => <li key={x}>• {dayLong(x)}</li>)}</ul></Card>
      <div className="mt-4"><Notice title="Shared arrangements are planned for each date">Each ride will show its own pickup window and expected arrival a day ahead.</Notice></div>
    </Screen>
  )
}
export function SeriesScreen({ p }: { p: { id: string } }) {
  const app = useApp()
  const x = app.s.series.find((y) => y.id === p.id)
  const [confirm, setConfirm] = useState<null | 'pause' | 'cancel'>(null)
  if (!x) return <Screen title="Not found"><Button onClick={app.back}>Go back</Button></Screen>
  const setStatus = (status: Series['status'], msg: string) => {
    app.set((s) => ({ ...s, series: s.series.map((y) => (y.id === x.id ? { ...y, status } : y)) }))
    app.announce(msg)
    setConfirm(null)
  }
  return (
    <Screen title={`Every ${x.days.join(', ')}`} eyebrow="Repeating trip">
      <div className="mb-4" role="status">
        {x.status === 'pending' && <Notice title="Waiting for review">Your request has been received. It isn't active yet, so no rides are booked from it. Keep any one-time bookings you need.</Notice>}
        {x.status === 'active' && <Notice tone="success" title="Active">Rides are being scheduled on these days.</Notice>}
        {x.status === 'paused' && <Notice tone="warn" title="Paused">No rides will be scheduled until you resume.</Notice>}
        {x.status === 'cancelled' && <Notice tone="error" title="Cancelled">This repeating trip has ended.</Notice>}
      </div>
      <Card className="divide-y divide-line py-1">
        <Row icon={<MapPin aria-hidden className="size-6" />} label="Journey"><span className="break-words">{place(x.originId).name} → {place(x.destId).name}</span></Row>
        <Row icon={<Clock aria-hidden className="size-6" />} label="Arrive by">{fmt(x.arriveBy)}{x.withReturn ? ' · return from 1:00 PM' : ''}</Row>
        <Row icon={<Calendar aria-hidden className="size-6" />} label="Dates">{dayMed(x.start)} – {dayMed(x.end)}</Row>
      </Card>
      {x.status !== 'cancelled' && (
        <>
          <SectionTitle>{x.status === 'active' ? 'Next rides' : 'Planned dates'}</SectionTitle>
          <Card><ul className="space-y-1 text-lg">{nextDates(x).map((d) => <li key={d}>• {dayLong(d)}</li>)}</ul></Card>
          <div className="mt-6 space-y-3">
            {x.status === 'active' && <Button kind="secondary" icon={<Pause aria-hidden className="size-5" />} onClick={() => setConfirm('pause')}>Pause repeating trip</Button>}
            {x.status === 'paused' && <Button icon={<Play aria-hidden className="size-5" />} onClick={() => setStatus('active', 'Repeating trip resumed')}>Resume repeating trip</Button>}
            <Button kind="warn" icon={<CalendarX aria-hidden className="size-5" />} onClick={() => setConfirm('cancel')}>{x.status === 'pending' ? 'Withdraw request' : 'Cancel repeating trip'}</Button>
          </div>
        </>
      )}
      <Dialog open={confirm === 'pause'} title="Pause this repeating trip?" onClose={() => setConfirm(null)}>
        <p className="text-lg">No rides will be scheduled for {x.days.join(', ')} until you resume. One-time rides you booked separately are not affected.</p>
        <Button onClick={() => setStatus('paused', 'Repeating trip paused')}>Yes, pause</Button>
        <Button kind="secondary" onClick={() => setConfirm(null)}>Keep it active</Button>
      </Dialog>
      <Dialog open={confirm === 'cancel'} title={x.status === 'pending' ? 'Withdraw this request?' : 'Cancel this repeating trip?'} onClose={() => setConfirm(null)}>
        <p className="text-lg">Every {x.days.join(', ')} ride from this series will stop, starting with {dayMed(nextDates(x, 1)[0] ?? x.start)}. One-time rides you booked separately stay booked.</p>
        <Button kind="danger" onClick={() => setStatus('cancelled', 'Repeating trip cancelled')}>{x.status === 'pending' ? 'Yes, withdraw' : 'Yes, cancel series'}</Button>
        <Button kind="secondary" onClick={() => setConfirm(null)}>Keep it</Button>
      </Dialog>
    </Screen>
  )
}

// ---------- Help ----------
const FAQ: [string, string][] = [
  ['Why is my ride shared?', 'Access-A-Ride already shares rides. This app explains who else is riding, how many stops there are, and how much time sharing adds — before you agree.'],
  ['What is a pickup window?', 'The vehicle can arrive any time in that window. Please be ready at the start of it, with anything you need.'],
  ['What is the difference between "arrive by" and "appointment"?', 'Your appointment is when you need to be seen. "Arrive by" is the latest time you want to get there, so you have time to check in.'],
  ['What if my ride is late?', "We'll tell you the new expected arrival and whether it might make you miss your arrive-by time. You can ask for help right from your trip."],
  ['Can my daughter see my trips?', 'Only if you choose to share. You decide what she sees, and you can stop sharing at any time. Sharing updates does not let her book or cancel for you.'],
  ['Will sharing change my fare?', 'No. This concept does not change your Access-A-Ride fare.'],
]
export function HelpScreen({ p }: { p?: { from?: string } }) {
  const app = useApp()
  const next = upcoming(app.s)[0]
  return (
    <Screen title="Help" back={!!p?.from} help={false}>
      <button onClick={() => app.go('contact', { topic: next ? 'My upcoming trip' : 'Booking a ride', tripId: next?.id })} className="flex min-h-20 w-full items-center gap-4 rounded-2xl bg-ink p-5 text-left text-white hover:bg-[#0B1C35] on-dark">
        <Phone aria-hidden className="size-8 shrink-0" />
        <span>
          <span className="block text-xl font-extrabold">Get help with my trip</span>
          <span className="block text-base text-white/85">Ask for a call back or call the trip team</span>
        </span>
      </button>
      <SectionTitle>Common questions</SectionTitle>
      <div className="space-y-3">
        {FAQ.map(([q, a]) => (
          <details key={q} className="group rounded-2xl border border-line bg-white open:border-teal">
            <summary className="flex min-h-16 cursor-pointer list-none items-center justify-between gap-3 rounded-2xl p-4 text-lg leading-snug font-bold [&::-webkit-details-marker]:hidden">
              {q}
              <Plus aria-hidden className="size-6 shrink-0 text-teal transition-transform group-open:rotate-45" />
            </summary>
            <p className="px-4 pb-4 text-lg leading-snug text-ink">{a}</p>
          </details>
        ))}
      </div>
    </Screen>
  )
}
export function ContactScreen({ p }: { p: { topic?: string; tripId?: string } }) {
  const app = useApp()
  const topics = ['My upcoming trip', 'Booking a ride', 'Questions about my shared arrangement', 'Finding a ride that fits my needs', 'Something else']
  const [topic, setTopic] = useState(topics.includes(p.topic ?? '') ? p.topic! : topics[0])
  const [sent, setSent] = useState(false)
  const [call, setCall] = useState(false)
  return (
    <Screen title="Get help with this trip" footer={sent ? <Button onClick={app.back}>Done</Button> : <><Button icon={<MessageSquare aria-hidden className="size-5" />} onClick={() => { setSent(true); requestHelp(app, topic === 'My upcoming trip' ? p.tripId : undefined) }}>Ask for a call back</Button><Button kind="secondary" icon={<Phone aria-hidden className="size-5" />} onClick={() => setCall(true)}>Call the trip team</Button></>}>
      {sent ? (
        <Notice tone="success" title="Call-back request sent" live>
          About: {topic}. Someone will call you at {AMY.phone}. Your booking details are saved and nothing has been changed. (Simulated — no real request is sent.)
        </Notice>
      ) : (
        <fieldset>
          <legend className="mb-3 text-xl font-bold">What do you need help with?</legend>
          <div className="space-y-3">{topics.map((t) => <Choice key={t} name="topic" checked={topic === t} onChange={() => setTopic(t)} title={t} />)}</div>
        </fieldset>
      )}
      <Dialog open={call} title="Call the trip team?" onClose={() => setCall(false)}>
        <p className="text-lg">This is a research prototype, so no call will be made. In a real service, this would call the Access-A-Ride trip line.</p>
        <Button onClick={() => setCall(false)}>OK</Button>
      </Dialog>
    </Screen>
  )
}

// ---------- Account ----------
export function AccountScreen() {
  const app = useApp()
  const { s } = app
  return (
    <Screen title="Account" back={false} help={false}>
      <Card>
        <div className="flex items-center gap-3">
          <span aria-hidden className="grid size-14 shrink-0 place-items-center rounded-full bg-teal-soft text-2xl font-extrabold text-teal">A</span>
          <div className="min-w-0">
            <p className="text-xl font-bold">{AMY.full}</p>
            <p className="text-base text-ink-2">{AMY.aarId}</p>
          </div>
        </div>
        <p className="mt-3 flex items-center gap-2 text-lg font-bold text-teal-dark"><ShieldCheck aria-hidden className="size-5" /> Access-A-Ride: approved (sample)</p>
      </Card>
      <Card className="mt-4 divide-y divide-line py-1">
        <NavRow icon={<Accessibility className="size-6" />} title="Travel needs" sub={needsLines(s.profileNeeds)[0]} onClick={() => app.go('needs-profile')} />
        <NavRow icon={<Star className="size-6" />} title="Saved places" sub="2 places" onClick={() => app.go('places')} />
        <NavRow icon={<HeartHandshake className="size-6" />} title="Trusted contacts" sub={s.emma.status === 'active' ? `${EMMA.name} receives updates` : s.emma.status === 'invited' ? `Invitation sent to ${EMMA.name}` : 'Not sharing'} onClick={() => app.go('contacts')} />
        <NavRow icon={<Type className="size-6" />} title="Display" sub={`Text size: ${{ standard: 'Standard', large: 'Large', largest: 'Largest' }[s.prefs.text]}`} onClick={() => app.go('display')} />
        <NavRow icon={<Info className="size-6" />} title="About this research prototype" onClick={() => app.go('about')} />
      </Card>
      <div className="mt-5"><Button kind="ghost" icon={<LogOut aria-hidden className="size-5" />} onClick={() => app.announce('Signing out is turned off in this prototype')}>Sign out</Button></div>
    </Screen>
  )
}
export function NeedsProfileScreen() {
  const app = useApp()
  const [n, setN] = useState(app.s.profileNeeds)
  const [saved, setSaved] = useState(false)
  return (
    <Screen title="Travel needs" footer={<Button onClick={() => { app.set((s) => ({ ...s, profileNeeds: n })); setSaved(true); app.announce('Travel needs saved') }}>Save travel needs</Button>}>
      <p className="-mt-2 mb-5 text-lg leading-snug text-ink-2">We use these to fill in new bookings. Trips you've already booked keep their own settings — change those from the trip.</p>
      {saved && <div className="mb-4"><Notice tone="success" title="Saved" live>New bookings will start with these needs.</Notice></div>}
      <NeedsForm needs={n} onChange={(x) => { setN(x); setSaved(false) }} name="pmob" />
    </Screen>
  )
}
export function PlacesScreen() {
  const app = useApp()
  return (
    <Screen title="Saved places">
      <div className="space-y-3">
        {PLACES.filter((p) => p.saved).map((p) => (
          <Card key={p.id}>
            <p className="text-lg leading-snug font-bold break-words">{p.name}</p>
            <p className="text-lg text-ink-2">{p.addr1}<br />{p.addr2}</p>
            {p.note && <p className="mt-2 text-base leading-snug text-ink-2">{p.note}</p>}
            <div className="mt-3">
              <Button kind="secondary" onClick={() => { app.switchTab('home'); startBooking(app, 'new', undefined, p.id === 'center' ? { originId: 'hospital', destId: 'center' } : { originId: 'center', destId: p.id }) }}>Book a ride here</Button>
            </div>
          </Card>
        ))}
      </div>
    </Screen>
  )
}
export function DisplayScreen() {
  const app = useApp()
  const { prefs } = app.s
  const setP = (p: Partial<typeof prefs>) => app.set((s) => ({ ...s, prefs: { ...s.prefs, ...p } }))
  return (
    <Screen title="Display">
      <fieldset>
        <legend className="mb-3 text-xl font-bold">Text size</legend>
        <div className="space-y-3">
          {(['standard', 'large', 'largest'] as const).map((k) => (
            <Choice key={k} name="ts" checked={prefs.text === k} onChange={() => { setP({ text: k }); app.announce(`Text size ${k}`) }} title={{ standard: 'Standard', large: 'Large', largest: 'Largest' }[k]} sub={{ standard: 'Default size', large: 'About 20% bigger', largest: 'About 40% bigger' }[k]} />
          ))}
        </div>
      </fieldset>
      <Card className="mt-4">
        <p className="text-base font-semibold text-ink-2">Preview</p>
        <p className="text-lg">Pickup window</p>
        <p className="text-[2rem] font-extrabold text-teal">9:45–9:55 AM</p>
      </Card>
      <Card className="mt-5">
        <Toggle checked={prefs.reducedMotion} onChange={(v) => setP({ reducedMotion: v })} label="Reduce motion" sub="Turns off fades and moving effects" />
      </Card>
    </Screen>
  )
}
export function AboutScreen() {
  return (
    <Screen title="About this prototype">
      <p className="mb-4 inline-flex rounded-md border border-line bg-white px-2 py-1 text-sm font-semibold text-ink-2">Cornell Tech research prototype</p>
      <div className="space-y-4 text-lg leading-snug">
        <p>Paratransit Pool is a Cornell Tech Product Studio concept. It explores whether shared Access-A-Ride trips could be coordinated better and explained more clearly to passengers.</p>
        <p>Access-A-Ride and MY AAR already offer booking, repeating reservations, accessibility information and trip tracking. This prototype focuses on explaining shared arrangements and respecting each person's needs.</p>
        <p>It is not an official MTA product and is not endorsed by the MTA. All people, vehicles, times and routes are fictional sample data. Nothing here proves time or cost savings.</p>
        <p>Calls, messages and invitations are simulated. No real service is contacted.</p>
      </div>
    </Screen>
  )
}

// ---------- Trusted contacts / Emma ----------
export function ContactsScreen() {
  const app = useApp()
  const { emma } = app.s
  const [revoke, setRevoke] = useState(false)
  const next = upcoming(app.s)[0]
  return (
    <Screen title="Trusted contacts">
      <p className="-mt-2 mb-5 text-lg leading-snug text-ink-2">Choose someone to receive updates about your rides. You stay in charge of your bookings.</p>
      {emma.status === 'none' ? (
        <Empty icon={<HeartHandshake className="size-6" />} title="You're not sharing updates" body="You can let a family member or friend see when you're picked up and when you're expected to arrive." action={<Button onClick={() => app.go('emma-choose')}>Share trip updates</Button>} />
      ) : (
        <Card>
          <div className="flex items-center gap-3">
            <span aria-hidden className="grid size-12 place-items-center rounded-full bg-canvas text-xl font-extrabold">E</span>
            <div className="min-w-0 flex-1">
              <p className="text-lg font-bold">{EMMA.full}</p>
              <p className="text-base text-ink-2">{EMMA.rel} · {EMMA.phone}</p>
            </div>
            <Pill tone={emma.status === 'active' ? 'teal' : 'amber'}>{emma.status === 'active' ? 'Sharing' : 'Invited'}</Pill>
          </div>
          <p className="mt-3 text-base font-semibold text-ink-2">{EMMA.name} can see</p>
          <ul className="mt-1 text-lg">
            {emma.schedule && <li>• Trip schedule</li>}
            {emma.pickup && <li>• Pickup status</li>}
            {emma.arrival && <li>• Expected arrival</li>}
            {emma.changes && <li>• Changes and delays</li>}
          </ul>
          <p className="mt-2 text-base text-ink-2">{EMMA.name} can't book, change or cancel your trips.</p>
          <div className="mt-4 space-y-3">
            <Button kind="secondary" icon={<Eye aria-hidden className="size-5" />} onClick={() => app.go('caregiver')}>Preview what {EMMA.name} sees</Button>
            <Button kind="ghost" onClick={() => app.go('emma-perms')}>Change what's shared</Button>
            <Button kind="warn" onClick={() => setRevoke(true)}>Stop sharing with {EMMA.name}</Button>
          </div>
        </Card>
      )}
      <Dialog open={revoke} title={`Stop sharing with ${EMMA.name}?`} onClose={() => setRevoke(false)}>
        <p className="text-lg leading-snug">{EMMA.name} will stop receiving updates right away{next ? `, including for your ${dayMed(next.date)} ride` : ''}. Your trips won't change. You can share again later.</p>
        <Button kind="danger" onClick={() => { app.set((s) => ({ ...s, emma: { ...s.emma, status: 'none' } })); setRevoke(false); app.announce(`Stopped sharing with ${EMMA.name}`) }}>Yes, stop sharing</Button>
        <Button kind="secondary" onClick={() => setRevoke(false)}>Keep sharing</Button>
      </Dialog>
    </Screen>
  )
}
export function EmmaChooseScreen() {
  const app = useApp()
  const [who, setWho] = useState('emma')
  return (
    <Screen title="Who should get updates?" footer={<Button onClick={() => app.go('emma-perms')} disabled={who !== 'emma'}>Continue</Button>}>
      <p className="-mt-2 mb-5 text-lg text-ink-2">From your phone's contacts.</p>
      <div className="space-y-3">
        <Choice name="who" checked={who === 'emma'} onChange={() => setWho('emma')} title={EMMA.full} sub={`${EMMA.rel} · ${EMMA.phone}`} />
        <Choice name="who" checked={who === 'dan'} onChange={() => setWho('dan')} title="Daniel Ortiz" sub="Neighbor · (212) 555-0119" />
      </div>
      {who === 'dan' && <div className="mt-4"><Notice title="Only Emma is set up in this demo">Choose Emma to continue.</Notice></div>}
    </Screen>
  )
}
export function EmmaPermsScreen() {
  const app = useApp()
  const e = app.s.emma
  const [p, setP] = useState({ schedule: e.schedule, pickup: e.pickup, arrival: e.arrival, changes: e.changes })
  const editing = e.status !== 'none'
  const go = () => {
    app.set((s) => ({ ...s, emma: { ...s.emma, ...p, status: editing ? s.emma.status : 'invited' } }))
    if (editing) { app.announce('Sharing settings saved'); return app.back() }
    app.replace('emma-result')
    setTimeout(() => app.set((s) => (s.emma.status === 'invited' ? { ...s, emma: { ...s.emma, status: 'active' }, notes: [...s.notes, { id: 'n' + s.seq, tone: 'success', title: `${EMMA.name} accepted your invitation`, body: 'She will now get updates about your rides.', read: false }], seq: s.seq + 1 } : s)), 3500)
  }
  return (
    <Screen title={`What ${EMMA.name} will see`} footer={<Button onClick={go} disabled={!Object.values(p).some(Boolean)}>{editing ? 'Save' : `Send invitation to ${EMMA.name}`}</Button>}>
      <Card>
        <Toggle checked={p.schedule} onChange={(v) => setP({ ...p, schedule: v })} label="Trip schedule" sub="Date, places and pickup window" />
        <div className="border-t border-line"><Toggle checked={p.pickup} onChange={(v) => setP({ ...p, pickup: v })} label="Pickup status" sub="When the vehicle is on the way or has arrived" /></div>
        <div className="border-t border-line"><Toggle checked={p.arrival} onChange={(v) => setP({ ...p, arrival: v })} label="Expected arrival" /></div>
        <div className="border-t border-line"><Toggle checked={p.changes} onChange={(v) => setP({ ...p, changes: v })} label="Changes and delays" /></div>
      </Card>
      <SectionTitle>Never shared</SectionTitle>
      <Card>
        <ul className="space-y-1 text-lg leading-snug">
          <li className="flex gap-2"><X aria-hidden className="mt-1 size-5 shrink-0 text-ink-2" /> Your reason for travel or medical information</li>
          <li className="flex gap-2"><X aria-hidden className="mt-1 size-5 shrink-0 text-ink-2" /> Other riders' details</li>
          <li className="flex gap-2"><X aria-hidden className="mt-1 size-5 shrink-0 text-ink-2" /> Your account details</li>
        </ul>
      </Card>
      <div className="mt-4"><Notice title="Updates only — not managing your trips">{EMMA.name} can see updates but can't book, change or cancel rides for you. That would need a separate authorization with Access-A-Ride.</Notice></div>
    </Screen>
  )
}
export function EmmaResultScreen() {
  const app = useApp()
  const st = app.s.emma.status
  return (
    <Screen title={st === 'active' ? `${EMMA.name} is connected` : 'Invitation sent'} back={false} footer={<><Button onClick={() => app.replace('contacts')}>Done</Button>{st === 'active' && <Button kind="secondary" onClick={() => app.go('caregiver')}>Preview what {EMMA.name} sees</Button>}</>}>
      <div role="status">
        {st === 'active' ? (
          <Notice tone="success" title={`${EMMA.name} accepted`}>She'll get updates about your rides. You can stop sharing any time from Account.</Notice>
        ) : (
          <Notice title={`We sent a text to ${EMMA.phone}`}><span className="flex items-center gap-2"><Hourglass aria-hidden className="size-5" /> Waiting for {EMMA.name} to accept. (Simulated — no real message is sent.)</span></Notice>
        )}
      </div>
    </Screen>
  )
}

export function CaregiverScreen() {
  const app = useApp()
  const { s } = app
  const t = upcoming(s)[0]
  const e = s.emma
  return (
    <div className="flex min-h-0 flex-1 flex-col bg-[#EEF1F5]">
      <div className="flex items-center justify-between gap-2 bg-ink px-3 py-2 text-white on-dark">
        <button onClick={app.back} className="flex min-h-12 items-center gap-1.5 rounded-xl px-2 text-lg font-bold hover:bg-white/10"><X aria-hidden className="size-6" /> Close preview</button>
        <span className="text-base font-semibold text-white/80">Emma's phone</span>
      </div>
      <main className="scroll-thin min-h-0 flex-1 overflow-y-auto px-5 pt-4 pb-8">
        <p className="text-base font-semibold text-ink-2">Paratransit Pool · Shared with you</p>
        <h1 tabIndex={-1} className="mt-1 mb-4 text-[1.75rem] leading-tight font-bold">Amy's rides</h1>
        <EmmaRide />
        {e.status !== 'active' ? (
          <Notice tone="warn" title="No access">{e.status === 'invited' ? 'Invitation not accepted yet.' : 'Amy is not sharing trip updates with you.'}</Notice>
        ) : !t ? (
          <Card><p className="text-lg">Amy has no upcoming rides.</p></Card>
        ) : (
          <>
            {s.offline && <p className="mb-3 text-base font-semibold text-ink-2">{lastUpdated(s)}</p>}
            {e.changes && t.delayed && <div className="mb-4"><Notice tone="warn" title="Amy's ride is running late">Expected arrival is now {arrText(s, t)}, which may be after her requested arrival of {t.arriveBy != null ? fmt(t.arriveBy) : ''}.{t.help && t.help !== 'none' ? ' Amy has asked the trip team for help.' : ''}</Notice></div>}
            <Card>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-base font-bold text-ink-2">{dayShort(t.date)}</p>
                {e.pickup && <Pill tone={statusTone(t)}>{statusText(t)}</Pill>}
              </div>
              {e.schedule && <p className="mt-2 text-xl leading-snug font-bold break-words">{place(t.originId).short} → {place(t.destId).short}</p>}
              <div className="mt-3 grid grid-cols-1 gap-3 min-[360px]:grid-cols-2">
                {e.schedule && <div><p className="text-base font-semibold text-ink-2">Pickup window</p><p className="text-xl font-extrabold text-teal">{range(t.proposal.pickup)}</p></div>}
                {e.arrival && <div><p className="text-base font-semibold text-ink-2">Expected arrival</p><p className={cx('text-xl font-extrabold', t.delayed ? 'text-amber-ink' : '')}>{arrText(s, t)}</p></div>}
              </div>
              {e.pickup && ['onway', 'arrived', 'onboard'].includes(t.status) && <p className="mt-3 border-t border-line pt-3 text-lg">{DRIVER.vehicle}, plate {DRIVER.plate}. Driver {DRIVER.name}.</p>}
            </Card>
            <p className="mt-4 text-base leading-snug text-ink-2">You can see updates Amy chose to share. You can't change or cancel her rides. Reason for travel is never shared.</p>
          </>
        )}
      </main>
    </div>
  )
}

export { BookOpen, CheckCircle2 }
