import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  Home, Siren, X, LocateFixed, Route as RouteIcon, ChevronRight, Check, Users, ListOrdered, Info, LifeBuoy, Volume2, WifiOff, RefreshCw,
  Phone, PhoneOff, MapPin, Car, ShieldCheck, Hand, Clock, Hospital, Accessibility, Loader2, Maximize2, Radio, CircleCheck, MessageCircleQuestion, HeartPulse, ArrowLeft, Bell, Layers, TrafficCone,
} from 'lucide-react'
import { useApp, Button, Notice, Toggle, Dialog, cx } from './ui'
import { fmt, DRIVER, EMMA, AMY, VEHICLE } from './data'
import { derive, RIDE_CODE, RIDERS, stopTitle, rideActive, sigClock, signalState, distText, CYCLE, type Derived, type Rider, type Stop, type Signal, type Phase } from './ride'
import { patchRide, withPhase, focusTrip, patchTraffic } from './rideActions'
import RideMap, { LEVEL_COLOR, type Cam } from './RideMap'
import { DelayAlert, LiveSharingCard, NeedHelpBtn, FindPickupBtn } from './guidance'
import { etaStatus, ETA_LABEL } from './data'

// Ride-screen view state survives Home ↔ ride navigation.
type Sheet = 'main' | 'stops' | 'people' | 'help' | 'details' | 'signal' | 'vehicle'
export const resetRideView = () => Object.assign(mem, { sheet: 'main', cam: 'follow', sel: null, who: null })
const mem: { sheet: Sheet; cam: Cam; sel: number | null; who: Rider | null } = { sheet: 'main', cam: 'follow', sel: null, who: null }

const r5 = (m: number): [number, number] => [m - 5, m + 5]
const DEADLINE = 10 * 60 + 45
export const speakText = (text: string) => {
  try {
    if ('speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined') {
      window.speechSynthesis.cancel()
      const u = new SpeechSynthesisUtterance(text)
      u.rate = 0.9
      window.speechSynthesis.speak(u)
      return true
    }
  } catch {}
  return false
}
export const updateText = (d: Derived) => {
  if (d.r.phase === 'atDest' || d.r.phase === 'droppedOff') return 'You have arrived at Weill Cornell Medical Center.'
  const arr = d.delayed ? `Expected arrival about ${fmt(d.arrival)}, between ${fmt(d.arrival - 5)} and ${fmt(d.arrival + 5)}.` : `Your arrival: ${fmt(Math.round(d.arrival))}.`
  const rest = d.nextIsAmy ? 'Your stop is next.' : `${d.before} ${d.before === 1 ? 'stop' : 'stops'} before yours.`
  return `${arr} About ${d.remaining} minutes remaining. ${rest}`
}

// Shared signal reader: one clock for map markers and the countdown card. Null = timing unavailable.
function useNow() {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => { const h = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(h) }, [])
  return now
}
type SigReader = (x: Signal) => { phase: Phase; left: number; next: Phase } | null
const sigReader = (d: Derived, now: number): SigReader => (x) => (!d.live || d.tr.signalOff ? null : signalState(x, sigClock(d.tr, now)))
const PH_TEXT: Record<Phase, string> = { red: 'Red', amber: 'Yellow', green: 'Green' }
const PH_MEAN: Record<Phase, string> = { red: 'stop', amber: 'changing', green: 'go' }
const LEVEL_TEXT = { light: 'Light traffic', moderate: 'Moderate traffic', heavy: 'Heavy traffic' }

function useLive() {
  const app = useApp()
  return derive(app.s)
}

// ---------- Return card for Home ----------
export function ReturnToRide() {
  const app = useApp()
  const d = useLive()
  if (!rideActive(app.s.ride)) return null
  const pre = d.pre
  const line = d.r.phase === 'onway' ? 'Vehicle on the way' : pre ? 'Your vehicle is here' : d.r.phase === 'atDest' || d.r.phase === 'droppedOff' ? 'Arrived at Weill Cornell' : `${d.delayed ? 'Expected arrival about' : 'Arrival'} ${fmt(Math.round(d.arrival))}`
  return (
    <button
      onClick={() => app.go('ride')}
      className="mb-4 flex min-h-20 w-full items-center gap-3 rounded-2xl bg-navy px-4 py-3 text-left text-white shadow-[0_10px_24px_-14px_rgba(24,49,83,.9)] hover:brightness-110"
    >
      <span className="relative grid size-12 shrink-0 place-items-center rounded-full bg-blue">
        {d.live && <span aria-hidden className="pulse-ring absolute inset-0 rounded-full bg-blue" />}
        <Car aria-hidden className="relative size-6" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-xl leading-tight font-extrabold">Return to your ride</span>
        <span className="block text-base leading-snug text-white/85">{line}{!d.live && ' · offline'}</span>
      </span>
      <ChevronRight aria-hidden className="size-7 shrink-0" />
    </button>
  )
}

// ---------- Active ride ----------
export function RideScreen() {
  const app = useApp()
  const { s } = app
  const d = useLive()
  const [sheet, setSheetS] = useState<Sheet>(mem.sheet)
  const [cam, setCamS] = useState<Cam>(mem.cam)
  const [sel, setSelS] = useState<number | null>(mem.sel)
  const [who, setWhoS] = useState<Rider | null>(mem.who)
  const setSheet = (v: Sheet) => { mem.sheet = v; setSheetS(v); if (v === 'main') { setSel(null); setWho(null); if (cam === 'focus') setCam('follow') } }
  const setCam = (v: Cam) => { mem.cam = v; setCamS(v) }
  const setSel = (v: number | null) => { mem.sel = v; setSelS(v) }
  const setWho = (v: Rider | null) => { mem.who = v; setWhoS(v) }
  const h1 = useRef<HTMLHeadingElement>(null)
  useEffect(() => { h1.current?.focus({ preventScroll: true }) }, [])
  const now = useNow()
  const sig = sigReader(d, now)
  const [seg, setSeg] = useState<number | null>(null)
  const [legend, setLegend] = useState(false)
  const showTraffic = s.ride.traffic.show

  // Spoken updates when a stop completes
  const doneCount = d.stops.filter((x) => x.status === 'done').length
  const prevDone = useRef(doneCount)
  useEffect(() => {
    if (doneCount !== prevDone.current) {
      const justDone = d.stops.filter((x) => x.status === 'done').slice(-1)[0]
      if (doneCount > prevDone.current && justDone && !d.pre) {
        const msg = `${stopTitle(justDone)} done. ${updateText(d)}`
        app.announce(msg)
        if (s.ride.speak) speakText(msg)
      }
      prevDone.current = doneCount
    }
  }, [doneCount])

  if (s.ride.phase === 'idle') {
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        <TopBar title="Your ride" />
        <main className="flex-1 px-5 pt-4"><p className="text-lg">Your ride hasn't started yet. Updates appear here on the day of travel.</p></main>
      </div>
    )
  }

  const focusPts = sel != null ? [d.stops[sel - 1].pos] : who ? d.stops.filter((x) => x.rider === who).map((x) => x.pos) : undefined
  const camNow: Cam = focusPts ? 'focus' : cam
  const expanded = sheet !== 'main'
  const sheetTitle = { stops: 'Stops', people: 'People', help: 'Help during your ride', details: 'Trip details', signal: 'Next traffic light', vehicle: 'Your vehicle and driver', main: '' }[sheet]

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-canvas">
      <TopBar title={d.pre ? 'Track my vehicle' : 'Your ride'} />
      <h1 ref={h1} tabIndex={-1} className="sr-only">{d.pre ? 'Track my vehicle' : 'Your ride'}</h1>
      {/* Map */}
      <div className={cx('relative min-h-[180px] flex-1', expanded && 'max-h-[38%]')}>
        <RideMap
          d={d} cam={camNow} focus={focusPts} frame={d.pre ? [d.stops[1].pos] : undefined} highlight={who ?? (sel != null ? d.stops[sel - 1].rider : null)} compact={expanded}
          traffic={{ show: showTraffic, sig, selSeg: seg, onSeg: (i) => { setLegend(false); setSeg(seg === i ? null : i) } }}
        />
        <p className="pointer-events-none absolute top-2 left-2 inline-flex items-center gap-1 rounded-md border border-navy/25 bg-white/95 px-2 py-1 text-sm font-extrabold tracking-wide text-navy uppercase shadow-sm">
          <Radio aria-hidden className="size-4" /> Simulation
        </p>
        <div className="absolute bottom-7 left-2 max-w-[calc(100%-7.5rem)]">
          <LiveChip d={d} />
        </div>
        <div className="absolute right-2 bottom-[3.25rem] flex flex-col items-end gap-2">
          {showTraffic && !legend && (
            <button onClick={() => { setLegend(true); setSeg(null) }} aria-expanded={false} className="flex min-h-11 items-center gap-1.5 rounded-full bg-white px-3 text-base font-bold shadow-md hover:bg-blue-soft">
              <TrafficCone aria-hidden className="size-5" /><span className="max-[359px]:sr-only">Key</span>
            </button>
          )}
          <MapBtn on={showTraffic} onClick={() => { setSeg(null); setLegend(false); app.set((x) => patchTraffic(x, { show: !x.ride.traffic.show })); app.announce(showTraffic ? 'Traffic hidden' : 'Traffic shown') }} icon={<Layers aria-hidden className="size-5" />}>Traffic</MapBtn>
        </div>
        {showTraffic && legend && <Legend d={d} onClose={() => setLegend(false)} />}
        <div className="absolute top-2 right-2 flex max-w-[calc(100%-9rem)] flex-wrap justify-end gap-2">
          <MapBtn on={camNow === 'follow'} onClick={() => { setSel(null); setWho(null); setCam('follow') }} icon={<LocateFixed aria-hidden className="size-5" />}>Recenter</MapBtn>
          <MapBtn on={camNow === 'route'} onClick={() => { setSel(null); setWho(null); setCam('route') }} icon={<RouteIcon aria-hidden className="size-5" />}>Whole route</MapBtn>
        </div>
      </div>
      {/* Sheet: the one scroll region */}
      <section aria-label={expanded ? sheetTitle : 'Ride status'} className={cx('relative z-10 -mt-4 flex min-h-0 shrink-0 flex-col rounded-t-3xl bg-white shadow-[0_-10px_30px_-18px_rgba(24,49,83,.5)]', expanded ? 'max-h-[62%] flex-[2_1_auto]' : 'max-h-[54%]')}>
        <div aria-hidden className="mx-auto mt-2 h-1.5 w-12 shrink-0 rounded-full bg-line" />
        {expanded && (
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-line px-4 pt-1 pb-2">
            <button onClick={() => setSheet('main')} className="flex min-h-12 shrink-0 items-center gap-1 rounded-xl px-2 text-lg font-bold text-teal hover:bg-teal-soft">
              <ArrowLeft aria-hidden className="size-6" /> Back
            </button>
            <h2 className="min-w-0 flex-1 truncate text-center text-xl leading-tight font-extrabold">{sheetTitle}</h2>
            <button onClick={() => setSheet('main')} aria-label="Close" className="grid size-12 shrink-0 place-items-center rounded-xl text-teal hover:bg-teal-soft">
              <X aria-hidden className="size-6" />
            </button>
          </div>
        )}
        {showTraffic && seg != null && <SegInfo d={d} i={seg} onClose={() => setSeg(null)} />}
        <div className="scroll-thin min-h-0 flex-1 overflow-y-auto px-4 pt-3 pb-5">
          {sheet === 'main' && <MainSheet d={d} open={setSheet} sig={sig} />}
          {sheet === 'signal' && <SignalSheet d={d} sig={sig} />}
          {(sheet === 'stops' || sheet === 'people') && (
            <>
              <Segmented value={sheet} onChange={(v) => { setSel(null); setWho(null); setSheet(v) }} />
              {sheet === 'stops' ? <StopList d={d} sel={sel} onSel={(n) => { setWho(null); setSel(sel === n ? null : n) }} /> : <People d={d} who={who} onWho={(k) => { setSel(null); setWho(who === k ? null : k) }} />}
            </>
          )}
          {sheet === 'help' && <HelpSheet d={d} />}
          {sheet === 'details' && <Details d={d} open={setSheet} />}
          {sheet === 'vehicle' && <VehicleDetails d={d} />}
        </div>
      </section>
    </div>
  )
}

function TopBar({ title }: { title: string }) {
  const app = useApp()
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-x-1 gap-y-1 bg-white px-2 py-1.5">
      <button onClick={() => app.back()} className="flex min-h-12 items-center gap-1 rounded-xl px-2 text-lg font-bold text-teal hover:bg-teal-soft">
        <ArrowLeft aria-hidden className="size-6" /> Back
      </button>
      <button onClick={() => app.switchTab('home', [{ name: 'home' }])} className="flex min-h-12 items-center gap-1.5 rounded-xl px-2 text-lg font-bold text-teal hover:bg-teal-soft">
        <Home aria-hidden className="size-6" /> Home
      </button>
      <span aria-hidden className="sr-only">{title}</span>
      <span className="flex-1" />
      <EmergencyBtn />
    </div>
  )
}
export function EmergencyBtn() {
  const app = useApp()
  return (
    <button onClick={() => app.go('emergency')} className="flex min-h-12 shrink-0 items-center gap-1.5 rounded-full bg-red px-4 text-lg font-extrabold text-white hover:bg-red-ink">
      <Siren aria-hidden className="size-5" /> Emergency
    </button>
  )
}

function MapBtn({ on, onClick, icon, children }: { on: boolean; onClick: () => void; icon: ReactNode; children: ReactNode }) {
  return (
    <button onClick={onClick} aria-pressed={on} className={cx('flex min-h-11 items-center gap-1.5 rounded-full px-3 text-base font-bold shadow-md', on ? 'bg-blue text-white' : 'bg-white text-ink hover:bg-blue-soft')}>
      {icon}<span className="max-[359px]:sr-only">{children}</span>
    </button>
  )
}

function LiveChip({ d }: { d: Derived }) {
  return d.live ? (
    <p className="inline-flex items-center gap-1.5 rounded-full bg-white/95 px-3 py-1.5 text-[0.9375rem] font-bold shadow-md">
      <span aria-hidden className="relative grid size-3 place-items-center"><span className="pulse-ring absolute inset-0 rounded-full bg-[#1E9E57]" /><span className="size-2.5 rounded-full bg-[#1E9E57]" /></span> Location updated just now
    </p>
  ) : (
    <p className="inline-flex items-center gap-1.5 rounded-full bg-navy px-3 py-1.5 text-[0.9375rem] font-bold text-white shadow-md">
      <WifiOff aria-hidden className="size-4 shrink-0" /> Last updated at {fmt(Math.floor(d.r.t))}
    </p>
  )
}

function Segmented({ value, onChange }: { value: Sheet; onChange: (v: 'stops' | 'people') => void }) {
  return (
    <div role="tablist" aria-label="Show" className="mb-3 grid grid-cols-2 gap-1 rounded-2xl bg-canvas p-1">
      {(['stops', 'people'] as const).map((k) => (
        <button key={k} role="tab" aria-selected={value === k} onClick={() => onChange(k)} className={cx('flex min-h-12 items-center justify-center gap-2 rounded-xl text-lg font-bold', value === k ? 'bg-white text-ink shadow' : 'text-ink-2')}>
          {k === 'stops' ? <ListOrdered aria-hidden className="size-5" /> : <Users aria-hidden className="size-5" />}{k === 'stops' ? 'Stops' : 'People'}
        </button>
      ))}
    </div>
  )
}

// ---------- Main sheet by phase ----------
function MainSheet({ d, open, sig }: { d: Derived; open: (s: Sheet) => void; sig: SigReader }) {
  const app = useApp()
  const r = d.r
  const offline = !d.live && (
    <div className="mb-3">
      <Notice tone="warn" title="No connection">
        Showing the last known position from {fmt(Math.floor(r.t))}.
        <div className="mt-2"><Button kind="secondary" icon={<RefreshCw aria-hidden className="size-5" />} onClick={() => { app.announce(app.get().offline ? 'Still no connection. We will keep trying.' : 'Connected') }}>Retry</Button></div>
      </Notice>
    </div>
  )
  if (r.phase === 'onway') return <>{offline}<PrePickup d={d} open={open} sig={sig} /></>
  if (d.pre) return <><WaitNote /><Boarding d={d} open={open} />{offline && <div className="mt-3">{offline}</div>}</>
  if (r.phase === 'atDest' || r.phase === 'droppedOff') return <><SafeArrival d={d} />{offline}</>

  const help = r.help
  return (
    <>
      {offline}
      <DelayAlert d={d} onView={() => open('stops')} />
      {r.reorder && !r.reorderSeen && (
        <div className="mb-3 rounded-2xl border border-blue/30 bg-blue-soft p-4" role="status">
          <p className="text-lg leading-snug font-extrabold">Stop order changed</p>
          <p className="mt-1 text-lg leading-snug">Jo's drop-off now comes before Sam's to shorten the route. Your arrival doesn't change.</p>
          <button onClick={() => app.set((x) => patchRide(x, { reorderSeen: true }))} className="mt-1 min-h-12 rounded-xl px-2 text-lg font-bold text-blue underline underline-offset-4">OK</button>
        </div>
      )}
      {help && <HelpStatus />}

      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <Kicker>{d.delayed ? 'Expected arrival' : 'Your arrival'}</Kicker>
        <StatusPill d={d} />
      </div>
      <p className={cx('mt-0.5 text-[2.25rem] leading-none font-extrabold tracking-tight min-[360px]:text-[2.5rem]', d.delayed ? 'text-amber-ink' : 'text-ink')}>
        {d.delayed && <span className="mr-2 text-2xl">about</span>}<span className="inline-block">{fmt(Math.round(d.arrival))}</span>
      </p>
      <p className="mt-1.5 text-lg font-semibold text-ink-2">About {d.remaining} minutes remaining</p>
      <NextLight d={d} sig={sig} onOpen={() => open('signal')} />
      <VehicleCard onOpen={() => open('vehicle')} />
      <div className="mt-4"><LiveSharingCard /></div>

      {d.nextIsAmy ? <YourStopNext d={d} /> : d.next && (
        <button onClick={() => open('stops')} className="mt-4 flex w-full items-center gap-3 rounded-2xl border border-line bg-canvas p-3 text-left hover:border-blue">
          <span className="max-[359px]:hidden"><StopDot x={d.next} /></span>
          <span className="min-w-0 flex-1">
            <span className="block text-base font-bold text-blue">Next stop · about {fmt(Math.round(d.next.time))}</span>
            <span className="block text-lg leading-snug font-bold">{stopTitle(d.next)}</span>
            <span className="block text-base text-ink-2">{d.before} {d.before === 1 ? 'stop' : 'stops'} before yours</span>
          </span>
          <ChevronRight aria-hidden className="size-6 shrink-0 text-ink-2" />
        </button>
      )}

      <div className="mt-4 grid grid-cols-2 gap-2 min-[400px]:grid-cols-4">
        <Action icon={<RouteIcon aria-hidden className="size-6" />} onClick={() => open('stops')}>Stops</Action>
        <Action icon={<Users aria-hidden className="size-6" />} onClick={() => open('people')}>People</Action>
        <Action icon={<Info aria-hidden className="size-6" />} onClick={() => open('details')}>Trip details</Action>
        <Action icon={<LifeBuoy aria-hidden className="size-6" />} onClick={() => open('help')}>Help</Action>
      </div>
      <div className="mt-3"><NeedHelpBtn /></div>
      <p className="mt-3 text-center text-base text-ink-2">{d.onboard} on board{d.joining ? ` · ${d.joining} joining later` : ''}</p>
    </>
  )
}
// ---------- Traffic ----------
function TrafficLight({ phase, size = 'md' }: { phase: Phase | null; size?: 'md' | 'lg' }) {
  const lamp = { red: 'bg-[#FF4B3E]', amber: 'bg-[#FFB21A]', green: 'bg-[#2BD46A]' }
  const dot = size === 'lg' ? 'size-4' : 'size-3'
  return (
    <span aria-hidden className={cx('inline-flex shrink-0 flex-col items-center rounded-lg bg-[#1B2533]', size === 'lg' ? 'gap-1.5 px-2 py-2' : 'gap-1 px-1.5 py-1.5')}>
      {(['red', 'amber', 'green'] as Phase[]).map((p) => <span key={p} className={cx('rounded-full', dot, phase === p ? lamp[p] : 'bg-[#3A4656]')} />)}
    </span>
  )
}
const lastUpdate = (d: Derived) => fmt(Math.floor(!d.live ? d.r.lastLiveT : d.tr.lostT ?? d.r.t))
// Countdown seconds live on the map beside the intersection; this card says what the light means for the ride.
function NextLight({ d, sig, onOpen }: { d: Derived; sig: SigReader; onOpen: () => void }) {
  const x = d.nextSig
  if (!x) return (
    <p className="mt-3 flex items-center gap-2 rounded-2xl border border-line bg-canvas px-3 py-2.5 text-lg font-semibold text-ink-2">
      <TrafficLight phase={null} /> No upcoming traffic light
    </p>
  )
  const st = sig(x)
  const doing = !st ? 'Timing unavailable' : d.held ? `Stopped at ${PH_TEXT[st.phase].toLowerCase()} light` : d.slowing ? `Slowing for ${PH_TEXT[st.phase].toLowerCase()} light` : st.phase === 'green' ? 'Green light · continuing' : `${PH_TEXT[st.phase]} light ahead`
  return (
    <button onClick={onOpen} className="relative mt-3 flex w-full items-center gap-3 rounded-2xl border border-line bg-canvas py-3 pr-10 pl-3 text-left hover:border-blue">
      <TrafficLight phase={st?.phase ?? null} />
      <span className="min-w-0 flex-1">
        <span className="block text-base font-bold text-ink-2">Next traffic light · {distText(Math.max(0, x.d - d.tdist))} ahead</span>
        <span className="block text-lg leading-snug font-extrabold">{doing}</span>
        <span className="block text-base text-ink-2">{st ? `${x.name} · countdown on map` : `Last updated ${lastUpdate(d)}`}</span>
      </span>
      <ChevronRight aria-hidden className="absolute top-1/2 right-2 size-6 -translate-y-1/2 text-ink-2" />
    </button>
  )
}
function SignalSheet({ d, sig }: { d: Derived; sig: SigReader }) {
  const x = d.nextSig
  if (!x) return <p className="text-lg">No upcoming traffic light on your route.</p>
  const st = sig(x)
  return (
    <div key={x.id} className="fade-up">
      <div className="flex items-center gap-4">
        <TrafficLight phase={st?.phase ?? null} size="lg" />
        <div className="min-w-0">
          <p className="text-xl leading-tight font-extrabold">{x.name}</p>
          <p className="text-lg text-ink-2">{distText(Math.max(0, x.d - d.tdist))} ahead · {x.dir}</p>
        </div>
      </div>
      {st ? (
        <div className="mt-4 rounded-2xl bg-canvas p-4">
          <p className="text-xl font-extrabold">{PH_TEXT[st.phase]} ({PH_MEAN[st.phase]})</p>
          <p className="mt-1 text-lg">{d.held ? 'Your vehicle is stopped before the line and will move on green.' : d.slowing ? 'Your vehicle is slowing to stop before the line.' : 'Your vehicle can continue.'} Then {PH_TEXT[st.next].toLowerCase()}.</p>
          <p className="mt-1 text-base text-ink-2">The seconds remaining are shown on the map, beside the intersection.</p>
        </div>
      ) : (
        <div className="mt-4"><Notice tone="warn" title="Timing unavailable">Signal information isn't available right now. Last updated {lastUpdate(d)}.</Notice></div>
      )}
      <h3 className="mt-4 text-base font-bold tracking-wide text-ink-2 uppercase">Signal cycle</h3>
      <ol className="mt-1 flex flex-wrap gap-2">
        {CYCLE.map(([ph, len]) => (
          <li key={ph} className={cx('flex items-center gap-2 rounded-full border px-3 py-1 text-base font-bold', st?.phase === ph ? 'border-navy bg-navy text-white' : 'border-line')}>
            <span aria-hidden className={cx('size-3 rounded-full', { red: 'bg-[#FF4B3E]', amber: 'bg-[#FFB21A]', green: 'bg-[#2BD46A]' }[ph])} />
            {PH_TEXT[ph]} {len} s
          </li>
        ))}
      </ol>
      {d.sigAhead.length > 1 && (
        <>
          <h3 className="mt-4 text-base font-bold tracking-wide text-ink-2 uppercase">Later on your route</h3>
          <ul className="mt-1 divide-y divide-line">
            {d.sigAhead.slice(1, 4).map((y) => <li key={y.id} className="flex flex-wrap justify-between gap-x-3 py-2 text-lg"><span className="font-semibold">{y.name}</span><span className="text-ink-2">{distText(y.d - d.tdist)}</span></li>)}
          </ul>
        </>
      )}
      <p className="mt-4 text-base text-ink-2">Simulated signal timing for this demo. Shows the light facing your vehicle, not pedestrian or cross-street signals.</p>
    </div>
  )
}
function SegInfo({ d, i, onClose }: { d: Derived; i: number; onClose: () => void }) {
  const g = d.segs[i]
  const ahead = !g.passed
  const left = Math.max(0, g.extra - (d.tr.lag[i] ?? 0))
  const mins = Math.round(ahead ? left : g.extra)
  const text = d.tr.trafficOff ? 'Traffic information unavailable.' : `${LEVEL_TEXT[g.level]}${mins > 0 ? ` — about ${mins} ${mins === 1 ? 'minute' : 'minutes'} of additional travel` : ' — no extra time expected'}.`
  return (
    <div role="status" className="fade-up mx-4 mt-2 flex shrink-0 items-start gap-2 rounded-2xl border border-line bg-canvas p-3">
      <span aria-hidden className="mt-1.5 h-1.5 w-6 shrink-0 rounded-full" style={{ background: d.tr.trafficOff ? LEVEL_COLOR.unknown : LEVEL_COLOR[g.level] }} />
      <p className="min-w-0 flex-1 text-base leading-snug"><span className="block font-extrabold">{g.name}{g.passed ? ' (passed)' : ''}</span>{text}</p>
      <button onClick={onClose} aria-label="Close traffic details" className="-m-1 grid size-11 shrink-0 place-items-center rounded-xl text-ink-2 hover:bg-canvas"><X aria-hidden className="size-5" /></button>
    </div>
  )
}
function Legend({ d, onClose }: { d: Derived; onClose: () => void }) {
  const rows: [string, string, boolean][] = [[LEVEL_COLOR.light, 'Light', false], [LEVEL_COLOR.moderate, 'Moderate', false], [LEVEL_COLOR.heavy, 'Heavy', false], [LEVEL_COLOR.unknown, 'No data', true]]
  return (
    <div className="fade-up absolute right-2 bottom-7 left-2 z-10 rounded-2xl bg-white px-3 pt-2 pb-2.5 shadow-lg">
      <div className="flex items-center justify-between gap-2">
        <p className="text-base font-extrabold">Traffic key{d.tr.trafficOff && <span className="font-semibold text-ink-2"> · data unavailable</span>}</p>
        <button onClick={onClose} aria-expanded aria-label="Close traffic key" className="-m-1.5 grid size-11 shrink-0 place-items-center rounded-xl hover:bg-canvas"><X aria-hidden className="size-5" /></button>
      </div>
      <ul className="grid grid-cols-2 gap-x-3 gap-y-0.5 text-base">
        {rows.map(([c, t, dash]) => (
          <li key={t} className="flex items-center gap-2">
            <svg aria-hidden width="24" height="8" className="shrink-0"><line x1="1" y1="4" x2="23" y2="4" stroke={c} strokeWidth="6" strokeDasharray={dash ? '6 4' : undefined} /></svg>{t}
          </li>
        ))}
      </ul>
      <p className="mt-1 text-sm leading-snug text-ink-2">Lights show the signal facing your vehicle. Tap a road for details. Simulated.</p>
    </div>
  )
}
const Kicker = ({ children }: { children: ReactNode }) => <p className="text-base font-bold tracking-wide text-ink-2 uppercase">{children}</p>
const Big = ({ children }: { children: ReactNode }) => <p className="text-[1.875rem] leading-tight font-extrabold">{children}</p>
function Action({ icon, children, onClick }: { icon: ReactNode; children: ReactNode; onClick: () => void }) {
  return (
    <button onClick={onClick} className="flex min-h-[4.5rem] flex-col items-center justify-center gap-1 rounded-2xl border border-line bg-white px-1 py-2 text-base leading-tight font-bold text-ink hover:border-teal hover:bg-teal-soft">
      <span className="text-teal">{icon}</span>{children}
    </button>
  )
}

function StatusPill({ d }: { d: Derived }) {
  const app = useApp()
  const st = etaStatus(d.arrival, focusTrip(app.s)?.arriveBy ?? DEADLINE)
  const c = { ontrack: 'bg-teal-soft text-teal', tight: 'bg-amber-soft text-amber-ink', late: 'bg-red-soft text-red-ink', unknown: 'bg-canvas text-ink-2' }[st]
  return <p className={cx('rounded-full px-3 py-0.5 text-base font-bold', c)}>{ETA_LABEL[st]}</p>
}
// Approved extra time stays visible through arrival and boarding.
function WaitNote() {
  const app = useApp()
  const a = app.s.ride.assist?.time
  if (!a || a.state !== 'ack' || !['onway', 'arrived', 'code', 'wrongCode', 'verifyHelp'].includes(app.s.ride.phase)) return null
  return <p role="status" className="my-3 flex items-start gap-2 rounded-xl bg-teal-soft p-3 text-lg leading-snug"><Clock aria-hidden className="mt-1 size-5 shrink-0 text-teal" /><span><b>{a.by} will wait until {fmt(a.until ?? 0)}.</b> No need to rush.</span></p>
}
function YourStopNext({ d }: { d: Derived }) {
  const app = useApp()
  const r = app.s.ride
  return (
    <div className="mt-4 rounded-2xl bg-teal p-4 text-white on-dark" role="status">
      <p className="text-base font-bold tracking-wide text-white/85 uppercase">Your stop is next</p>
      <p className="mt-0.5 text-xl leading-snug font-extrabold">Weill Cornell Medical Center</p>
      <p className="text-lg">525 E 68th St · about {fmt(Math.round(d.arrival))}</p>
      <p className="mt-2 text-base leading-snug text-white/90">Main entrance on East 68th Street (sample instructions).</p>
      <p className="mt-2 flex items-start gap-2 rounded-xl bg-white/15 p-2.5 text-lg leading-snug font-bold"><Accessibility aria-hidden className="mt-0.5 size-5 shrink-0" />Take your rollator and belongings.</p>
      <button
        onClick={() => { app.set((x) => patchRide(x, { exitHelp: true })); app.announce('Request sent. The driver will be asked to help you out.') }}
        disabled={r.exitHelp}
        className="mt-3 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-white px-4 text-lg font-extrabold text-teal disabled:opacity-90"
      >
        {r.exitHelp ? <><Check aria-hidden className="size-5" /> Request sent for help getting out</> : <><Hand aria-hidden className="size-5" /> Help getting out</>}
      </button>
    </div>
  )
}

// ---------- Boarding verification ----------
function Boarding({ d, open }: { d: Derived; open: (s: Sheet) => void }) {
  const app = useApp()
  const r = d.r
  const set = (p: Parameters<typeof patchRide>[1]) => app.set((x) => patchRide(x, p))
  const state = r.phase === 'verified' ? (r.boardHelp === 'help' ? 'Boarding assistance' : 'Ride verified') : r.phase === 'verifyHelp' ? 'Getting help to verify' : r.codeShown ? 'Waiting for driver verification' : 'Ready to show code'

  if (r.mismatch) return (
    <>
      <div className="rounded-2xl border-2 border-red bg-red-soft p-4" role="alert">
        <p className="text-xl font-extrabold text-red-ink">Don't board yet</p>
        <p className="mt-1 text-lg leading-snug">Stay at the entrance. Trip support can check which vehicle is yours.</p>
      </div>
      <div className="mt-4 grid gap-2">
        <Button icon={<Phone aria-hidden className="size-5" />} onClick={() => app.go('contact', { simulated: true })}>Call trip support (simulated)</Button>
        <Button kind="ghost" onClick={() => set({ mismatch: false })}>Check the vehicle again</Button>
      </div>
    </>
  )
  if (r.phase === 'arrived' && !r.codeShown) return (
    <>
      <p role="status" className="inline-flex items-center gap-1.5 rounded-full bg-teal px-3 py-1 text-base font-bold text-white"><CircleCheck aria-hidden className="size-4" /> Arrived · waiting for you</p>
      <p className="mt-2 text-[1.75rem] leading-tight font-extrabold">Your vehicle has arrived</p>
      <p className="mt-1 text-lg leading-snug text-ink-2">At the front entrance, 546 Main Street. Check the plate before you board.</p>
      <VehicleCard onOpen={() => open('vehicle')} />
      <div className="mt-4 grid gap-2">
        <Button icon={<Check aria-hidden className="size-5" />} onClick={() => { app.set((x) => withPhase(x, 'code')); app.announce('Ready to show your code') }}>This is my vehicle</Button>
        <Button kind="ghost" onClick={() => set({ mismatch: true })}>Vehicle details don't match</Button>
      </div>
    </>
  )
  // code / wrongCode / verifyHelp / verified
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Kicker>Boarding</Kicker>
        <span role="status" className={cx('inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-base font-bold', r.phase === 'verified' ? 'bg-teal text-white' : 'bg-blue-soft text-blue')}>
          {r.phase === 'verified' ? <ShieldCheck aria-hidden className="size-4" /> : r.codeShown ? <Loader2 aria-hidden className="spin size-4" /> : null}{state}
        </span>
      </div>
      {r.phase === 'verified' ? (
        <>
          <p className="mt-2 text-[1.75rem] leading-tight font-extrabold">Ride verified</p>
          <p className="mt-1 text-lg leading-snug text-ink-2">{r.verifyBy === 'coordinator' ? 'A coordinator confirmed your ride. ' : 'Marcus confirmed your code. '}Board when you're ready.</p>
          {r.boardHelp && (
            <div className="mt-3">
              <Notice tone="success" title={r.boardHelp === 'time' ? 'Marcus knows you need a little more time' : 'Marcus will help you board'}>Take your time. Your ride won't leave without you.</Notice>
            </div>
          )}
          <div className="mt-4 grid gap-2">
            <Button kind="secondary" icon={<Clock aria-hidden className="size-5" />} onClick={() => { set({ boardHelp: 'time' }); app.announce('Request sent: you need a little more time') }}>I need a little more time</Button>
            <Button kind="secondary" icon={<Accessibility aria-hidden className="size-5" />} onClick={() => { set({ boardHelp: 'help' }); app.announce('Request sent: help boarding') }}>I need help boarding</Button>
          </div>
          <p className="mt-3 flex items-center gap-2 text-base text-ink-2"><Loader2 aria-hidden className="spin size-4 shrink-0" />Your ride starts once {DRIVER.short} confirms you're seated.</p>
        </>
      ) : (
        <>
          {r.phase === 'wrongCode' && <div className="mt-3"><Notice tone="warn" title="That code didn't match" live>Please say your code again, slowly: 7, 4, 2, 6.</Notice></div>}
          {r.phase === 'verifyHelp' && <div className="mt-3"><Notice tone="info" title="A coordinator is checking your ride" live>Your trip is not cancelled. Please stay with the vehicle. (Simulated.)</Notice></div>}
          {!r.codeShown ? (
            <>
              <p className="mt-2 text-xl leading-snug font-extrabold">Show your ride code to the driver</p>
              <div className="mt-4"><Button onClick={() => { app.set((x) => patchRide(x, { codeShown: true })); app.announce(`Your ride code is ${RIDE_CODE.split('').join(' ')}. Tell this code to your driver.`) }}>Show my code</Button></div>
            </>
          ) : (
            <div className="mt-3 rounded-2xl bg-navy p-4 text-center text-white">
              <p className="text-lg font-bold text-white/85">Your ride code:</p>
              <p className="mt-1 font-mono text-[3.25rem] leading-none font-extrabold tracking-[0.2em]" aria-label={RIDE_CODE.split('').join(' ')}>{RIDE_CODE}</p>
              <p className="mt-2 text-lg font-bold">Tell this code to your driver.</p>
            </div>
          )}
          <VehicleCard onOpen={() => open('vehicle')} />
          {r.phase !== 'verifyHelp' && (
            <button onClick={() => { app.set((x) => withPhase(x, 'verifyHelp')); app.announce('Request sent to a coordinator') }} className="mt-3 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl text-lg font-bold text-teal underline underline-offset-4">
              <MessageCircleQuestion aria-hidden className="size-5" /> I need help verifying
            </button>
          )}
        </>
      )}
    </>
  )
}

// Compact identification card: photo, plate and color first — the things Amy checks at the curb.
function VehicleCard({ onOpen }: { onOpen: () => void }) {
  return (
    <button onClick={onOpen} aria-label={`Your vehicle and driver: ${VEHICLE.color} ${VEHICLE.full}, plate ${spell(VEHICLE.plate)}, driver ${DRIVER.name}. Open full details.`} className="mt-3 block w-full rounded-2xl border border-line bg-white p-3 text-left shadow-[0_1px_2px_rgba(17,39,71,.06)] hover:border-blue">
      <span className="flex items-center justify-between gap-2">
        <span className="text-base font-bold tracking-wide text-ink-2 uppercase">Your vehicle and driver</span>
        <Maximize2 aria-hidden className="size-5 shrink-0 text-blue" />
      </span>
      <span className="mt-2 flex items-start gap-3">
        <VanPhoto className="h-[4.5rem] w-24 shrink-0 rounded-xl" />
        <span className="min-w-0 flex-1">
          <Plate />
          <span className="mt-1 block text-lg leading-snug font-extrabold break-words">{VEHICLE.color} {VEHICLE.make} {VEHICLE.model}</span>
        </span>
      </span>
      <span className="mt-2 flex items-center gap-2 border-t border-line pt-2">
        <DriverPhoto size="sm" />
        <span className="min-w-0 flex-1 text-lg leading-snug"><span className="text-ink-2">Driver </span><span className="font-bold break-words">{DRIVER.name}</span></span>
        <ChevronRight aria-hidden className="size-6 shrink-0 text-ink-2" />
      </span>
    </button>
  )
}
const spell = (p: string) => p.replace('-', ' ').split('').join(' ')
function Plate({ big }: { big?: boolean }) {
  return (
    <span className={cx('inline-flex flex-col items-center rounded-lg border-[3px] border-navy bg-white leading-none', big ? 'px-4 pt-1 pb-1.5' : 'px-2.5 pt-0.5 pb-1')}>
      <span className={cx('font-bold tracking-[0.15em] text-ink-2 uppercase', big ? 'text-xs' : 'text-[0.625rem]')}>Plate</span>
      <span className={cx('font-mono font-extrabold tracking-[0.08em] text-navy', big ? 'text-[2.25rem]' : 'text-[1.625rem]')}>{VEHICLE.plate}</span>
    </span>
  )
}
function VanPhoto({ className }: { className?: string }) {
  const [ok, setOk] = useState(true)
  return ok ? (
    <img src={VEHICLE.photo} alt={VEHICLE.photoAlt} onError={() => setOk(false)} className={cx('bg-line object-cover object-[70%_60%]', className)} />
  ) : (
    <span role="img" aria-label={VEHICLE.photoAlt} className={cx('grid place-items-center bg-canvas text-ink-2', className)}><Car aria-hidden className="size-8" /></span>
  )
}
function VehicleDetails({ d }: { d: Derived }) {
  const where = d.r.phase === 'onway' ? 'On the way to you' : d.pre ? 'At your pickup' : `On board · ${d.where}`
  return (
    <div className="fade-up">
      <VanPhoto className="aspect-[16/10] w-full rounded-2xl" />
      <p className="mt-1 text-sm text-ink-2">Sample photo of the same model and color.</p>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <Plate big />
        <p className="text-lg leading-snug"><span className="block font-extrabold">{VEHICLE.color}</span><span className="text-ink-2">{VEHICLE.colorText}</span></p>
      </div>
      <dl className="mt-4 grid gap-3 text-lg">
        <div><dt className="text-base font-semibold text-ink-2">Make and model</dt><dd className="font-bold break-words">{VEHICLE.make} {VEHICLE.model} · {VEHICLE.full}</dd></div>
        <div><dt className="text-base font-semibold text-ink-2">Color</dt><dd className="font-bold">{VEHICLE.color}</dd></div>
        <div><dt className="text-base font-semibold text-ink-2">Accessibility</dt><dd className="font-bold">{VEHICLE.access}</dd></div>
        <div><dt className="text-base font-semibold text-ink-2">Vehicle number</dt><dd className="font-bold">{VEHICLE.number}</dd></div>
        <div><dt className="text-base font-semibold text-ink-2">Right now</dt><dd className="font-bold">{where}</dd></div>
      </dl>
      <div className="mt-4 flex items-center gap-3 rounded-2xl bg-canvas p-3">
        <DriverPhoto />
        <div className="min-w-0">
          <p className="text-base text-ink-2">Your driver</p>
          <p className="text-xl leading-tight font-extrabold break-words">{DRIVER.name}</p>
        </div>
      </div>
      <p className="mt-3 text-base text-ink-2">On the map, your vehicle is the white van with a navy outline. Sample plate and driver for this prototype.</p>
    </div>
  )
}

// ---------- Before pickup ----------
function PrePickup({ d, open, sig }: { d: Derived; open: (s: Sheet) => void; sig: SigReader }) {
  const app = useApp()
  const ft = focusTrip(app.s)
  const sam = d.stops[0]
  const first = sam.status !== 'done'
  return (
    <>
      <DelayAlert d={d} onView={() => open('stops')} />
      <p role="status" className="inline-flex items-center gap-1.5 rounded-full bg-blue-soft px-3 py-1 text-base font-bold text-blue"><Car aria-hidden className="size-4" /> On the way</p>
      <p className="mt-2 text-[1.75rem] leading-tight font-extrabold">Your vehicle is on the way</p>
      <div className="mt-2 flex flex-wrap items-end gap-x-4 gap-y-1">
        <p><span className="block text-base font-semibold text-ink-2">Arriving about</span><span className="text-[2.25rem] leading-none font-extrabold tabular-nums">{fmt(Math.round(d.pickupEta))}</span></p>
        <p className="pb-1 text-xl font-extrabold text-teal">{d.pickupLeft <= 0 ? 'Any moment' : `${d.pickupLeft} ${d.pickupLeft === 1 ? 'minute' : 'minutes'} away`}</p>
      </div>
      <p className="mt-2 text-lg leading-snug text-ink-2">{first ? `Picking up ${RIDERS.sam.name} first, then you.` : 'You are the next pickup.'} Wait on the Main Street sidewalk at the door marked 546.</p>
      <WaitNote />
      <div className="mt-3 grid gap-2">
        {ft && <FindPickupBtn tripId={ft.id} />}
        <NeedHelpBtn />
      </div>
      {d.nextSig && <NextLight d={d} sig={sig} onOpen={() => open('signal')} />}
      <VehicleCard onOpen={() => open('vehicle')} />
    </>
  )
}

function DriverPhoto({ size = 'md' }: { size?: 'sm' | 'md' }) {
  const [ok, setOk] = useState(true)
  const c = size === 'sm' ? 'size-10 text-lg' : 'size-16 text-2xl'
  return ok ? (
    <img src={DRIVER.photo} alt={`Photo of driver ${DRIVER.name}`} onError={() => setOk(false)} className={cx('shrink-0 rounded-full bg-line object-cover', c)} />
  ) : (
    <span role="img" aria-label={`Driver ${DRIVER.name}`} className={cx('grid shrink-0 place-items-center rounded-full bg-navy font-extrabold text-white', c)}>M</span>
  )
}

// ---------- Stops ----------
function StopDot({ x }: { x: Stop }) {
  if (x.isAmyDest) return <span className="grid size-10 shrink-0 place-items-center rounded-full bg-teal text-white"><Hospital aria-hidden className="size-5" /></span>
  if (x.status === 'done') return <span className="grid size-10 shrink-0 place-items-center rounded-full bg-[#E7EBF0] text-ink-2"><Check aria-hidden className="size-5" /></span>
  if (x.status === 'next') return <span className="grid size-10 shrink-0 place-items-center rounded-full bg-blue text-lg font-extrabold text-white">{x.n}</span>
  return <span className="grid size-10 shrink-0 place-items-center rounded-full border-2 border-ink-2/50 bg-white text-lg font-extrabold text-ink-2">{x.n}</span>
}
function StopList({ d, sel, onSel }: { d: Derived; sel: number | null; onSel: (n: number) => void }) {
  return (
    <>
      {d.r.reorder && <div className="mb-3"><Notice tone="info" title="Order changed">Jo's drop-off moved before Sam's to shorten the route. Your arrival is the same.</Notice></div>}
      <ol className="relative">
        {d.stops.flatMap((x) => (x.isAmyDest && d.addStop ? [{ added: true as const, x }, { added: false as const, x }] : [{ added: false as const, x }])).map(({ added, x }, i, all) => {
          if (added) return (
            <li key="add" className="relative pb-2">
              <span aria-hidden className="absolute top-11 bottom-0 left-[1.6rem] w-1 rounded bg-blue/40" />
              <div className="relative flex w-full items-center gap-3 rounded-2xl bg-amber-soft p-1.5">
                <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-full border-4 border-amber-line bg-white text-base font-extrabold">+</span>
                <span className="min-w-0 flex-1">
                  <span className="block text-lg leading-snug font-bold">Added shared pickup · Upper East Side</span>
                  <span className="block text-base font-semibold text-amber-ink">{d.addStop!.done ? 'Done' : `New · about ${fmt(Math.round(d.addStop!.time))} · adds about 3 min`}</span>
                </span>
              </div>
            </li>
          )
          const label = x.status === 'done' ? `Done ${fmt(Math.round(x.time))}` : x.isAmyDest ? `Your stop · about ${fmt(Math.round(x.time))}` : x.status === 'next' ? `Next · about ${fmt(Math.round(x.time))}` : `Later · about ${fmt(Math.round(x.time))}`
          const open = sel === x.n
          return (
            <li key={x.n} className="relative pb-2">
              {i < all.length - 1 && <span aria-hidden className={cx('absolute top-11 bottom-0 left-[1.6rem] w-1 rounded', x.status === 'done' ? 'bg-[#C9D1DC]' : 'bg-blue/40')} />}
              <button onClick={() => onSel(x.n)} aria-expanded={open} className={cx('relative flex w-full items-center gap-3 rounded-2xl p-1.5 text-left', open ? 'bg-blue-soft ring-2 ring-blue' : 'hover:bg-canvas', x.isAmyDest && !open && 'bg-teal-soft')}>
                <StopDot x={x} />
                <span className="min-w-0 flex-1">
                  <span className={cx('block text-lg leading-snug font-bold', x.status === 'done' && 'text-ink-2')}>{stopTitle(x)}{x.rider === 'amy' && x.kind === 'pickup' && x.status === 'done' && ' · boarded'}</span>
                  <span className={cx('block text-base font-semibold', x.status === 'next' ? 'text-blue' : x.isAmyDest ? 'text-teal' : 'text-ink-2')}>{label}</span>
                </span>
              </button>
              {open && (
                <div className="mt-1 ml-[3.6rem] rounded-xl border border-line bg-white p-3 text-lg leading-snug">
                  <p className="font-bold">{x.area}</p>
                  {x.rider !== 'amy' && <p className="text-base text-ink-2">General area only. Exact addresses stay private.</p>}
                  {x.isAmyDest && <p className="text-base text-ink-2">525 E 68th St · main entrance (sample)</p>}
                  {x.rider === 'amy' && x.kind === 'pickup' && <p className="text-base text-ink-2">546 Main St · you boarded about 9:50</p>}
                  <p className="mt-1 text-base text-ink-2">Shown on the map.</p>
                </div>
              )}
            </li>
          )
        })}
      </ol>
    </>
  )
}

// ---------- People ----------
function People({ d, who, onWho }: { d: Derived; who: Rider | null; onWho: (k: Rider) => void }) {
  const chip = (st: string) => st === 'On board' ? 'bg-teal-soft text-teal' : st === 'Waiting for pickup' ? 'bg-amber-soft text-amber-ink' : 'bg-[#E7EBF0] text-ink-2'
  return (
    <>
      <p className="mb-3 text-lg font-bold">{d.onboard} on board{d.joining ? ` · ${d.joining} joining later` : ''}</p>
      <ul className="grid gap-2">
        {d.riders.map((p) => {
          const you = p.key === 'amy'
          const pk = d.stops.find((x) => x.rider === p.key && x.kind === 'pickup')!
          const dr = d.stops.find((x) => x.rider === p.key && x.kind === 'dropoff')!
          return (
            <li key={p.key}>
              <button onClick={() => onWho(p.key)} aria-pressed={who === p.key} className={cx('flex w-full items-center gap-3 rounded-2xl border-2 p-3 text-left', who === p.key ? 'border-blue bg-blue-soft' : you ? 'border-teal bg-teal-soft' : 'border-line bg-white hover:bg-canvas')}>
                <span className={cx('grid size-12 shrink-0 place-items-center rounded-full text-lg font-extrabold text-white', you && 'ring-4 ring-teal/25')} style={{ background: RIDERS[p.key].color }}>{p.initials}</span>
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="text-lg font-extrabold">{p.name}</span>
                    {you && <span className="rounded-full bg-teal px-2 py-0.5 text-sm font-extrabold text-white">You</span>}
                  </span>
                  <span className={cx('mt-1 inline-block rounded-full px-2.5 py-0.5 text-base font-bold', chip(p.status))}>{p.status}</span>
                  {who === p.key && <span className="mt-1 block text-base leading-snug text-ink-2">Stop {pk.n}: {pk.area}<br />Stop {dr.n}: {dr.area}</span>}
                </span>
              </button>
            </li>
          )
        })}
      </ul>
      <p className="mt-3 text-base leading-snug text-ink-2">Tap a person to see their stops on the map. Other riders' exact addresses are never shown.</p>
    </>
  )
}

// ---------- Help ----------
const HELP_KINDS = [
  ['assist', 'I need assistance', Hand],
  ['stop', 'I have a question about my stop', MessageCircleQuestion],
  ['unwell', 'I feel unwell', HeartPulse],
] as const
const RESPONSE: Record<string, string> = {
  assist: 'Marcus will help you at the next safe stop.',
  stop: 'Trip support will call you in a few minutes.',
  unwell: 'Marcus has been told and will check on you at the next safe stop. If it is an emergency, use the red Emergency button.',
}
function HelpStatus() {
  const { s } = useApp()
  const h = s.ride.help
  if (!h) return null
  const label = HELP_KINDS.find((k) => k[0] === h.kind)?.[1]
  const steps = ['Request sent', 'Waiting for a response', 'Help is on the way']
  const at = h.state === 'sent' ? 0 : h.state === 'waiting' ? 1 : 2
  return (
    <div className="mb-3 rounded-2xl border border-line bg-canvas p-3" role="status" aria-live="polite">
      <p className="text-base font-semibold text-ink-2">"{label}"</p>
      <p className="text-lg font-extrabold">{steps[at]}</p>
      <ol className="mt-2 flex gap-1" aria-hidden>{steps.map((_, i) => <li key={i} className={cx('h-1.5 flex-1 rounded-full', i <= at ? 'bg-teal' : 'bg-line')} />)}</ol>
      {at === 2 && <p className="mt-2 text-lg leading-snug">{RESPONSE[h.kind]} <span className="text-base text-ink-2">(Simulated reply.)</span></p>}
    </div>
  )
}
function HelpSheet({ d }: { d: Derived }) {
  const app = useApp()
  const r = app.s.ride
  const [fallback, setFallback] = useState('')
  const [call, setCall] = useState(false)
  const busy = r.help && r.help.state !== 'responded'
  return (
    <>
      <HelpStatus />
      <div className="grid gap-2">
        {HELP_KINDS.map(([k, label, I]) => (
          <button
            key={k}
            disabled={!!busy}
            onClick={() => { app.set((x) => patchRide(x, { help: { kind: k, state: 'sent' } })); app.announce(`Request sent: ${label}`) }}
            className="flex min-h-14 items-center gap-3 rounded-2xl border-2 border-line bg-white px-3 text-left text-lg font-bold hover:border-teal disabled:opacity-50"
          >
            <I aria-hidden className="size-6 shrink-0 text-teal" />{label}
          </button>
        ))}
      </div>
      {app.s.offline && <p className="mt-2 text-base font-semibold text-amber-ink">You're offline. Requests will send when the connection returns.</p>}
      <div className="mt-4 border-t border-line pt-4">
        <Button kind="secondary" icon={<Volume2 aria-hidden className="size-5" />} onClick={() => { const t = updateText(d); app.announce(t); if (!speakText(t)) setFallback(t) }}>Read trip update aloud</Button>
        {fallback && <div className="mt-3"><Notice tone="info" title="Reading aloud isn't available here">{fallback}</Notice></div>}
        <Toggle checked={r.speak} onChange={(v) => app.set((x) => patchRide(x, { speak: v }))} label="Spoken updates" sub="Read each stop update aloud" />
      </div>
      <div className="mt-2 border-t border-line pt-4">
        <Button kind="ghost" icon={<Phone aria-hidden className="size-5" />} onClick={() => setCall(true)}>Call trip support</Button>
      </div>
      <Dialog open={call} title="Simulated call" onClose={() => setCall(false)}>
        <p className="text-lg leading-snug">This prototype doesn't place real calls. In a real service, this would connect you to trip support.</p>
        <div className="mt-4"><Button onClick={() => setCall(false)}>End simulated call</Button></div>
      </Dialog>
    </>
  )
}

function Details({ d, open }: { d: Derived; open: (s: Sheet) => void }) {
  const app = useApp()
  const t = focusTrip(app.s)
  return (
    <dl className="grid gap-3 text-lg">
      <div><dt className="text-base font-semibold text-ink-2">From</dt><dd className="font-bold">Roosevelt Island Older Adult Center, 546 Main St</dd></div>
      <div><dt className="text-base font-semibold text-ink-2">To</dt><dd className="font-bold">Weill Cornell Medical Center, 525 E 68th St</dd></div>
      <div className="grid grid-cols-2 gap-3">
        <div><dt className="text-base font-semibold text-ink-2">Appointment</dt><dd className="font-bold">11:00 AM</dd></div>
        <div><dt className="text-base font-semibold text-ink-2">Arrive by</dt><dd className="font-bold">10:45 AM</dd></div>
      </div>
      <div><dt className="text-base font-semibold text-ink-2">Route</dt><dd>Roosevelt Island Bridge, Queens, Queensboro Bridge</dd></div>
      <div><dt className="text-base font-semibold text-ink-2">Vehicle now</dt><dd>Near {d.where}</dd></div>
      <div><VehicleCard onOpen={() => open('vehicle')} /></div>
      <div><dt className="text-base font-semibold text-ink-2">Return trip</dt><dd className="font-bold">Pickup requested from 1:00 PM</dd></div>
      {t && <div><dt className="text-base font-semibold text-ink-2">Your needs</dt><dd>Rollator · extra time to board</dd></div>}
    </dl>
  )
}

// ---------- Safe arrival ----------
function SafeArrival({ d }: { d: Derived }) {
  const app = useApp()
  const r = d.r
  const emmaOn = app.s.emma.status === 'active'
  const steps = ['Vehicle arrived', 'Dropped off', 'Arrived safely']
  const at = r.safe ? 3 : r.phase === 'droppedOff' ? 2 : 1
  return (
    <>
      <Kicker>Weill Cornell Medical Center</Kicker>
      <p className="text-[1.75rem] leading-tight font-extrabold">{r.safe ? "You're all set" : r.phase === 'droppedOff' ? "You've been dropped off" : "You've arrived"}</p>
      <ol className="mt-3 grid gap-2">
        {steps.map((st, i) => (
          <li key={st} className="flex items-center gap-3 text-lg font-bold">
            <span className={cx('grid size-8 shrink-0 place-items-center rounded-full', i < at ? 'bg-teal text-white' : 'border-2 border-line text-ink-2')}>{i < at ? <Check aria-hidden className="size-5" /> : i + 1}</span>
            <span className={i < at ? '' : 'text-ink-2'}>{st}</span>
            {i < at && <span className="sr-only">(done)</span>}
          </li>
        ))}
      </ol>
      {r.phase === 'atDest' && (
        <>
          <p className="mt-3 flex items-start gap-2 rounded-xl bg-amber-soft p-3 text-lg leading-snug font-bold"><Accessibility aria-hidden className="mt-0.5 size-5 shrink-0" />Stay seated until Marcus opens the ramp. Take your rollator and belongings.</p>
          <div className="mt-3">
            <Button kind="secondary" disabled={r.exitHelp} icon={<Hand aria-hidden className="size-5" />} onClick={() => { app.set((x) => patchRide(x, { exitHelp: true })); app.announce('Request sent for help getting out') }}>{r.exitHelp ? 'Help getting out requested' : 'Help getting out'}</Button>
          </div>
        </>
      )}
      {r.phase === 'droppedOff' && !r.safe && (
        <>
          {emmaOn && (
            <label className="mt-3 flex min-h-12 items-center gap-3 text-lg font-bold">
              <input type="checkbox" checked={r.notifyEmmaSafe} onChange={(e) => app.set((x) => patchRide(x, { notifyEmmaSafe: e.target.checked }))} className="size-6 accent-[#007F78]" />
              Let {EMMA.name} know
            </label>
          )}
          <div className="mt-3">
            <Button icon={<CircleCheck aria-hidden className="size-5" />} onClick={() => { app.set((x) => patchRide(x, { safe: true, playing: false })); app.announce("Thanks. You've confirmed you arrived safely.") }}>I've arrived safely</Button>
          </div>
        </>
      )}
      {r.safe && (
        <>
          <p className="mt-3 text-lg leading-snug">{emmaOn && r.notifyEmmaSafe ? `${EMMA.name} can now see that you arrived safely.` : 'Have a good appointment.'} Your return pickup is requested from 1:00 PM.</p>
          <div className="mt-4"><Button onClick={() => app.switchTab('home', [{ name: 'home' }])}>Go to Home</Button></div>
        </>
      )}
    </>
  )
}

// ---------- Emergency ----------
export function EmergencyScreen() {
  const app = useApp()
  const d = useLive()
  const [step, setStep] = useState<'menu' | 'confirm' | 'call'>('menu')
  const [secs, setSecs] = useState(0)
  const [support, setSupport] = useState(false)
  const h1 = useRef<HTMLHeadingElement>(null)
  useEffect(() => { h1.current?.focus({ preventScroll: true }) }, [step])
  useEffect(() => {
    if (step !== 'call') return
    const h = setInterval(() => setSecs((x) => x + 1), 1000)
    return () => clearInterval(h)
  }, [step])
  const sharing = app.s.emma.status === 'active'
  const notified = app.s.ride.emmaEmergency
  const rideOn = app.s.ride.phase !== 'idle'
  const loc = rideOn ? d.where : 'Roosevelt Island Older Adult Center, 546 Main St'
  const when = d.live ? 'just now' : `at ${fmt(Math.floor(d.r.t))} (last known)`

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-white">
      <div className="flex shrink-0 items-center justify-between gap-2 px-2 py-1.5">
        <button onClick={step === 'confirm' ? () => setStep('menu') : app.back} className="flex min-h-12 items-center gap-1.5 rounded-xl px-2 text-lg font-bold text-teal hover:bg-teal-soft">
          <ArrowLeft aria-hidden className="size-6" /> Back
        </button>
        <span className="flex items-center gap-1">
          <span className="rounded-full bg-red-soft px-3 py-1 text-sm font-extrabold text-red-ink">Simulation</span>
          <button onClick={() => app.switchTab('home', [{ name: 'home' }])} className="flex min-h-12 items-center gap-1.5 rounded-xl px-2 text-lg font-bold text-teal hover:bg-teal-soft">
            <Home aria-hidden className="size-6" /> Home
          </button>
        </span>
      </div>
      <main className="scroll-thin min-h-0 flex-1 overflow-y-auto px-5 pb-6">
        {step === 'call' ? (
          <div className="pt-2 text-center">
            <h1 ref={h1} tabIndex={-1} className="text-[1.75rem] leading-tight font-extrabold">Emergency call simulation</h1>
            <p className="mt-1 text-lg text-ink-2">Simulated 911 call · {Math.floor(secs / 60)}:{String(secs % 60).padStart(2, '0')}</p>
            <span className="relative mx-auto mt-5 grid size-24 place-items-center rounded-full bg-red text-white">
              <span aria-hidden className="pulse-ring absolute inset-0 rounded-full bg-red" />
              <Phone aria-hidden className="relative size-10" />
            </span>
            <p className="mt-5 rounded-2xl bg-canvas p-3 text-lg leading-snug">No real call is being made. Nobody has received a request.</p>
            <InfoRows loc={loc} when={when} />
            <div className="mt-5 grid gap-2">
              <Button kind="danger" icon={<PhoneOff aria-hidden className="size-5" />} onClick={() => { setStep('menu'); setSecs(0); app.announce('Simulated call ended') }}>End call</Button>
            </div>
          </div>
        ) : step === 'confirm' ? (
          <div className="pt-2">
            <h1 ref={h1} tabIndex={-1} className="text-[1.75rem] leading-tight font-extrabold">Emergency call simulation</h1>
            <p className="mt-2 text-lg leading-snug">This prototype will not dial 911 or send any alert. Start the practice call?</p>
            <div className="mt-5 grid gap-2">
              <Button kind="danger" icon={<Phone aria-hidden className="size-5" />} onClick={() => { setStep('call'); app.announce('Simulated call started') }}>Start simulated call</Button>
              <Button kind="ghost" onClick={() => setStep('menu')}>Cancel</Button>
            </div>
          </div>
        ) : (
          <>
            <h1 ref={h1} tabIndex={-1} className="pt-1 text-[1.75rem] leading-tight font-extrabold text-red-ink">Emergency</h1>
            <button onClick={() => setStep('confirm')} className="mt-3 flex min-h-20 w-full items-center justify-center gap-3 rounded-2xl bg-red px-4 text-[1.625rem] font-extrabold text-white hover:bg-red-ink">
              <Phone aria-hidden className="size-8" /> Call 911
            </button>
            <p className="mt-1.5 text-center text-base text-ink-2">Simulated in this prototype</p>
            <InfoRows loc={loc} when={when} />
            <div className="mt-4 grid gap-2">
              <Button kind="secondary" icon={<LifeBuoy aria-hidden className="size-5" />} onClick={() => setSupport(true)}>Contact trip support</Button>
              {sharing && (
                <Button kind="secondary" disabled={notified} icon={<Bell aria-hidden className="size-5" />} onClick={() => { app.set((x) => patchRide(x, { emmaEmergency: true })); app.announce(`${EMMA.name} will see an emergency alert in her preview`) }}>
                  {notified ? `${EMMA.name} notified (simulated)` : `Notify ${EMMA.name}`}
                </Button>
              )}
              {rideOn && <Button kind="ghost" onClick={() => app.replace('ride')}>Return to trip</Button>}
            </div>
          </>
        )}
      </main>
      <Dialog open={support} title="Simulated call" onClose={() => setSupport(false)}>
        <p className="text-lg leading-snug">This prototype doesn't contact trip support. In a real service, this would connect you to a coordinator.</p>
        <div className="mt-4"><Button onClick={() => setSupport(false)}>End simulated call</Button></div>
      </Dialog>
    </div>
  )
}
function InfoRows({ loc, when }: { loc: string; when: string }) {
  return (
    <dl className="mt-4 grid gap-3 rounded-2xl border border-line p-4 text-left text-lg">
      <div className="flex gap-3"><MapPin aria-hidden className="mt-1 size-5 shrink-0 text-blue" /><div><dt className="text-base font-semibold text-ink-2">Location · {when}</dt><dd className="font-bold">{loc}</dd></div></div>
      <div className="flex gap-3"><Car aria-hidden className="mt-1 size-5 shrink-0 text-blue" /><div><dt className="text-base font-semibold text-ink-2">Vehicle</dt><dd className="font-bold">{DRIVER.model}</dd><dd>Plate {DRIVER.plate} (sample) · {DRIVER.number}</dd></div></div>
      <div className="flex gap-3"><Info aria-hidden className="mt-1 size-5 shrink-0 text-blue" /><div><dt className="text-base font-semibold text-ink-2">Rider</dt><dd className="font-bold">{AMY.name} · uses a rollator</dd></div></div>
    </dl>
  )
}

// ---------- Emma's preview of the live ride (no code, no other riders) ----------
export function EmmaRide() {
  const { s } = useApp()
  const d = derive(s)
  const e = s.emma
  const r = s.ride
  if (r.phase === 'idle' || e.status !== 'active') return null
  const st = r.safe ? 'Arrived safely' : r.phase === 'droppedOff' ? 'Dropped off at hospital' : r.phase === 'atDest' ? 'Arrived at hospital' : d.pre ? (r.phase === 'onway' ? 'Vehicle on the way' : 'Vehicle at pickup') : 'On board'
  return (
    <div className="mb-4 rounded-2xl bg-white p-4 shadow-sm">
      {r.emmaEmergency && <div className="mb-3"><Notice tone="error" title="Amy used Emergency in the app">Simulation only. No responders were contacted.</Notice></div>}
      <p className="text-base font-bold tracking-wide text-ink-2 uppercase">Live ride</p>
      {e.pickup && <p className="mt-1 text-xl font-extrabold">{st}</p>}
      {e.arrival && !d.pre && !(r.phase === 'atDest' || r.phase === 'droppedOff') && (
        <p className={cx('mt-1 text-lg font-bold', d.delayed ? 'text-amber-ink' : '')}>Expected arrival {d.delayed ? `${fmt(d.arrival - 5)}–${fmt(d.arrival + 5)}` : fmt(Math.round(d.arrival))}</p>
      )}
      {e.changes && d.delayed && <p className="mt-1 text-base">Running late because of traffic.</p>}
      <p className="mt-2 text-base text-ink-2">{d.live ? 'Updated just now' : `Last updated at ${fmt(Math.floor(d.r.t))}`}</p>
    </div>
  )
}
