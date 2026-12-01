import { useEffect, useState, type ReactNode } from 'react'
import {
  ArrowLeft, Home, MapPin, ImageOff, Navigation, Volume2, LocateFixed, Check, Clock, Footprints, Car, LifeBuoy, Loader2, RefreshCw, CircleCheck,
  Hand, Search, Timer, X, ChevronRight, Phone, PhoneOff, MessageSquare, Heart, ListOrdered, TriangleAlert, Pencil, Accessibility, ExternalLink, Users,
} from 'lucide-react'
import { useApp, Screen, Button, Notice, Dialog, Pill, cx } from './ui'
import {
  fmt, range, dayMed, place, needsLines, schedPickup, PICKUP_GUIDE, DRIVER, VEHICLE, EMMA, etaStatus, ETA_LABEL, spare, shareParts, stopsText,
  type Trip, type Proposal, type EtaStatus,
} from './data'
import { derive, rideActive, stopTitle, type Derived, type AssistKind, type AssistReq, type ReqState } from './ride'
import { focusTrip, patchRide, requestAssist, cancelAssist, dismissAlert, startFromHome } from './rideActions'
import { walkPlan, ROUTES, MEET, ftText, minText } from './walk'
import { speakText } from './ridescreens'
import RideMap from './RideMap'

// ---------- shared bits ----------
const useTrip = (id?: string): Trip | undefined => { const { s } = useApp(); return (id && s.trips.find((t) => t.id === id)) || focusTrip(s) }
const liveFor = (s: ReturnType<typeof useApp>['s'], t?: Trip) => !!t && focusTrip(s)?.id === t.id && rideActive(s.ride) && s.clock.date === t.date
const mins = (n: number) => `${n} ${n === 1 ? 'minute' : 'minutes'}`
// "about 10 minutes before your 10:45 arrive-by time" / "about 4 minutes after …"
const vs = (arrival: number, target: number, what: string) => {
  const m = Math.round(target - arrival)
  return m === 0 ? `right at your ${fmt(target)} ${what}` : `about ${mins(Math.abs(m))} ${m > 0 ? 'before' : 'after'} your ${fmt(target)} ${what}`
}
const TONE: Record<EtaStatus, 'teal' | 'amber' | 'red' | 'grey'> = { ontrack: 'teal', tight: 'amber', late: 'red', unknown: 'grey' }

function Bar({ children }: { children?: ReactNode }) {
  const app = useApp()
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-1 bg-white px-2 py-1.5">
      <button onClick={() => app.back()} className="flex min-h-12 items-center gap-1 rounded-xl px-2 text-lg font-bold text-teal hover:bg-teal-soft"><ArrowLeft aria-hidden className="size-6" /> Back</button>
      <button onClick={() => app.switchTab('home', [{ name: 'home' }])} className="flex min-h-12 items-center gap-1.5 rounded-xl px-2 text-lg font-bold text-teal hover:bg-teal-soft"><Home aria-hidden className="size-6" /> Home</button>
      <span className="flex-1" />
      {children}
    </div>
  )
}

export function FindPickupBtn({ tripId, className }: { tripId: string; className?: string }) {
  const app = useApp()
  return <Button kind="secondary" className={className} icon={<MapPin aria-hidden className="size-6" />} onClick={() => app.go('pickup', { tripId })}>Find my pickup point</Button>
}

// Non-emergency help: navy, not red, so it never reads as the Emergency button.
export function NeedHelpBtn({ start, compact }: { start?: View; compact?: boolean }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button onClick={() => setOpen(true)} className={cx('flex items-center justify-center gap-2 rounded-2xl border-2 border-navy bg-white font-bold text-navy hover:bg-blue-soft', compact ? 'min-h-12 px-3 text-lg' : 'min-h-14 w-full px-4 text-lg')}>
        <LifeBuoy aria-hidden className="size-6" /> Need help?
      </button>
      <AssistSheet open={open} start={start} onClose={() => setOpen(false)} />
    </>
  )
}

// ---------- Request state, shared by every non-emergency request ----------
function ReqLine({ state, sent, ack, onRetry }: { state: ReqState; sent: string; ack: ReactNode; onRetry: () => void }) {
  if (state === 'sending') return <p role="status" className="flex items-center gap-2 rounded-xl bg-canvas p-3 text-lg font-bold"><Loader2 aria-hidden className="spin size-5" /> Sending…</p>
  if (state === 'sent') return <p role="status" className="flex items-start gap-2 rounded-xl bg-blue-soft p-3 text-lg leading-snug"><Check aria-hidden className="mt-1 size-5 shrink-0 text-blue" /><span><b>Request sent.</b> {sent}</span></p>
  if (state === 'ack') return <div role="status" className="flex items-start gap-2 rounded-xl bg-teal-soft p-3 text-lg leading-snug"><CircleCheck aria-hidden className="mt-1 size-5 shrink-0 text-teal" /><div>{ack}</div></div>
  return (
    <div role="alert" className="rounded-xl border-2 border-red-ink/40 bg-red-soft p-3 text-lg leading-snug">
      <p><b>Unable to send.</b> Check your connection and try again.</p>
      <button onClick={onRetry} className="mt-2 flex min-h-12 items-center gap-2 rounded-xl bg-white px-4 font-bold text-red-ink ring-2 ring-red-ink"><RefreshCw aria-hidden className="size-5" /> Retry</button>
    </div>
  )
}
const ACK_TEXT: Record<AssistKind, (a: AssistReq) => ReactNode> = {
  time: (a) => <><b>{a.by} will wait until {fmt(a.until ?? 0)}.</b> That's {a.mins} extra minutes.{a.note ? ` Your note: "${a.note}"` : ''}</>,
  find: (a) => <><b>{a.by} replied:</b> "The driver is pulling up at the Main Street curb in front of 546. Look for the white van, plate {VEHICLE.plate}."</>,
  board: (a) => <><b>{a.by} confirmed.</b> He will set up the ramp and help you board with your rollator.</>,
  reach: (a) => <><b>{a.by} replied:</b> "Stay where you are if you can. We'll call you in a moment to guide you."</>,
  move: (a) => <><b>{a.by} approved the new meeting point:</b> {a.note}. The driver has been told.</>,
}
function AssistStatus({ kind }: { kind: AssistKind }) {
  const app = useApp()
  const a = app.s.ride.assist?.[kind]
  if (!a) return null
  return <ReqLine state={a.state} sent="Waiting for a reply." ack={ACK_TEXT[kind](a)} onRetry={() => app.set((x) => requestAssist(cancelAssist(x, kind), kind, { mins: a.mins, note: a.note }))} />
}

// ---------- Need help? sheet ----------
type View = 'menu' | 'time' | 'find' | 'board' | 'reach' | 'move'
export function AssistSheet({ open, onClose, start = 'menu' }: { open: boolean; onClose: () => void; start?: View }) {
  const app = useApp()
  const { s } = app
  const t = focusTrip(s)
  const [view, setView] = useState<View>(start)
  const [m, setM] = useState<2 | 5>(5)
  const [noteText, setNote] = useState('')
  const [moveTo, setMoveTo] = useState(MOVES[0])
  const [disp, setDisp] = useState<'call' | 'msg' | null>(null)
  useEffect(() => { if (open) setView(start) }, [open])
  const a = s.ride.assist ?? {}
  const send = (kind: AssistKind, p: Partial<AssistReq> = {}, msg = 'Request sending') => { app.set((x) => requestAssist(x, kind, p)); app.announce(msg) }
  const title = { menu: 'Need help?', time: 'I need more time', find: "I can't find the vehicle", board: 'I need help boarding', reach: 'Help getting to the pickup', move: 'Change the meeting point' }[view]
  return (
    <>
      <Dialog open={open && !disp} title={title} onClose={onClose}>
        {view === 'menu' ? (
          <>
            <p className="text-lg leading-snug text-ink-2">Not an emergency. For an emergency, use the red Emergency button or call 911.</p>
            <ul className="space-y-2">
              {([
                ['time', <Timer key="i" aria-hidden className="size-6" />, 'I need more time', 'Ask the driver to wait 2 or 5 minutes'],
                ['find', <Search key="i" aria-hidden className="size-6" />, "I can't find the vehicle", 'See the van, plate and driver'],
                ['board', <Accessibility key="i" aria-hidden className="size-6" />, 'I need help boarding', 'Ramp and rollator help'],
                ['reach', <Footprints key="i" aria-hidden className="size-6" />, 'I need help getting there', 'Guidance or a different meeting point'],
              ] as const).map(([k, icon, label, sub]) => (
                <li key={k}>
                  <button onClick={() => setView(k)} className="flex min-h-16 w-full items-center gap-3 rounded-2xl border border-line p-3 text-left hover:border-navy hover:bg-blue-soft">
                    <span className="grid size-11 shrink-0 place-items-center rounded-full bg-blue-soft text-navy">{icon}</span>
                    <span className="min-w-0 flex-1"><span className="block text-lg leading-snug font-bold">{label}</span><span className="block text-base text-ink-2">{a[k] ? STATE_WORD[a[k]!.state] : sub}</span></span>
                    <ChevronRight aria-hidden className="size-6 shrink-0 text-ink-2" />
                  </button>
                </li>
              ))}
            </ul>
            <Button kind="ghost" onClick={onClose}>Close</Button>
          </>
        ) : (
          <>
            {view === 'time' && (a.time ? <AssistStatus kind="time" /> : (
              <>
                <p className="text-lg leading-snug">How much more time do you need?</p>
                <div className="grid grid-cols-2 gap-2" role="group" aria-label="Extra time">
                  {([2, 5] as const).map((n) => (
                    <button key={n} aria-pressed={m === n} onClick={() => setM(n)} className={cx('min-h-16 rounded-2xl border-2 text-xl font-extrabold', m === n ? 'border-teal bg-teal-soft text-teal' : 'border-line')}>About {n} min</button>
                  ))}
                </div>
                <label className="block text-lg font-bold">Note for the driver (optional)
                  <textarea value={noteText} onChange={(e) => setNote(e.target.value)} rows={2} placeholder="For example: coming down in the elevator" className="mt-1 w-full rounded-xl border-2 border-line p-3 text-lg font-normal focus:border-teal focus:outline-none" />
                </label>
                <Button onClick={() => send('time', { mins: m, note: noteText.trim() || undefined }, `Asking for ${m} more minutes`)}>Ask for {m} more minutes</Button>
              </>
            ))}
            {view === 'find' && (
              <>
                <div className="flex gap-3 rounded-2xl bg-canvas p-3">
                  <img src={VEHICLE.photo} alt={VEHICLE.photoAlt} className="h-20 w-28 shrink-0 rounded-xl object-cover" />
                  <div className="min-w-0 text-lg leading-snug">
                    <p className="font-bold">{VEHICLE.colorText}</p>
                    <p>Plate <b className="tracking-wider">{VEHICLE.plate}</b></p>
                    <p>Driver: {DRIVER.short}</p>
                  </div>
                </div>
                <p className="text-base text-ink-2">Photo shows the same model, not this exact van.</p>
                {a.find ? <AssistStatus kind="find" /> : (
                  <>
                    <p className="rounded-xl border border-line p-3 text-lg leading-snug">"{FIND_MSG}"</p>
                    <Button onClick={() => send('find', { note: FIND_MSG }, 'Message sending to dispatch')}>Send this message</Button>
                  </>
                )}
                <Button kind="secondary" icon={<Phone aria-hidden className="size-5" />} onClick={() => setDisp('call')}>Contact dispatch</Button>
                <Button kind="ghost" icon={<MapPin aria-hidden className="size-5" />} onClick={() => { onClose(); app.go('pickup', { tripId: t?.id }) }}>View pickup photo</Button>
              </>
            )}
            {view === 'board' && (
              <>
                <p className="text-lg font-bold">Your saved needs</p>
                <ul className="list-disc space-y-1 pl-6 text-lg">{(t ? needsLines(t.needs) : []).map((l) => <li key={l}>{l}</li>)}</ul>
                {a.board ? <AssistStatus kind="board" /> : <Button icon={<Hand aria-hidden className="size-5" />} onClick={() => send('board', {}, 'Boarding help requested')}>Request boarding help</Button>}
              </>
            )}
            {view === 'reach' && (
              <>
                <p className="text-lg leading-snug">Dispatch can call you and guide you to {PICKUP_GUIDE.center.meet}.</p>
                {a.reach ? <AssistStatus kind="reach" /> : <Button onClick={() => send('reach', {}, 'Asking dispatch for guidance')}>Ask dispatch to guide me</Button>}
                <Button kind="secondary" onClick={() => setView('move')}>Change the meeting point</Button>
              </>
            )}
            {view === 'move' && (
              <>
                <Notice tone="info" title="Your current meeting point stays active">Until dispatch confirms, the driver still goes to {PICKUP_GUIDE.center.meet}.</Notice>
                {a.move ? <AssistStatus kind="move" /> : (
                  <>
                    <fieldset className="space-y-2"><legend className="mb-1 text-lg font-bold">Where would you like to meet?</legend>
                      {MOVES.map((x) => (
                        <label key={x} className={cx('flex min-h-14 cursor-pointer items-center gap-3 rounded-2xl border-2 p-3 text-lg', moveTo === x ? 'border-teal bg-teal-soft' : 'border-line')}>
                          <input type="radio" name="move" checked={moveTo === x} onChange={() => setMoveTo(x)} className="size-5 accent-[#0B7A75]" />{x}
                        </label>
                      ))}
                    </fieldset>
                    <Button onClick={() => send('move', { note: moveTo }, 'Change request sending')}>Send change request</Button>
                  </>
                )}
              </>
            )}
            <div className="grid grid-cols-2 gap-2">
              <Button kind="ghost" icon={<ArrowLeft aria-hidden className="size-5" />} onClick={() => setView('menu')}>Back</Button>
              <Button kind="ghost" onClick={onClose}>Close</Button>
            </div>
          </>
        )}
      </Dialog>
      <DispatchSheet open={!!disp} mode={disp ?? 'call'} onClose={() => setDisp(null)} />
    </>
  )
}
const STATE_WORD: Record<ReqState, string> = { sending: 'Sending…', sent: 'Request sent · waiting for reply', ack: 'Answered', failed: 'Unable to send · tap to retry' }
const FIND_MSG = "I'm at the Main Street entrance, 546 Main Street, and I can't see the vehicle."
const MOVES = ['Lobby door of 546 Main Street, inside the entrance', 'Bus stop across Main Street from 546']

// ---------- Pickup point ----------
export function PickupScreen({ p }: { p?: { tripId?: string } }) {
  const app = useApp()
  const t = useTrip(p?.tripId)
  const [big, setBig] = useState(false)
  const [help, setHelp] = useState<View | null>(null)
  if (!t) return <Screen title="Your pickup point"><p className="text-lg">No trip found.</p></Screen>
  const pl = place(t.originId)
  const atHome = t.originId === 'home'
  const g = PICKUP_GUIDE[t.originId]
  const live = liveFor(app.s, t)
  const d = live ? derive(app.s) : null
  const move = app.s.ride.assist?.move
  return (
    <Screen
      title={atHome ? 'Wait at your entrance' : 'Your pickup point'}
      eyebrow={`${dayMed(t.date)} · pickup ${fmt(schedPickup(t))}`}
      footer={<>
        {!atHome && <Button icon={<Navigation aria-hidden className="size-6" />} onClick={() => app.go('directions', { tripId: t.id })}>Get directions</Button>}
        <Button kind="secondary" icon={<LifeBuoy aria-hidden className="size-6" />} onClick={() => setHelp('reach')}>I need help getting there</Button>
      </>}
    >
      {!atHome && g && (
        <figure>
          {g.photo ? (
            <button onClick={() => setBig(true)} className="block w-full overflow-hidden rounded-2xl" aria-label="Enlarge entrance photo">
              <img src={g.photo} alt={g.photoAlt} className="aspect-[4/3] w-full object-cover" />
            </button>
          ) : (
            <div className="grid aspect-[16/9] w-full place-items-center rounded-2xl border-2 border-dashed border-line bg-canvas p-4 text-center" role="img" aria-label="Entrance photo unavailable">
              <div>
                <ImageOff aria-hidden className="mx-auto size-10 text-ink-2" />
                <p className="mt-2 text-xl font-bold">Entrance photo unavailable</p>
                <p className="mt-1 text-base leading-snug text-ink-2">We don't have a verified photo of this entrance yet, so we won't show a guess.</p>
              </div>
            </div>
          )}
          <figcaption className="mt-2 text-base leading-snug text-ink-2">
            {g.caption}. {g.credit ? `Photo: ${g.credit}. ` : ''}Address confirmed by{' '}
            <a href={g.source.url} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-1 font-bold text-teal underline underline-offset-4">{g.source.label}<ExternalLink aria-hidden className="size-4" /></a>
          </figcaption>
        </figure>
      )}
      <div className="mt-4 space-y-4">
        <InfoBlock icon={<MapPin aria-hidden className="size-6" />} label="Pickup place"><b>{pl.name}</b><br />{pl.addr1}, {pl.addr2}</InfoBlock>
        <InfoBlock icon={<Footprints aria-hidden className="size-6" />} label="Meeting point">{atHome ? 'Your front entrance' : g?.meet ?? pl.note}</InfoBlock>
        <p className="rounded-2xl bg-teal-soft p-4 text-xl leading-snug font-bold text-ink">{atHome ? 'Wait just inside your front door. The driver comes to the door and rings.' : g?.instruction}</p>
        <InfoBlock icon={<Clock aria-hidden className="size-6" />} label="Scheduled pickup">
          <b>{fmt(schedPickup(t))}</b> · be ready from {range(t.proposal.pickup)}
          {d && <><br /><span className="font-bold text-blue">{d.pre && d.r.phase === 'onway' ? `Vehicle arriving about ${fmt(Math.round(d.pickupEta))}` : d.pre ? 'Your vehicle is here' : 'You have been picked up'}</span></>}
        </InfoBlock>
        {move && <Notice tone={move.state === 'ack' ? 'success' : 'info'} title={move.state === 'ack' ? 'New meeting point confirmed' : 'Meeting point change requested'}>{move.state === 'ack' ? move.note : `Asked for: ${move.note}. Until confirmed, use the meeting point above.`}</Notice>}
      </div>
      <Dialog open={big} title={g?.caption ?? 'Entrance'} onClose={() => setBig(false)}>
        {g?.photo && <img src={g.photo} alt={g.photoAlt} className="w-full rounded-2xl" />}
        <p className="text-base text-ink-2">{g?.credit ? `Photo: ${g.credit}` : ''}</p>
        <Button onClick={() => setBig(false)} icon={<X aria-hidden className="size-5" />}>Close</Button>
      </Dialog>
      <AssistSheet open={help != null} start={help ?? 'menu'} onClose={() => setHelp(null)} />
    </Screen>
  )
}
function InfoBlock({ icon, label, children }: { icon: ReactNode; label: string; children: ReactNode }) {
  return (
    <div className="flex gap-3">
      <span className="mt-0.5 shrink-0 text-teal">{icon}</span>
      <div className="min-w-0 text-lg leading-snug"><p className="text-base font-bold tracking-wide text-ink-2 uppercase">{label}</p>{children}</div>
    </div>
  )
}

// ---------- Directions to the pickup ----------
export function DirectionsScreen({ p }: { p?: { tripId?: string } }) {
  const app = useApp()
  const { s } = app
  const t = useTrip(p?.tripId)
  const [ask, setAsk] = useState(false)
  const [edit, setEdit] = useState(false)
  const [label, setLabel] = useState(s.ride.walk.homeLabel)
  const [recenter, setRecenter] = useState(0)
  const [help, setHelp] = useState(false)
  if (!t) return null
  const w = s.ride.walk
  const plan = walkPlan(s, t)
  const d = derive(s)
  const live = liveFor(s, t)
  const vehOn = live && d.r.phase === 'onway'
  const setWalk = (pp: Partial<typeof w>) => app.set((x) => patchRide(x, { walk: { ...x.ride.walk, ...pp } }))
  const pick = (o: 'home' | 'current') => {
    if (o === w.origin) return
    if (o === 'current' && w.locOff) { setAsk(true); return }
    setWalk({ origin: o, started: false, m: 0, at: false })
    app.announce(o === 'home' ? 'Directions from your home' : 'Directions from your current location')
  }
  const start = () => {
    app.set((x) => patchRide(x, { walk: { ...x.ride.walk, started: true, m: 0, at: false }, playing: true }))
    app.announce(`Directions started. ${plan.steps[0].text}.`)
    if (s.ride.speak) speakText(plan.steps[0].text)
  }
  const arrived = () => { setWalk({ at: true, started: true, m: plan.total }); app.announce("You're at the pickup point.") }
  const readAloud = () => {
    const text = w.at ? `You're at the pickup point. ${PICKUP_GUIDE.center.instruction}` : `${plan.route.label}. ${minText(plan.minsLeft)}, ${ftText(plan.left)}. ` + plan.steps.filter((x) => x.state !== 'done').map((x) => x.text).join('. ')
    app.announce(speakText(text) ? 'Reading directions aloud' : text)
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-canvas">
      <Bar />
      <h1 className="sr-only">Directions to your pickup</h1>
      <div className="relative h-[34%] min-h-[170px] shrink-0">
        {w.routeOff ? (
          <div className="grid h-full place-items-center bg-[#E6E2D9] p-4 text-center text-lg font-bold text-ink-2">Map route unavailable</div>
        ) : (
          <RideMap key={recenter} d={d} cam="follow" compact hideVeh={!vehOn} walk={{ path: plan.route.path, pos: plan.pos, meet: MEET, done: w.at }} />
        )}
        {!w.routeOff && (
          <button onClick={() => { setRecenter((n) => n + 1); app.announce('Map recentered on your route') }} className="absolute top-2 right-2 flex min-h-11 items-center gap-1.5 rounded-full bg-white px-3 text-base font-bold shadow-md hover:bg-teal-soft">
            <LocateFixed aria-hidden className="size-5" /> Recenter
          </button>
        )}
      </div>
      <section className="relative z-10 -mt-4 flex min-h-0 flex-1 flex-col rounded-t-3xl bg-white shadow-[0_-10px_30px_-18px_rgba(24,49,83,.5)]">
        <div className="scroll-thin min-h-0 flex-1 overflow-y-auto px-4 pt-4 pb-4">
          <p className="text-base font-bold tracking-wide text-teal uppercase">Directions to your pickup</p>
          <p className="text-2xl leading-tight font-extrabold">{PICKUP_GUIDE.center.meet}</p>

          <div role="radiogroup" aria-label="Start from" className="mt-3 grid grid-cols-2 gap-1 rounded-2xl bg-canvas p-1">
            {(['home', 'current'] as const).map((o) => (
              <button key={o} role="radio" aria-checked={w.origin === o} onClick={() => pick(o)} className={cx('min-h-12 rounded-xl px-2 text-lg leading-tight font-bold', w.origin === o ? 'bg-white text-teal shadow' : 'text-ink-2')}>
                {o === 'home' ? 'From your home' : 'Current location'}
              </button>
            ))}
          </div>
          {w.origin === 'home' && (
            <p className="mt-2 flex flex-wrap items-center gap-x-2 text-base text-ink-2">
              Home (demo): {w.homeLabel}
              <button onClick={() => { setLabel(w.homeLabel); setEdit(true) }} className="inline-flex min-h-11 items-center gap-1 font-bold text-teal underline underline-offset-4"><Pencil aria-hidden className="size-4" /> Edit</button>
            </p>
          )}
          {w.origin === 'current' && <p className="mt-2 text-base text-ink-2">Using your current location (simulated for this prototype).</p>}

          {plan.now == null && (
            <div className="mt-3"><Notice tone="info" title="Live directions start on your travel day">{`You can preview the route now. On ${dayMed(t.date)}, your position updates as you go.`}
              <button onClick={() => app.set(startFromHome)} className="mt-2 block min-h-11 font-bold text-teal underline underline-offset-4">Prototype: jump to travel day, 9:36</button>
            </Notice></div>
          )}

          {w.routeOff ? (
            <div className="mt-4 space-y-3">
              <Notice tone="warn" title="Directions unavailable right now">{`We can't load a walking route. The pickup is ${PICKUP_GUIDE.center.meet}. ${PICKUP_GUIDE.center.instruction}`}</Notice>
            </div>
          ) : w.at ? (
            <div className="mt-4 rounded-2xl bg-teal p-4 text-white on-dark" role="status">
              <p className="flex items-center gap-2 text-2xl font-extrabold"><CircleCheck aria-hidden className="size-7" /> You're at the pickup point</p>
              <p className="mt-2 text-lg leading-snug">{PICKUP_GUIDE.center.instruction}</p>
              <p className="mt-2 text-lg font-bold">{vehOn ? `Vehicle arrives about ${fmt(Math.round(d.pickupEta))}` : live && d.pre ? 'Your vehicle is here. Look for the white van.' : `Scheduled pickup ${fmt(plan.sched)}`}</p>
            </div>
          ) : (
            <>
              <div className="mt-4 grid grid-cols-2 gap-2">
                <Figure icon={<Footprints aria-hidden className="size-5" />} label="Your route to pickup" big={minText(plan.minsLeft)} sub={`${ftText(plan.left)} · ${plan.mobility === 'rollator' ? 'rollator pace' : plan.mobility === 'wheelchair' ? 'wheelchair pace' : 'walking pace'}`} />
                <Figure icon={<Car aria-hidden className="size-5" />} label="Vehicle arrives" big={vehOn ? `about ${fmt(Math.round(d.pickupEta))}` : fmt(plan.sched)} sub={vehOn ? (d.pickupLeft <= 0 ? 'any moment' : `in ${mins(d.pickupLeft)}`) : live && d.pre ? 'vehicle is here' : 'scheduled'} />
              </div>
              <div className="mt-3 rounded-2xl border border-line p-3 text-lg leading-snug">
                {plan.arriveAt != null && <p>{w.started ? 'You reach the pickup about ' : 'Leave now and reach the pickup about '}<b>{fmt(Math.ceil(plan.arriveAt))}</b></p>}
                <p className={plan.now != null && plan.now > plan.leaveBy && !w.started ? 'font-bold text-amber-ink' : ''}>
                  Leave by <b>{fmt(plan.leaveBy)}</b> to be there when pickup starts at {fmt(plan.readyBy)}
                </p>
                <p className="text-base text-ink-2">Includes 3 minutes to get ready.</p>
              </div>
              <ol className="mt-4 space-y-2" aria-label="Turn-by-turn steps">
                {plan.steps.map((x, i) => (
                  <li key={i} aria-current={x.state === 'now' && w.started ? 'step' : undefined} className={cx('flex gap-3 rounded-2xl p-3', x.state === 'now' && w.started ? 'bg-teal-soft ring-2 ring-teal' : 'bg-canvas', x.state === 'done' && 'opacity-60')}>
                    <span className={cx('grid size-8 shrink-0 place-items-center rounded-full text-base font-extrabold', x.state === 'done' ? 'bg-teal text-white' : 'bg-white text-teal ring-2 ring-teal')}>{x.state === 'done' ? <Check aria-hidden className="size-5" /> : i + 1}</span>
                    <span className="min-w-0 text-lg leading-snug"><span className="block font-bold">{x.text}</span><span className="text-base text-ink-2">{x.state === 'now' && w.started ? `${ftText(plan.curLeft)} left` : ftText(x.len)}</span></span>
                  </li>
                ))}
              </ol>
              <div className="mt-4"><NeedHelpBtn start="reach" /></div>
              <p className="mt-3 text-base text-ink-2">Route is illustrative for this prototype and not checked for curb cuts or step-free access.</p>
            </>
          )}
        </div>
        <div className="shrink-0 space-y-2 border-t border-line bg-white px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
          {!w.at && !w.routeOff && (w.started ? <Button icon={<MapPin aria-hidden className="size-6" />} onClick={arrived}>I'm at the pickup point</Button> : <Button icon={<Navigation aria-hidden className="size-6" />} onClick={start}>Start directions</Button>)}
          {(w.at || w.routeOff) && <Button kind="secondary" onClick={() => setHelp(true)} icon={<LifeBuoy aria-hidden className="size-6" />}>I need help</Button>}
          {!w.routeOff && <Button kind="ghost" icon={<Volume2 aria-hidden className="size-6" />} onClick={readAloud}>Read directions aloud</Button>}
        </div>
      </section>
      <Dialog open={ask} title="Location unavailable" onClose={() => setAsk(false)}>
        <p className="text-lg leading-snug">We can't find your current location. Location may be turned off for this app.</p>
        <Button onClick={() => { setAsk(false); setWalk({ origin: 'home', started: false, m: 0, at: false }) }}>Use directions from home</Button>
        <Button kind="secondary" onClick={() => { setAsk(false); app.announce(app.get().ride.walk.locOff ? 'Location still unavailable' : 'Location found'); if (!app.get().ride.walk.locOff) setWalk({ origin: 'current', started: false, m: 0, at: false }) }}>Try again</Button>
      </Dialog>
      <Dialog open={edit} title="Your home address (demo)" onClose={() => setEdit(false)}>
        <label className="block text-lg font-bold">Home address
          <input value={label} onChange={(e) => setLabel(e.target.value)} className="mt-1 min-h-14 w-full rounded-xl border-2 border-line px-3 text-lg font-normal focus:border-teal focus:outline-none" />
        </label>
        <p className="text-base text-ink-2">Saved only in this prototype. The pickup point stays at the center.</p>
        <Button onClick={() => { setWalk({ homeLabel: label.trim() || w.homeLabel }); setEdit(false) }}>Save</Button>
        <Button kind="ghost" onClick={() => setEdit(false)}>Cancel</Button>
      </Dialog>
      <AssistSheet open={help} start="menu" onClose={() => setHelp(false)} />
    </div>
  )
}
function Figure({ icon, label, big, sub }: { icon: ReactNode; label: string; big: string; sub: string }) {
  return (
    <div className="rounded-2xl bg-canvas p-3">
      <p className="flex items-center gap-1.5 text-base leading-tight font-bold text-ink-2">{icon}{label}</p>
      <p className="mt-1 text-2xl leading-tight font-extrabold">{big}</p>
      <p className="text-base text-ink-2">{sub}</p>
    </div>
  )
}

// ---------- How sharing affects your trip ----------
interface ShareView { count: number; pickups: number; dropoffs: number; minutes: number; direct: number; other: number; arrival: number; arriveBy: number | null; appointment: number | null; change?: string; timeline: { title: string; time?: number; you?: boolean; done?: boolean; added?: boolean }[] }
export function planShare(pr: Proposal, arriveBy: number | null, appointment: number | null): ShareView {
  const { pickups, dropoffs } = shareParts(pr)
  const arrival = Math.round((pr.arrive[0] + pr.arrive[1]) / 2)
  return {
    count: pr.stops, pickups, dropoffs, minutes: pr.extra, direct: arrival - pr.extra, other: 0, arrival, arriveBy, appointment,
    timeline: [
      { title: 'You: pickup at 546 Main Street', you: true },
      ...Array.from({ length: pickups }, () => ({ title: 'Shared pickup, Roosevelt Island' })),
      ...Array.from({ length: dropoffs }, () => ({ title: 'Shared drop-off, Upper East Side' })),
      { title: 'You: drop-off at Weill Cornell', you: true, time: arrival },
    ],
  }
}
export function rideShare(d: Derived, t: Trip): ShareView {
  const sh = d.share
  const tl = d.stops.filter((x) => x.rider !== 'sam' || x.kind !== 'pickup').filter((x) => x.n >= 2).map((x) => ({ title: x.rider === 'amy' ? (x.kind === 'pickup' ? 'You: pickup at 546 Main Street' : 'You: drop-off at Weill Cornell') : stopTitle(x), time: x.time, you: x.rider === 'amy', done: x.status === 'done' }))
  if (d.addStop) tl.splice(tl.length - 1, 0, { title: 'Added shared pickup, Upper East Side', time: d.addStop.time, you: false, done: d.addStop.done, added: true } as any)
  return {
    count: sh.count, pickups: sh.pickups, dropoffs: sh.dropoffs, minutes: sh.minutes, direct: sh.direct, other: sh.other, arrival: Math.round(d.arrival), arriveBy: t.arriveBy, appointment: t.appointment,
    change: d.addStop ? `An additional pickup adds about 3 minutes to your trip. You'll arrive about ${fmt(Math.round(d.arrival))}${t.arriveBy ? `, ${vs(d.arrival, t.arriveBy, 'arrive-by time')}` : ''}.` : undefined,
    timeline: tl,
  }
}
export function SharingCard({ v, live, onSetAppt }: { v: ShareView; live?: boolean; onSetAppt?: (m: number) => void }) {
  const [open, setOpen] = useState(false)
  const [appt, setAppt] = useState(false)
  const st = etaStatus(v.arrival, v.arriveBy)
  const parts = [v.pickups && `${v.pickups} shared ${v.pickups === 1 ? 'pickup' : 'pickups'}`, v.dropoffs && `${v.dropoffs} shared ${v.dropoffs === 1 ? 'drop-off' : 'drop-offs'}`].filter(Boolean).join(', ')
  return (
    <section aria-labelledby="share-h" className="rounded-2xl border border-line bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="share-h" className="flex items-center gap-2 text-xl font-extrabold"><Users aria-hidden className="size-6 text-teal" /> How sharing affects your trip</h2>
        <Pill tone={TONE[st]}>{ETA_LABEL[st]}</Pill>
      </div>
      {v.change && <p role="status" className="mt-3 rounded-xl border-l-4 border-amber-line bg-amber-soft p-3 text-lg leading-snug text-amber-ink">{v.change}</p>}
      <p className="mt-3 text-lg leading-snug"><b>{stopsText(v.count)}</b> before your drop-off{parts ? ` (${parts})` : ''}.</p>
      <dl className="mt-3 space-y-1.5 text-lg">
        <div className="flex justify-between gap-3"><dt className="text-ink-2">Direct trip, no sharing</dt><dd className="tabular-nums">about {fmt(v.direct)}</dd></div>
        <div className="flex justify-between gap-3"><dt className="text-ink-2">Added by sharing</dt><dd className="font-bold tabular-nums">+{v.minutes} min</dd></div>
        {live && <div className="flex justify-between gap-3"><dt className="text-ink-2">Traffic and other delays</dt><dd className="tabular-nums">+{v.other} min</dd></div>}
        <div className="flex justify-between gap-3 border-t border-line pt-1.5 font-extrabold"><dt>Estimated arrival</dt><dd className="tabular-nums">about {fmt(v.arrival)}</dd></div>
      </dl>
      <dl className="mt-3 grid grid-cols-2 gap-2 text-lg">
        <div className="rounded-xl bg-canvas p-2.5"><dt className="text-base font-bold text-ink-2">Arrive by</dt><dd className="font-extrabold">{v.arriveBy != null ? fmt(v.arriveBy) : 'Not set'}</dd>{v.arriveBy != null && <dd className="text-base leading-snug text-ink-2">{spare(v.arrival, v.arriveBy)}</dd>}</div>
        <div className="rounded-xl bg-canvas p-2.5"><dt className="text-base font-bold text-ink-2">Appointment</dt>
          {v.appointment != null ? <><dd className="font-extrabold">{fmt(v.appointment)}</dd><dd className="text-base leading-snug text-ink-2">{spare(v.arrival, v.appointment)}</dd></> : (
            <dd>{onSetAppt ? <button onClick={() => setAppt(true)} className="min-h-11 text-left font-bold text-teal underline underline-offset-4">Add appointment time</button> : 'Not set'}</dd>
          )}
        </div>
      </dl>
      <button onClick={() => setOpen(true)} className="mt-3 flex min-h-12 items-center gap-2 rounded-xl px-1 text-lg font-bold text-teal underline underline-offset-4"><ListOrdered aria-hidden className="size-5" /> See stop order</button>
      <Dialog open={open} title="Stop order" onClose={() => setOpen(false)}>
        <ol className="relative space-y-0">
          {v.timeline.map((x, i) => (
            <li key={i} className="relative flex gap-3 pb-3">
              {i < v.timeline.length - 1 && <span aria-hidden className="absolute top-8 bottom-0 left-[0.69rem] w-0.5 bg-line" />}
              <span aria-hidden className={cx('relative mt-1 size-6 shrink-0 rounded-full border-4', x.you ? 'border-teal bg-white' : x.added ? 'border-amber-line bg-amber-soft' : 'border-ink-2/40 bg-white', x.done && 'bg-ink-2/30')} />
              <span className="min-w-0 text-lg leading-snug"><span className={cx('block', x.you && 'font-bold', x.done && 'text-ink-2')}>{x.title}{x.added && ' (new)'}</span>{x.time != null && <span className="text-base text-ink-2">{x.done ? 'Done' : `about ${fmt(Math.round(x.time))}`}</span>}</span>
            </li>
          ))}
        </ol>
        <p className="text-base text-ink-2">Other riders' stops are set by dispatch. Only general areas are shown to protect their privacy.</p>
        <Button onClick={() => setOpen(false)}>Close</Button>
      </Dialog>
      {onSetAppt && (
        <Dialog open={appt} title="Appointment time" onClose={() => setAppt(false)}>
          <div className="grid grid-cols-2 gap-2">
            {[0, 15, 30, 45].map((k) => { const m = (v.arriveBy ?? 10 * 60 + 45) + k; return <Button key={k} kind="secondary" onClick={() => { onSetAppt(m); setAppt(false) }}>{fmt(m)}</Button> })}
          </div>
          <Button kind="ghost" onClick={() => setAppt(false)}>Cancel</Button>
        </Dialog>
      )}
    </section>
  )
}
export function LiveSharingCard() {
  const app = useApp()
  const t = focusTrip(app.s)
  if (!t) return null
  return <SharingCard live v={rideShare(derive(app.s), t)} onSetAppt={(m) => app.set((x) => ({ ...x, trips: x.trips.map((y) => (y.id === t.id ? { ...y, appointment: m } : y)) }))} />
}

// ---------- Delay alerts ----------
const ALERT_TITLE = { pickup: 'Your pickup is running late', arrival: 'Your arrival may be later', route: 'Your route changed' }
export function DelayAlert({ d, onView }: { d: Derived; onView: () => void }) {
  const app = useApp()
  const r = d.r
  const t = focusTrip(app.s)
  const [sheet, setSheet] = useState<'disp' | 'cg' | null>(null)
  const a = r.alert
  const key = d.pre ? d.pickupEta : d.arrival
  const sheets = <>
    <DispatchSheet open={sheet === 'disp'} mode="msg" onClose={() => setSheet(null)} />
    <CaregiverSheet open={sheet === 'cg'} onClose={() => setSheet(null)} />
  </>
  if (r.recovered && !(a && !a.dismissed)) return (
    <div role="status" className="mb-3 rounded-2xl border border-teal/40 bg-teal-soft p-3">
      <p className="flex items-center gap-2 text-lg font-extrabold text-teal"><CircleCheck aria-hidden className="size-5" /> Back on track</p>
      <p className="text-lg leading-snug">{d.pre ? 'Pickup' : 'Arrival'} now about <b>{fmt(Math.round(key))}</b>, earlier than the {fmt(Math.round(r.recovered.prev))} estimate. Updated {fmt(Math.floor(r.recovered.at))}.</p>
      <button onClick={() => app.set((x) => patchRide(x, { recovered: null }))} className="min-h-11 text-lg font-bold text-teal underline underline-offset-4">OK</button>
    </div>
  )
  if (!a || !t) return null
  const st = etaStatus(d.arrival, t.arriveBy)
  if (a.dismissed) {
    if (!d.delayed && !d.addStop) return null
    return (
      <button onClick={() => app.set((x) => patchRide(x, { alert: { ...x.ride.alert!, dismissed: false } }))} className="mb-3 flex min-h-12 w-full items-center gap-2 rounded-xl border border-amber-line bg-amber-soft px-3 py-2 text-left text-lg text-amber-ink">
        <Clock aria-hidden className="size-5 shrink-0" /><span className="min-w-0 flex-1"><b>{d.delayed ? 'Running late' : 'Route changed'}</b> · {d.pre ? 'pickup' : 'arrival'} about {fmt(Math.round(key))} · {ETA_LABEL[st]}</span><ChevronRight aria-hidden className="size-5 shrink-0" />
      </button>
    )
  }
  const appt = t.appointment
  return (
    <div role="alert" className="mb-3 rounded-2xl border-2 border-amber-line bg-amber-soft p-4 text-amber-ink">
      <p className="flex items-center gap-2 text-xl font-extrabold"><TriangleAlert aria-hidden className="size-6 shrink-0" /> {ALERT_TITLE[a.kind]}</p>
      <p className="mt-1 text-lg leading-snug">{a.reason}</p>
      <dl className="mt-2 grid grid-cols-2 gap-2 text-ink">
        <div className="rounded-xl bg-white/70 p-2"><dt className="text-base font-bold text-ink-2">Before</dt><dd className="text-xl font-extrabold tabular-nums line-through decoration-2">{fmt(Math.round(a.prev))}</dd></div>
        <div className="rounded-xl bg-white p-2"><dt className="text-base font-bold text-ink-2">Now about</dt><dd className="text-xl font-extrabold tabular-nums">{fmt(Math.round(key))}</dd></div>
      </dl>
      <p className="mt-2 text-lg leading-snug text-ink">
        {d.pre && <>Arrival at Weill Cornell about <b>{fmt(Math.round(d.arrival))}</b>. </>}
        {t.arriveBy != null && <>That's {vs(d.arrival, t.arriveBy, 'arrive-by time')}. </>}
        {appt != null && <>Your appointment is at {fmt(appt)}.</>}
        {t.arriveBy == null && appt == null && <>No appointment time on this trip.</>}
      </p>
      <p className="mt-1 text-base text-ink-2">Last updated {fmt(Math.floor(a.at))}</p>
      <div className="mt-3 grid gap-2">
        <button onClick={() => setSheet('disp')} className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-navy px-4 text-lg font-bold text-white"><Phone aria-hidden className="size-5" /> Contact dispatch</button>
        <div className="grid gap-2 min-[400px]:grid-cols-2">
          <button onClick={() => setSheet('cg')} className="flex min-h-12 items-center justify-center gap-1.5 rounded-xl bg-white px-2 text-lg font-bold text-navy ring-2 ring-navy"><Heart aria-hidden className="size-5" /> Notify {app.s.emma.status === 'none' ? 'caregiver' : EMMA.name}</button>
          <button onClick={onView} className="flex min-h-12 items-center justify-center gap-1.5 rounded-xl bg-white px-2 text-lg font-bold text-navy ring-2 ring-navy"><ListOrdered aria-hidden className="size-5" /> View updated trip</button>
        </div>
        <button onClick={() => app.set(dismissAlert)} className="min-h-12 text-lg font-bold underline underline-offset-4">OK, got it</button>
      </div>
      {cgLine(app.s.ride.cg)}
      {sheets}
    </div>
  )
}
const cgLine = (cg: { state: string } | null | undefined) => cg && <p role="status" className="mt-2 text-base font-bold text-ink">{cg.state === 'sending' ? `Sending to ${EMMA.name}…` : cg.state === 'sent' ? `${EMMA.name} was notified.` : `Couldn't notify ${EMMA.name}. Open to retry.`}</p>

// Trip-screen echo of the live status, kept after the alert is dismissed.
export function TripLiveStatus({ trip }: { trip: Trip }) {
  const app = useApp()
  if (!liveFor(app.s, trip)) return null
  const d = derive(app.s)
  if (d.r.phase === 'atDest' || d.r.phase === 'droppedOff') return null
  const st = etaStatus(d.arrival, trip.arriveBy)
  return (
    <div role="status" className={cx('mb-4 rounded-2xl border p-3 text-lg leading-snug', d.delayed || d.addStop ? 'border-amber-line bg-amber-soft text-amber-ink' : 'border-line bg-white')}>
      <p className="flex flex-wrap items-center gap-2"><b>Live estimate</b><Pill tone={TONE[st]}>{ETA_LABEL[st]}</Pill></p>
      <p>{d.r.phase === 'onway' ? `Pickup about ${fmt(Math.round(d.pickupEta))} · ` : ''}Arrival about {fmt(Math.round(d.arrival))}</p>
      {d.r.alert && <p className="text-base">{d.r.alert.reason} Updated {fmt(Math.floor(d.r.alert.at))}.</p>}
      {d.r.recovered && !d.delayed && <p className="text-base font-bold text-teal">Delay cleared. Back on track.</p>}
    </div>
  )
}

// ---------- Contact dispatch ----------
export function DispatchSheet({ open, mode: m0, onClose }: { open: boolean; mode: 'call' | 'msg'; onClose: () => void }) {
  const app = useApp()
  const { s } = app
  const d = derive(s)
  const t = focusTrip(s)
  const [mode, setMode] = useState(m0)
  const [call, setCall] = useState<'idle' | 'ringing' | 'on' | 'ended'>('idle')
  const ctx = `Trip ${t ? dayMed(t.date) : ''}: ${place(t?.originId ?? 'center').short} to Weill Cornell. ${d.pre ? `Pickup about ${fmt(Math.round(d.pickupEta))}. ` : ''}Arrival about ${fmt(Math.round(d.arrival))}.${s.ride.alert ? ' ' + s.ride.alert.reason : ''}`
  const [text, setText] = useState('')
  useEffect(() => { if (open) { setMode(m0); setCall('idle'); setText(`Hi, this is Amy. My ride is running late. Will I still make my ${t?.appointment ? fmt(t.appointment) : ''} appointment?`.replace('  ', ' ')) } }, [open])
  useEffect(() => { if (call !== 'ringing') return; const h = setTimeout(() => setCall('on'), 2200); return () => clearTimeout(h) }, [call])
  const msg = s.ride.dispatch
  return (
    <Dialog open={open} title="Contact dispatch" onClose={onClose}>
      <p className="rounded-xl bg-canvas p-3 text-base leading-snug"><b>Shared with dispatch:</b> {ctx}</p>
      <div role="tablist" className="grid grid-cols-2 gap-1 rounded-2xl bg-canvas p-1">
        {(['call', 'msg'] as const).map((k) => <button key={k} role="tab" aria-selected={mode === k} onClick={() => setMode(k)} className={cx('min-h-12 rounded-xl text-lg font-bold', mode === k ? 'bg-white text-teal shadow' : 'text-ink-2')}>{k === 'call' ? 'Call' : 'Message'}</button>)}
      </div>
      {mode === 'call' ? (
        call === 'idle' || call === 'ended' ? (
          <>
            {call === 'ended' && <p role="status" className="text-lg">Call ended.</p>}
            <Button icon={<Phone aria-hidden className="size-5" />} onClick={() => { setCall('ringing'); app.announce('Calling dispatch') }}>Call dispatch (simulated)</Button>
          </>
        ) : (
          <div role="status" className="rounded-2xl bg-navy p-4 text-white on-dark">
            <p className="text-xl font-extrabold">{call === 'ringing' ? 'Calling dispatch…' : 'Connected: Rosa, dispatch'}</p>
            <p className="mt-1 text-lg leading-snug text-white/85">{call === 'ringing' ? 'Simulated call. No real call is made.' : '"I can see your trip and the delay. I\'ll keep an eye on it and call your driver."'}</p>
            <button onClick={() => setCall('ended')} className="mt-3 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-red px-4 text-lg font-bold text-white"><PhoneOff aria-hidden className="size-5" /> End call</button>
          </div>
        )
      ) : msg && msg.state !== 'failed' ? (
        <ReqLine state={msg.state} sent="Dispatch usually replies within a few minutes." ack={<><b>Dispatch replied:</b> "We see the delay and are watching your trip. We'll tell your driver and update you if your arrival changes again."</>} onRetry={() => {}} />
      ) : (
        <>
          {msg?.state === 'failed' && <ReqLine state="failed" sent="" ack="" onRetry={() => app.set((x) => patchRide(x, { dispatch: { mode: 'msg', state: 'sending', text, at: x.ride.t } }))} />}
          <label className="block text-lg font-bold">Your message
            <textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} className="mt-1 w-full rounded-xl border-2 border-line p-3 text-lg font-normal focus:border-teal focus:outline-none" />
          </label>
          {!msg && <Button icon={<MessageSquare aria-hidden className="size-5" />} disabled={!text.trim()} onClick={() => { app.set((x) => patchRide(x, { dispatch: { mode: 'msg', state: 'sending', text, at: x.ride.t } })); app.announce('Message sending') }}>Send message</Button>}
        </>
      )}
      <Button kind="ghost" onClick={onClose}>Close</Button>
    </Dialog>
  )
}

// ---------- Notify caregiver ----------
export function CaregiverSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const app = useApp()
  const { s } = app
  const d = derive(s)
  const t = focusTrip(s)
  const [text, setText] = useState('')
  useEffect(() => { if (open && !s.ride.cg) setText(`Hi Emma, my ride is running late. ${d.pre ? `Pickup is now about ${fmt(Math.round(d.pickupEta))}. ` : ''}I should arrive at Weill Cornell about ${fmt(Math.round(d.arrival))}${t?.appointment ? ` for my ${fmt(t.appointment)} appointment` : ''}. — Amy`) }, [open])
  const cg = s.ride.cg
  const none = s.emma.status === 'none'
  const send = () => { app.set((x) => patchRide(x, { cg: { state: 'sending', text, at: x.ride.t } })); app.announce(`Sending to ${EMMA.name}`) }
  return (
    <Dialog open={open} title={none ? 'No caregiver added' : `Notify ${EMMA.name}`} onClose={onClose}>
      {none ? (
        <>
          <p className="text-lg leading-snug">Add a caregiver so they can get updates about your rides.</p>
          <Button onClick={() => { onClose(); app.go('emma-choose') }}>Add a caregiver</Button>
        </>
      ) : (
        <>
          <p className="text-lg"><b>To:</b> {EMMA.full} ({EMMA.rel}) · {EMMA.phone}</p>
          {cg && cg.state !== 'failed' ? (
            <ReqLine state={cg.state === 'sending' ? 'sending' : 'ack'} sent="" ack={<><b>Sent to {EMMA.name}</b> at {fmt(Math.floor(cg.at))}.</>} onRetry={() => {}} />
          ) : (
            <>
              {cg?.state === 'failed' && <p role="alert" className="rounded-xl bg-red-soft p-3 text-lg"><b>Unable to send.</b> Check your connection and try again.</p>}
              <label className="block text-lg font-bold">Message
                <textarea value={text} onChange={(e) => setText(e.target.value)} rows={4} className="mt-1 w-full rounded-xl border-2 border-line p-3 text-lg font-normal focus:border-teal focus:outline-none" />
              </label>
              <Button disabled={!text.trim()} icon={cg?.state === 'failed' ? <RefreshCw aria-hidden className="size-5" /> : <MessageSquare aria-hidden className="size-5" />} onClick={send}>{cg?.state === 'failed' ? 'Retry' : 'Send'}</Button>
            </>
          )}
        </>
      )}
      <Button kind="ghost" onClick={onClose}>Close</Button>
    </Dialog>
  )
}

