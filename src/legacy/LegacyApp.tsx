import { useCallback, useEffect, useRef, useState } from 'react'
import { Home, CalendarDays, CircleHelp, UserRound, RotateCcw, Wifi, WifiOff, FlaskConical, Car, Signal, BatteryFull } from 'lucide-react'
import { AppCtx, cx, type Ctx, type Route, type Tab } from './ui'
import { seed, sig, isFail, fmt, type AppState } from './data'
import { focusTrip, ensureTrip, withPhase, patchRide, tick, advanceStop, setDelay, resetRide, note, patchTraffic, passSignal, resetTraffic, startTracking, trackStart, triggerDelay, resolveDelay, toggleAddStop, settleSending, ackAll, ackAssist, requestAssist, startFromHome } from './rideActions'
import { PickupScreen, DirectionsScreen } from './guidance'
import { walkTotal } from './walk'
import { derive, seedRide, rideActive, signalState, sigClock } from './ride'
import { RideScreen, EmergencyScreen, resetRideView, updateText } from './ridescreens'
import { WhereScreen, SearchScreen, WhenScreen, NeedsScreen, ProposalScreen, ReviewScreen, SubmittedScreen, startBooking } from './booking'
import {
  IntroScreen, HomeScreen, TripsScreen, TripScreen, HelpScreen, ContactScreen, AccountScreen, NeedsProfileScreen, PlacesScreen, DisplayScreen, AboutScreen,
  ContactsScreen, EmmaChooseScreen, EmmaPermsScreen, EmmaResultScreen, CaregiverScreen, SeriesNewScreen, SeriesReviewScreen, SeriesScreen, OfflineBar, upcoming,
} from './screens'

const SCREENS: Record<string, (props: { p?: any }) => any> = {
  home: HomeScreen, trips: TripsScreen, help: HelpScreen, account: AccountScreen,
  where: WhereScreen, search: SearchScreen as any, when: WhenScreen, needs: NeedsScreen, proposal: ProposalScreen, review: ReviewScreen, submitted: SubmittedScreen as any,
  trip: TripScreen as any, contact: ContactScreen as any, 'needs-profile': NeedsProfileScreen, places: PlacesScreen, display: DisplayScreen, about: AboutScreen,
  contacts: ContactsScreen, 'emma-choose': EmmaChooseScreen, 'emma-perms': EmmaPermsScreen, 'emma-result': EmmaResultScreen, caregiver: CaregiverScreen,
  ride: RideScreen, emergency: EmergencyScreen, pickup: PickupScreen as any, directions: DirectionsScreen as any,
  'series-new': SeriesNewScreen, 'series-review': SeriesReviewScreen, series: SeriesScreen as any,
}
const FULLSCREEN = new Set(['where', 'search', 'when', 'needs', 'proposal', 'review', 'submitted', 'caregiver', 'emma-result', 'ride', 'emergency', 'directions'])

interface Persist { s: AppState; tab: Tab; stacks: Record<Tab, Route[]> }
const KEY = 'paratransit-pool-v3'
const freshNav = (): Omit<Persist, 's'> => ({ tab: 'home', stacks: { home: [{ name: 'home' }], trips: [{ name: 'trips' }], help: [{ name: 'help' }], account: [{ name: 'account' }] } })
function load(): Persist {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) {
      const p = JSON.parse(raw) as Persist
      return { ...p, s: { ...seed(), ...p.s, ride: { ...seedRide(), ...(p.s.ride ?? {}) }, submitting: false } }
    }
  } catch {}
  return { s: seed(), ...freshNav() }
}

export default function App() {
  const init = useRef<Persist>(null as any)
  if (!init.current) init.current = load()
  const [s, setS] = useState<AppState>(init.current.s)
  const [tab, setTab] = useState<Tab>(init.current.tab)
  const [stacks, setStacks] = useState(init.current.stacks)
  const [msg, setMsg] = useState('')
  const sRef = useRef(s)
  sRef.current = s
  const tabRef = useRef(tab)
  tabRef.current = tab

  useEffect(() => {
    localStorage.setItem(KEY, JSON.stringify({ s, tab, stacks }))
  }, [s, tab, stacks])
  useEffect(() => {
    document.documentElement.dataset.text = s.prefs.text
    document.documentElement.dataset.motion = s.prefs.reducedMotion ? 'reduce' : ''
    document.title = 'Paratransit Pool — research prototype'
  }, [s.prefs])

  const set = useCallback((fn: (s: AppState) => AppState) => {
    setS((prev) => {
      const n = fn(prev)
      sRef.current = n
      return n
    })
  }, [])
  const announce = useCallback((m: string) => {
    setMsg('')
    setTimeout(() => setMsg(m), 60)
  }, [])
  const mod = (fn: (r: Route[]) => Route[]) => setStacks((st) => ({ ...st, [tabRef.current]: fn(st[tabRef.current]) }))
  const ctx: Ctx = {
    s, set, announce, get: () => sRef.current,
    go: (name, p) => mod((r) => [...r, { name, p }]),
    replace: (name, p) => mod((r) => [...r.slice(0, -1), { name, p }]),
    back: () => mod((r) => (r.length > 1 ? r.slice(0, -1) : r)),
    switchTab: (t, routes) => {
      tabRef.current = t
      setTab(t)
      if (routes) setStacks((st) => ({ ...st, [t]: routes }))
    },
  }

  // Simulated confirmation of requests and change requests (never while offline).
  const waiting = s.trips.filter((t) => t.status === 'requested' || t.pending).map((t) => t.id).join(',')
  useEffect(() => {
    if (!waiting || !s.autoConfirm || s.offline) return
    const h = setTimeout(() => confirmAll(set, announce), 3500)
    return () => clearTimeout(h)
  }, [waiting, s.autoConfirm, s.offline])

  // Demo clock: drives the vehicle and every stop/arrival value while the ride is live.
  useEffect(() => {
    if (!s.ride.playing || s.offline) return
    const h = setInterval(() => set(tick), 500)
    return () => clearInterval(h)
  }, [s.ride.playing, s.offline])
  // Simulated driver confirms Amy is seated a few seconds after verification; the same van and clock carry on into the ride.
  const ph = s.ride.phase, bh = s.ride.boardHelp
  useEffect(() => {
    if (ph !== 'verified' || s.offline) return
    const h = setTimeout(() => {
      set((x) => (x.ride.phase === 'verified' ? withPhase(x, 'onboard', { t: Math.max(x.ride.t, 9 * 60 + 52), playing: true, held: null, ramp: 0 }) : x))
      announce("You're on board. Your ride has started.")
    }, bh ? 12000 : 6000)
    return () => clearTimeout(h)
  }, [ph, bh, s.offline])
  // Quick-help requests: sent → waiting → simulated response (never while offline).
  const hs = s.ride.help?.state
  useEffect(() => {
    if (!hs || hs === 'responded' || s.offline) return
    const h = setTimeout(() => {
      set((x) => (x.ride.help ? patchRide(x, { help: { ...x.ride.help, state: x.ride.help.state === 'sent' ? 'waiting' : 'responded' } }) : x))
      if (hs === 'waiting') announce('Help is on the way')
    }, hs === 'sent' ? 1500 : 9000)
    return () => clearTimeout(h)
  }, [hs, s.offline])

  // Non-emergency requests, dispatch messages and caregiver texts: sending → sent (or failed) → acknowledged.
  const rr = s.ride
  const sending = [...Object.values(rr.assist ?? {}).map((a) => a!.state), rr.dispatch?.state, rr.cg?.state].includes('sending')
  useEffect(() => {
    if (!sending) return
    const h = setTimeout(() => set(settleSending), 1200)
    return () => clearTimeout(h)
  }, [sending])
  const awaiting = [...Object.values(rr.assist ?? {}).map((a) => a!.state), rr.dispatch?.state].includes('sent')
  useEffect(() => {
    if (!awaiting || s.offline) return
    const h = setTimeout(() => { set(ackAll); announce('Your request was answered') }, 6500)
    return () => clearTimeout(h)
  }, [awaiting, s.offline])

  const stack = stacks[tab]
  const route = stack[stack.length - 1]
  const Comp = SCREENS[route.name] ?? HomeScreen
  const hideNav = FULLSCREEN.has(route.name)

  return (
    <AppCtx.Provider value={ctx as Ctx}>
      <div className="flex min-h-screen flex-col items-center gap-6 px-0 py-0 lg:flex-row lg:items-start lg:justify-center lg:gap-10 lg:px-6 lg:py-8">
        {/* Amy's phone */}
        <div className="phone relative flex h-[100dvh] w-full max-w-[430px] flex-col overflow-hidden bg-canvas lg:box-content lg:h-[852px] lg:w-[393px] lg:rounded-[65px] lg:border-[11px] lg:border-[#0E1A2B] lg:shadow-2xl">
          <div aria-live="polite" role="status" className="sr-only">{msg}</div>
          <StatusBar min={s.clock.min} offline={s.offline} />
          {!s.introSeen ? (
            <IntroScreen />
          ) : (
            <>
              {route.name !== 'ride' && route.name !== 'emergency' && <OfflineBar />}
              <Comp key={stack.length + route.name + JSON.stringify(route.p ?? {})} p={route.p} />
              {!hideNav && <BottomNav tab={tab} onTab={(t) => { if (t === tab) setStacks((st) => ({ ...st, [t]: [st[t][0]] })); ctx.switchTab(t) }} />}
            </>
          )}
        </div>
        <Facilitator ctx={ctx} setTab={setTab} setStacks={setStacks} />
      </div>
    </AppCtx.Provider>
  )
}

function confirmAll(set: Ctx['set'], announce: (m: string) => void) {
  let any = false
  set((x) => {
    const notes = [...x.notes]
    let seq = x.seq
    const trips = x.trips.map((t) => {
      if (t.status === 'requested') {
        any = true
        notes.push({ id: 'n' + seq++, tone: 'success', title: t.kind === 'return' ? 'Return trip confirmed' : 'Your ride is confirmed', body: `Pickup window ${fmtR(t.proposal.pickup)}. Expected arrival ${fmtR(t.proposal.arrive)}.`, read: false })
        return { ...t, status: 'confirmed' as const }
      }
      if (t.pending) {
        any = true
        const d = t.pending.draft
        notes.push({ id: 'n' + seq++, tone: 'success', title: 'Your trip change is confirmed', body: `New pickup window ${fmtR(t.pending.proposal.pickup)}.`, read: false })
        return { ...t, date: d.date!, appointment: d.appointment, arriveBy: d.arriveBy, departAt: d.departAt, needs: d.needs, originId: d.originId, destId: d.destId, proposal: t.pending.proposal, pending: undefined }
      }
      return t
    })
    return { ...x, trips, notes, seq }
  })
  if (any) announce('Your booking is confirmed')
}
const fmtR = ([a, b]: [number, number]) => `${fmt(a)}–${fmt(b)}`

function BottomNav({ tab, onTab }: { tab: Tab; onTab: (t: Tab) => void }) {
  const items: [Tab, string, any][] = [['home', 'Home', Home], ['trips', 'My trips', CalendarDays], ['help', 'Help', CircleHelp], ['account', 'Account', UserRound]]
  return (
    <nav aria-label="Main" className="grid grid-cols-4 border-t border-line bg-white px-1 pt-1 pb-2">
      {items.map(([k, l, I]) => (
        <button key={k} onClick={() => onTab(k)} aria-current={tab === k ? 'page' : undefined} className={cx('flex min-h-16 flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-[0.9375rem] leading-tight font-bold', tab === k ? 'text-teal' : 'text-ink-2 hover:bg-canvas')}>
          <span className={cx('grid h-8 w-14 place-items-center rounded-full', tab === k && 'bg-teal-soft')}><I aria-hidden className="size-6" /></span>
          {l}
        </button>
      ))}
    </nav>
  )
}

// ---------- Facilitator panel (outside Amy's interface) ----------
function Facilitator({ ctx, setTab, setStacks }: { ctx: Ctx; setTab: (t: Tab) => void; setStacks: (f: any) => void }) {
  const { s, set } = ctx
  const ft = focusTrip(s)
  const nav = (t: Tab, routes: Route[]) => ctx.switchTab(t, routes)
  const openTrip = () => { const t = focusTrip(sRefGet(ctx)); if (t) nav('home', [{ name: 'home' }, { name: 'trip', p: { id: t.id } }]) }
  const r = s.ride
  const tr = r.traffic
  const canVerify = ['code', 'wrongCode', 'verifyHelp'].includes(r.phase) && r.codeShown
  const openRide = () => setTimeout(() => nav('home', [{ name: 'home' }, { name: 'ride' }]), 0)
  const startDemo = () => {
    resetRideView()
    set((x) => withPhase(resetRide({ ...x, introSeen: true }), 'onboard', { t: 9 * 60 + 52, playing: true, verifyBy: 'driver', codeShown: true }))
    nav('home', [{ name: 'home' }, { name: 'ride' }])
    ctx.announce("You're on board. Your arrival: 10:32 AM")
  }
  const B = ({ children, onClick, on }: { children: any; onClick: () => void; on?: boolean }) => (
    <button onClick={onClick} className={cx('min-h-10 rounded-lg border px-3 py-2 text-left text-[13px] leading-tight font-semibold', on ? 'border-[#F2A900] bg-[#F2A900] text-[#1b1b1b]' : 'border-white/20 bg-white/5 text-white hover:bg-white/15')}>
      {children}
    </button>
  )
  const H = ({ children }: { children: any }) => <h3 className="mt-4 mb-2 text-[11px] font-bold tracking-[0.12em] text-white/60 uppercase">{children}</h3>
  return (
    <aside aria-label="Facilitator controls (not part of Amy's app)" className="on-dark w-full max-w-[430px] bg-[#0E1A2B] p-5 text-white lg:sticky lg:top-8 lg:w-[340px] lg:rounded-3xl">
      <div className="flex items-center gap-2">
        <FlaskConical aria-hidden className="size-5 text-[#F2A900]" />
        <h2 className="text-[16px] font-bold">Facilitator panel</h2>
      </div>
      <p className="mt-1 text-[12px] leading-snug text-white/70">Research controls. Not part of Amy's app. Demo clock: {s.clock.date === '2026-10-07' ? 'Wed Oct 7' : 'Thu Oct 8'}, {fmt(s.clock.min)}</p>
      {ft && <p className="mt-1 text-[12px] text-white/70">Focus trip: {ft.status}{ft.delayed ? ' · delayed' : ''}{ft.pending ? ' · change pending' : ''}</p>}

      <button
        onClick={startDemo}
        className="mt-4 flex min-h-14 w-full items-center justify-center gap-2 rounded-xl bg-[#F4B544] px-4 text-[15px] font-extrabold text-[#1b1b1b] hover:brightness-105"
      >
        <Car aria-hidden className="size-5" /> Start in-vehicle demo
      </button>
      <p className="mt-1 text-[11px] leading-snug text-white/60">Opens Amy's active ride at 9:52 AM: boarded and verified, Amy and Sam on board, Jo waiting, arrival about 10:35 with moderate traffic.</p>
      <H>Start points</H>
      <div className="grid grid-cols-2 gap-2">
        <B onClick={() => { set((x) => ({ ...x, introSeen: true })); nav('home', [{ name: 'home' }]); setTimeout(() => startBooking({ ...ctx, s: sRefGet(ctx) }, 'new'), 0) }}>Start a new booking</B>
        <B onClick={() => { set((x) => ensureTrip({ ...x, clock: { date: '2026-10-07', min: 14 * 60 + 15 } })); setTimeout(openTrip, 0) }}>View a confirmed trip</B>
        <B onClick={() => { set((x) => ({ ...x, introSeen: false })) }}>Show introduction</B>
        <B onClick={() => { set((x) => ({ ...x, introSeen: true })); nav('account', [{ name: 'account' }, { name: 'caregiver' }]) }}>Open Emma's preview</B>
      </div>

      <H>Travel day (Thu Oct 8)</H>
      <div className="grid grid-cols-2 gap-2">
        <B onClick={() => { resetRideView(); set((x0) => { const x = resetRide(x0); const t = focusTrip(x)!; return note(patchRide(x, { playing: true }), 'info', 'Your ride is today', `Be ready at the Older Adult Center from ${fmt(t.proposal.pickup[0])}.`) }); setTimeout(() => nav('home', [{ name: 'home' }]), 0) }}>Begin travel day (9:20, clock running)</B>
        <B onClick={() => { resetRideView(); set((x) => { const y = resetRide(x); const t = focusTrip(y)!; return patchRide({ ...y, clock: { date: '2026-10-08', min: trackStart(t) - 1 } }, { t: trackStart(t) - 1, lastLiveT: trackStart(t) - 1, playing: true }) }); setTimeout(() => nav('trips', [{ name: 'trips' }]), 0) }}>1 min before tracking opens (My trips)</B>
        <B on={r.phase === 'onway'} onClick={() => { resetRideView(); set((x) => startTracking(x, true)); openRide() }}>Preview 15 min before pickup</B>
        <B on={r.phase === 'arrived'} onClick={() => { set((x) => withPhase(x, 'arrived', { t: 9 * 60 + 50, playing: false, codeShown: false, mismatch: false, wrongCount: 0, verifyBy: null, boardHelp: null })); ctx.announce('Your vehicle has arrived'); openRide() }}>Driver arrived</B>
      </div>
      <H>Driver's device (simulated)</H>
      <div className="grid grid-cols-2 gap-2">
        <B on={r.phase === 'verified' && r.verifyBy === 'driver'} onClick={() => { if (!canVerify) return; set((x) => withPhase(x, 'verified', { verifyBy: 'driver' })); ctx.announce('Ride verified') }}>Driver enters 7426{!canVerify ? ' (show code first)' : ''}</B>
        <B on={r.phase === 'wrongCode'} onClick={() => { if (!canVerify) return; set((x) => withPhase(x, 'wrongCode', { wrongCount: x.ride.wrongCount + 1 })); ctx.announce("That code didn't match") }}>Driver enters wrong code</B>
        <B on={r.verifyBy === 'coordinator'} onClick={() => { if (!['code', 'wrongCode', 'verifyHelp'].includes(r.phase)) return; set((x) => withPhase(x, 'verified', { verifyBy: 'coordinator', codeShown: true })); ctx.announce('A coordinator verified your ride') }}>Coordinator verifies</B>
        <B on={r.phase === 'onboard'} onClick={() => { if (r.phase !== 'verified') return; set((x) => withPhase(x, 'onboard', { t: Math.max(x.ride.t, 9 * 60 + 52), playing: true })); ctx.announce("You're on board") }}>Boarding complete{r.phase !== 'verified' ? ' (verify first)' : ''}</B>
      </div>
      <H>In vehicle</H>
      <div className="grid grid-cols-2 gap-2">
        <B onClick={() => { set(advanceStop); }}>Advance to next stop</B>
        <B on={r.playing} onClick={() => set((x) => patchRide(x, { playing: !x.ride.playing }))}>{r.playing ? 'Pause clock' : 'Play clock'}</B>
        <B on={r.speed === 3} onClick={() => set((x) => patchRide(x, { speed: x.ride.speed === 3 ? 1 : 3 }))}>Speed: {r.speed}×</B>
        <B on={r.reorder} onClick={() => { const d = derive(s); if (d.stops[3].status === 'done') return; set((x) => patchRide(x, { reorder: !x.ride.reorder, reorderSeen: false })); ctx.announce('Stop order changed') }}>{r.reorder ? 'Restore stop order' : 'Change stop order'}</B>
        <B onClick={() => { set((x) => (x.ride.help ? patchRide(x, { help: { ...x.ride.help, state: 'responded' } }) : x)); if (r.help) ctx.announce('Help is on the way') }}>Support responds</B>
        <B onClick={() => { set((x) => ({ ...x, introSeen: true })); ctx.switchTab('home', [{ name: 'home' }, { name: 'ride' }, { name: 'emergency' }]) }}>Emergency simulation</B>
        <B onClick={() => { set((x) => ({ ...x, introSeen: true, emma: x.emma.status === 'active' ? x.emma : { status: 'active', schedule: true, pickup: true, arrival: true, changes: true } })); nav('account', [{ name: 'account' }, { name: 'caregiver' }]) }}>Emma's view</B>
        <B on={r.phase === 'atDest'} onClick={() => { set((x) => withPhase(x, 'atDest', { t: Math.max(x.ride.t, derive(x).arrival), playing: false })); ctx.announce("You've arrived at Weill Cornell"); openRide() }}>Arrive at hospital</B>
        <B on={r.phase === 'droppedOff'} onClick={() => { if (r.phase !== 'atDest') return; set((x) => withPhase(x, 'droppedOff')); ctx.announce("You've been dropped off") }}>Driver confirms drop-off</B>
        <B onClick={() => { set(resetRide); nav('home', [{ name: 'home' }]) }}>Reset scenario</B>
      </div>
      <p className="mt-2 text-[12px] text-white/70">Ride: {r.phase} · {fmt(Math.floor(r.t))}{r.delayFrom != null ? ' · delayed' : ''}{s.offline ? ' · offline' : ''}</p>

      <H>Pickup guidance, help and delays</H>
      <div className="grid grid-cols-2 gap-2">
        <B onClick={() => { resetRideView(); set(startFromHome); nav('home', [{ name: 'home' }]); ctx.announce('Travel day, 9:36. Amy is at home.') }}>Start from demo Home (9:36)</B>
        <B on={r.walk.origin === 'current'} onClick={() => set((x) => patchRide(x, { walk: { ...x.ride.walk, origin: 'current', started: false, m: 0, at: false, locOff: false } }))}>Simulated current location</B>
        <B on={r.walk.at} onClick={() => { set((x) => patchRide(x, { walk: { ...x.ride.walk, started: true, at: true, m: walkTotal(x.ride.walk.origin) } })); ctx.announce("You're at the pickup point") }}>Reach pickup point</B>
        <B on={r.assist?.time?.state === 'ack'} onClick={() => { set((x) => { let y = x.ride.assist?.time ? x : requestAssist(x, 'time', { mins: 5 }); y = settleSending(y); return ackAssist(y, 'time') }); ctx.announce('Extra time approved') }}>Extra time + driver acknowledges</B>
        <B on={r.addStop} onClick={() => { set(toggleAddStop); ctx.announce(r.addStop ? 'Added stop removed' : 'Your route changed') }}>{r.addStop ? 'Remove shared-stop change' : 'Shared-stop change (+3 min)'}</B>
        <B on={r.delayFrom != null} onClick={() => { if (r.delayFrom != null) return; set((x) => note(triggerDelay(x), 'warn', 'Your ride is running late', 'Open your ride for the updated time.')); ctx.announce('Your ride is running late') }}>Traffic delay</B>
        <B onClick={() => { set((x) => (x.emma.status === 'none' ? { ...x, emma: { status: 'active', schedule: true, pickup: true, arrival: true, changes: true } } : x)); set((x) => patchRide(x, { cg: { state: 'sending', at: x.ride.t, text: 'Hi Emma, my ride is running late. — Amy' } })) }}>Notify caregiver</B>
        <B onClick={() => { if (r.delayFrom == null) return; set(resolveDelay); ctx.announce('Delay cleared. Back on track.') }}>Resolve delay</B>
        <B on={r.walk.locOff} onClick={() => set((x) => patchRide(x, { walk: { ...x.ride.walk, locOff: !x.ride.walk.locOff, ...(x.ride.walk.locOff ? {} : { origin: 'home', started: false, m: 0, at: false }) } }))}>Location: {r.walk.locOff ? 'UNAVAILABLE' : 'available'}</B>
        <B on={r.walk.routeOff} onClick={() => set((x) => patchRide(x, { walk: { ...x.ride.walk, routeOff: !x.ride.walk.routeOff } }))}>Walking route: {r.walk.routeOff ? 'UNAVAILABLE' : 'available'}</B>
        <B on={r.failNext} onClick={() => set((x) => patchRide(x, { failNext: !x.ride.failNext }))}>Next message fails: {r.failNext ? 'ON' : 'off'}</B>
        <B onClick={() => set((x) => ({ ...x, emma: { ...x.emma, status: x.emma.status === 'none' ? 'active' : 'none' } }))}>Caregiver: {s.emma.status === 'none' ? 'none · add' : 'Emma · remove'}</B>
      </div>

      <H>Traffic &amp; signals (simulated)</H>
      <div className="grid grid-cols-2 gap-2">
        <B on={tr.scenario !== 'moderate'} onClick={() => { const nx = ({ light: 'moderate', moderate: 'heavy', heavy: 'light' } as const)[tr.scenario]; set((x) => patchTraffic(x, { scenario: nx })); ctx.announce(`Traffic ${nx}. ${updateText(derive(patchTraffic(s, { scenario: nx })))}`) }}>Congestion: {tr.scenario} → change</B>
        <B onClick={() => set((x) => { const d = derive(x); const g = d.nextSig ?? d.sigAhead[0]; if (!g) return x; return patchTraffic(x, { shift: x.ride.traffic.shift + signalState(g, sigClock(x.ride.traffic, Date.now())).left }) })}>Advance signal cycle</B>
        <B onClick={() => set(passSignal)}>Move past next signal</B>
        <B on={tr.trafficOff} onClick={() => set((x) => patchTraffic(x, { trafficOff: !x.ride.traffic.trafficOff }))}>Traffic data: {tr.trafficOff ? 'UNAVAILABLE' : 'live'}</B>
        <B on={tr.signalOff} onClick={() => set((x) => patchTraffic(x, { signalOff: !x.ride.traffic.signalOff, lostT: x.ride.traffic.signalOff ? null : Math.floor(x.ride.t) }))}>Signal data: {tr.signalOff ? 'UNAVAILABLE' : 'live'}</B>
        <B onClick={() => { set((x) => patchTraffic({ ...x, offline: false }, { trafficOff: false, signalOff: false, lostT: null })); ctx.announce('Connection restored') }}>Restore connection</B>
        <B onClick={() => set(resetTraffic)}>Reset traffic scenario</B>
      </div>

      <H>Exceptions</H>
      <div className="grid grid-cols-2 gap-2">
        <B on={s.noMatch} onClick={() => set((x) => ({ ...x, noMatch: !x.noMatch }))}>No compatible ride: {s.noMatch ? 'ON' : 'off'}</B>
        <B on={s.offline} onClick={() => { set((x) => ({ ...x, offline: !x.offline, ride: { ...x.ride, lastLiveT: x.ride.t } })); ctx.announce(s.offline ? 'Connection restored' : 'Connection lost') }}>
          <span className="inline-flex items-center gap-1">{s.offline ? <WifiOff aria-hidden className="size-4" /> : <Wifi aria-hidden className="size-4" />} Connection: {s.offline ? 'LOST · restore' : 'online · drop'}</span>
        </B>
        <B on={!s.autoConfirm} onClick={() => set((x) => ({ ...x, autoConfirm: !x.autoConfirm }))}>Auto-confirm: {s.autoConfirm ? 'on' : 'OFF'}</B>
        <B onClick={() => confirmAll(set, ctx.announce)}>Confirm pending now</B>
        <B onClick={() => set((x) => ({ ...x, series: x.series.map((y) => (y.status === 'pending' ? { ...y, status: 'active' } : y)), ...(x.series.some((y) => y.status === 'pending') ? note(x, 'success', 'Repeating trip approved', 'Your repeating trip is now active.') : {}) }))}>Approve repeating requests</B>
        <B onClick={() => set((x) => (x.emma.status === 'invited' ? { ...x, emma: { ...x.emma, status: 'active' } } : x))}>Emma accepts invite</B>
      </div>

      <H>Display</H>
      <div className="grid grid-cols-3 gap-2">
        {(['standard', 'large', 'largest'] as const).map((k) => <B key={k} on={s.prefs.text === k} onClick={() => set((x) => ({ ...x, prefs: { ...x.prefs, text: k } }))}>{k}</B>)}
      </div>

      <button
        onClick={() => { if (confirm('Reset all sample data to a clean start?')) { localStorage.removeItem(KEY); set(() => seed()); const n = freshNav(); setTab(n.tab); setStacks(n.stacks) } }}
        className="mt-5 flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-white/30 text-[13px] font-bold hover:bg-white/10"
      >
        <RotateCcw aria-hidden className="size-4" /> Reset all sample data
      </button>
      <p className="mt-3 text-[11px] leading-snug text-white/50">Trips: {s.trips.length} · upcoming {upcoming(s).length}. Duplicate-safe: each request has one key.</p>
    </aside>
  )
}
const sRefGet = (ctx: Ctx) => (ctx as any).get() as AppState
export { sig, isFail }

// iPhone 15 status bar (393×852 pt): 54pt safe area, Time follows the trip clock.
function StatusBar({ min, offline }: { min: number; offline: boolean }) {
  const h = Math.floor(min / 60) % 12 || 12
  return (
    <div aria-hidden className="relative z-50 grid h-[54px] shrink-0 grid-cols-2 items-center bg-white text-[#111]">
      <span className="justify-self-start pl-8 pt-[3px] text-[17px] leading-none font-semibold tracking-[-0.02em] tabular-nums [font-family:-apple-system,'SF_Pro_Text',system-ui,sans-serif]">
        {h}:{String(Math.floor(min % 60)).padStart(2, '0')}
      </span>
      <span className="flex items-center justify-self-end gap-[6px] pr-7 pt-[3px]">
        <svg width="18" height="12" viewBox="0 0 18 12" fill="currentColor">
          {[[0, 8.5, 3], [5, 6, 5.5], [10, 3.2, 8.3], [15, 0, 11.5]].map(([x, y, hh], i) => (
            <rect key={i} x={x} y={y} width="3" height={hh} rx="1" opacity={offline && i > 0 ? 0.28 : 1} />
          ))}
        </svg>
        <svg width="16" height="12" viewBox="0 0 16 12" fill="currentColor" opacity={offline ? 0.28 : 1}>
          <path d="M8 2.4c2.3 0 4.4.9 6 2.4l1.1-1.1A10 10 0 0 0 8 .8 10 10 0 0 0 .9 3.7L2 4.8a8.4 8.4 0 0 1 6-2.4Z" />
          <path d="M8 5.6c1.4 0 2.7.5 3.7 1.4l1.1-1.1A7 7 0 0 0 8 4a7 7 0 0 0-4.8 1.9L4.3 7A5.5 5.5 0 0 1 8 5.6Z" />
          <path d="M8 8.6c.6 0 1.1.2 1.5.6L8 11.4 6.5 9.2c.4-.4.9-.6 1.5-.6Z" />
        </svg>
        <svg width="27" height="13" viewBox="0 0 27 13">
          <rect x="0.5" y="0.5" width="23" height="12" rx="3.8" fill="none" stroke="currentColor" opacity="0.4" />
          <rect x="2" y="2" width="16" height="9" rx="2.4" fill="currentColor" />
          <path d="M25 4.4v4.2a2.2 2.2 0 0 0 0-4.2Z" fill="currentColor" opacity="0.45" />
        </svg>
      </span>
    </div>
  )
}
