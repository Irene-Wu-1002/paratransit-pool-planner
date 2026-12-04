import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowLeft, ArrowRight, Check, CheckCircle2, Clock, Download, ClipboardCopy, Users, ShieldCheck, SlidersHorizontal, CircleHelp } from 'lucide-react'
import { useStore, navigate } from './src/lib/store'
import { Button, Card, ConfirmDialog, Field, cx, inputCls } from './src/components/ui'
import { DateField, TimeField } from './src/components/DateTimeFields'
import { formatDate, formatTime, nyNow } from './src/lib/time'
import { E3_STORAGE_KEY, defaultSetup, validateSetup, itineraryFor, createSession, applyEvent, summarize, parseSessions, serializeSessions, exportCsv, type E3Setup, type E3Scenario, type E3Session, type E3EventType } from './e3'

type Stage = 'setup' | 'intro' | 'compare' | 'confirm' | 'result'
const MOBILITY = { none: 'No mobility device', walker: 'Cane or walker', wheelchair: 'Wheelchair' }
const RESEARCH_TEXT = 'This is a research session. Your choices will not book or change a ride. These options do not represent a confirmed AAR feature.'

function tomorrow() {
  const d = new Date(nyNow().date + 'T12:00:00Z')
  d.setUTCDate(d.getUTCDate() + 1)
  return d.toISOString().slice(0, 10)
}
function initialSessions() {
  try { return parseSessions(localStorage.getItem(E3_STORAGE_KEY)) } catch { return [] }
}

export default function E3Study() {
  const { s, announce } = useStore()
  const [setup, setSetup] = useState<E3Setup>(() => defaultSetup(tomorrow()))
  const [sessions, setSessions] = useState<E3Session[]>(initialSessions)
  const [activeId, setActiveId] = useState<string | null>(null)
  const [stage, setStage] = useState<Stage>('setup')
  const [acknowledged, setAcknowledged] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [message, setMessage] = useState('')
  const [storageError, setStorageError] = useState(false)
  const [leaveOpen, setLeaveOpen] = useState(false)
  const [copyText, setCopyText] = useState('')
  const heading = useRef<HTMLHeadingElement>(null)
  const starting = useRef(false)
  const sessionsRef = useRef(sessions)
  sessionsRef.current = sessions
  const active = sessions.find(x => x.id === activeId)
  const stats = summarize(sessions)

  useEffect(() => {
    try { localStorage.setItem(E3_STORAGE_KEY, serializeSessions(sessions)); setStorageError(false) }
    catch { setStorageError(true) }
  }, [sessions])
  useEffect(() => {
    window.scrollTo(0, 0)
    const r = requestAnimationFrame(() => heading.current?.focus({ preventScroll: true }))
    return () => cancelAnimationFrame(r)
  }, [stage, activeId])

  const editSetup = (p: Partial<E3Setup>) => { setSetup(x => ({ ...x, ...p })); setErrors({}); setMessage('') }
  const editScenario = (p: Partial<E3Scenario>) => {
    setSetup(x => ({ ...x, itineraryVerified: false, scenario: { ...x.scenario, ...p } }))
    setErrors({}); setMessage('')
  }
  const prepare = () => {
    const e = validateSetup({ ...setup, researchAcknowledged: true })
    if (setup.mode === 'formal' && sessions.some(x => x.mode === 'formal' && x.participantId.trim().toLowerCase() === setup.participantId.trim().toLowerCase())) e.participantId = 'This participant already has a formal session. Resume it below, or use a new ID.'
    if (setup.mode === 'formal' && stats.formalCount >= 5) e.participantId = 'Five formal sessions have already started. Finish or export those sessions before planning a new study.'
    setErrors(e)
    if (Object.keys(e).length) { announce('Check the session details before continuing.'); requestAnimationFrame(() => document.getElementById('e3-errors')?.focus()); return }
    starting.current = false; setAcknowledged(false); setStage('intro')
  }
  const begin = () => {
    if (!acknowledged || starting.current) return
    starting.current = true
    try {
      const session = createSession({ ...setup, researchAcknowledged: true }, sessionsRef.current)
      const next = [...sessionsRef.current, session]
      sessionsRef.current = next; setSessions(next); setActiveId(session.id); setStage('compare'); setMessage('')
      announce('Compare your current and optimized itineraries.')
    } catch (e) { starting.current = false; setMessage(e instanceof Error ? e.message : 'The session could not be started.'); setStage('setup') }
  }
  const record = (event: E3EventType) => {
    const current = sessionsRef.current.find(x => x.id === activeId)
    if (!current) return
    const changed = applyEvent(current, event)
    const next = sessionsRef.current.map(x => x.id === current.id ? changed : x)
    sessionsRef.current = next; setSessions(next)
    setStage(changed.stage === 'finished' ? 'result' : changed.stage)
    if (event === 'accept_confirmed' || event === 'keep_selected' || event === 'stopped') announce('Your response is recorded.')
  }
  const finish = () => {
    const nextNumber = summarize(sessionsRef.current).formalCount + 1
    setSetup(x => ({ ...x, participantId: x.mode === 'formal' ? `P${String(nextNumber).padStart(2, '0')}` : `TEST-${String(sessionsRef.current.filter(y => y.mode === 'rehearsal').length + 1).padStart(2, '0')}`, eligible: false, independentRecruit: false, itineraryVerified: false, researchAcknowledged: false }))
    setActiveId(null); setStage('setup'); setAcknowledged(false); setMessage('')
  }
  const close = () => {
    if (active && active.outcome === 'in_progress' && (stage === 'compare' || stage === 'confirm')) setLeaveOpen(true)
    else if (stage === 'intro') setStage('setup')
    else if (stage === 'result') finish()
    else navigate('account')
  }
  const download = () => {
    const blob = new Blob([exportCsv(sessionsRef.current)], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a'); a.href = url; a.download = `E3-ride-choice-${nyNow().date}.csv`; document.body.appendChild(a); a.click(); a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    setMessage('CSV download requested. If no file appears, use Copy results below.'); announce('CSV download requested.')
  }
  const backup = () => {
    const blob = new Blob([serializeSessions(sessionsRef.current)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a'); a.href = url; a.download = `E3-session-backup-${nyNow().date}.json`; a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    setMessage('Session backup exported. It contains the entered itinerary and travel needs; keep it private.')
  }
  const copy = async () => {
    const text = exportCsv(sessionsRef.current)
    setCopyText(text)
    try { await navigator.clipboard.writeText(text); setMessage('Results copied. You can also select and copy the text below.') }
    catch { setCopyText(text); setMessage('Select and copy the results below.') }
  }
  const importTrip = (id: string) => {
    const trip = s.trips.find(t => t.id === id)
    if (!trip) return
    const pickup = trip.timeMode === 'depart' ? trip.time : ''
    const required = trip.timeMode === 'arrive' ? trip.time : trip.appointment || ''
    editScenario({ from: trip.origin?.name ?? trip.originText, to: trip.dest?.name ?? trip.destText, date: trip.date, currentPickup: pickup, currentArrival: '', requiredArrival: required, mobility: trip.mobility, companions: trip.companions, serviceAnimal: trip.serviceAnimal, entrance: trip.entrance, instructions: trip.instructions, notes: trip.notes })
    setMessage('Places, needs and any requested time copied. Enter and verify the rider’s actual current AAR pickup and arrival times before starting; saved plans do not supply a confirmed AAR itinerary.')
  }
  const changeMode = (mode: E3Setup['mode']) => editSetup({ mode, participantId: mode === 'formal' ? `P${String(stats.formalCount + 1).padStart(2, '0')}` : `TEST-${String(stats.rehearsalCount + 1).padStart(2, '0')}`, eligible: false, independentRecruit: false, itineraryVerified: false, researchAcknowledged: false })
  const sc = active?.scenario ?? setup.scenario
  const itinerary = itineraryFor(sc)
  const errorFor = (key: keyof E3Scenario) => errors[`scenario.${key}`] ?? errors[key]

  const header = (title: string, eyebrow: string, back?: () => void) => <>
    <div className="mb-5 flex items-center justify-between gap-3">
      <button type="button" aria-label="Back" onClick={back ?? close} className="grid size-12 shrink-0 place-items-center rounded-2xl border border-line bg-white text-brand-dark hover:bg-tint"><ArrowLeft aria-hidden className="size-5" /></button>
      <span className="text-[0.875rem] font-bold tracking-wide text-ink-2">Paratransit Pool</span>
      <span aria-hidden className="grid size-12 place-items-center rounded-2xl bg-tint text-brand"><Users className="size-6" /></span>
    </div>
    <p className="m-0 mb-2 text-[0.8125rem] font-extrabold uppercase tracking-[0.12em] text-brand-dark">{eyebrow}</p>
    <h1 ref={heading} tabIndex={-1} className="m-0 text-[2rem] leading-[1.12] font-extrabold tracking-[-0.025em] outline-none">{title}</h1>
  </>

  return <div className="mx-auto w-full max-w-3xl px-4 pt-2 pb-12 sm:px-6 md:pt-6">
    {stage === 'setup' && <>
      {header('Ride choice study', 'Facilitator workspace', () => navigate('account'))}
      <p className="mt-3 mb-6 text-ink-2">Prepare one rider’s trip, hand over the screen, and capture their choice.</p>
      <div className="mb-6 flex gap-3 rounded-2xl border border-tint-2 bg-tint p-4 text-[0.9375rem] leading-relaxed text-brand-dark"><ShieldCheck aria-hidden className="mt-0.5 size-5 shrink-0" /><p className="m-0">Save an export after every session. Results stay in this browser; Figma preview refreshes may reset them.</p></div>
      {storageError && <p role="alert" className="rounded-2xl bg-amber-soft p-4 font-semibold text-amber-ink">Browser storage is unavailable. Export results before leaving this page.</p>}
      {message && <p role="status" className="mb-5 rounded-2xl bg-tint p-4 text-[1rem] text-brand-dark">{message}</p>}
      {Object.keys(errors).length > 0 && <div id="e3-errors" tabIndex={-1} role="alert" className="mb-5 rounded-2xl border border-[#E6B4AE] bg-red-soft p-4 text-red-ink outline-none"><p className="m-0 font-bold">Check these details</p><ul className="mt-2 mb-0 space-y-1 pl-5">{Object.entries(errors).map(([k, v]) => <li key={k}>{v}</li>)}</ul></div>}
      <form noValidate onSubmit={e => { e.preventDefault(); prepare() }} className="space-y-5">
        <Card>
          <CardTitle number="01" title="Session details" />
          <fieldset className="mt-5 min-w-0 border-0 p-0"><legend className="mb-2 text-[1rem] font-bold">Session type</legend><div className="grid grid-cols-2 gap-2">{(['rehearsal', 'formal'] as const).map(mode => <label key={mode} className={cx('flex min-h-14 cursor-pointer items-center gap-2 rounded-2xl border px-3 py-3 font-bold has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-[#1F5FBF]', setup.mode === mode ? 'border-brand bg-tint' : 'border-line-strong bg-white')}><input type="radio" name="e3-mode" value={mode} checked={setup.mode === mode} onChange={() => changeMode(mode)} className="size-5 accent-brand" />{mode === 'rehearsal' ? 'Rehearsal' : 'Formal test'}</label>)}</div></fieldset>
          <p className="mt-2 mb-5 text-[0.9375rem] leading-relaxed text-ink-2">{setup.mode === 'rehearsal' ? 'Try the flow first. Rehearsals never count toward the five-rider result.' : 'Use a qualified target AAR rider recruited outside your team. Use their current itinerary, verified with them.'}</p>
          <Field id="e3-participant" label="Participant ID" hint="Use a code, such as P01. Do not enter a name." error={errors.participantId}><input id="e3-participant" type="text" autoComplete="off" maxLength={40} value={setup.participantId} onChange={e => editSetup({ participantId: e.target.value })} className={inputCls(errors.participantId)} aria-describedby="e3-participant-hint" /></Field>
          {setup.mode === 'formal' && <div className="mt-5 space-y-3"><CheckField checked={setup.eligible} onChange={v => editSetup({ eligible: v })}>This participant is a target AAR rider.</CheckField><CheckField checked={setup.independentRecruit} onChange={v => editSetup({ independentRecruit: v })}>Recruited outside the team; not a friend or classmate substituting for a rider.</CheckField></div>}
        </Card>
        <Card>
          <CardTitle number="02" title="Their current itinerary" />
          <p className="mt-2 mb-5 text-[0.9375rem] leading-relaxed text-ink-2">Enter the rider’s current AAR itinerary. The optimized option will arrive at the same time and leave earlier by the added minutes.</p>
          {s.trips.length > 0 && <details className="mb-5 rounded-2xl border border-line p-4"><summary className="cursor-pointer font-bold text-brand-dark">Copy details from a saved trip</summary><label htmlFor="e3-copy-trip" className="mt-3 mb-2 block text-[0.9375rem]">Choose a trip, then verify its actual AAR timing.</label><select id="e3-copy-trip" value="" onChange={e => importTrip(e.target.value)} className={inputCls()}><option value="">Choose a saved trip</option>{s.trips.map(t => <option key={t.id} value={t.id}>{t.dest?.name ?? t.destText} · {formatDate(t.date, { month: 'short', day: 'numeric' })}</option>)}</select></details>}
          <div className="space-y-4">
            <Field id="e3-from" label="From" error={errorFor('from')}><input id="e3-from" maxLength={240} value={setup.scenario.from} onChange={e => editScenario({ from: e.target.value })} className={inputCls(errorFor('from'))} /></Field>
            <Field id="e3-to" label="To" error={errorFor('to')}><input id="e3-to" maxLength={240} value={setup.scenario.to} onChange={e => editScenario({ to: e.target.value })} className={inputCls(errorFor('to'))} /></Field>
            <Field id="e3-date" label="Trip date" hint="Month / day / year" error={errorFor('date')}><DateField id="e3-date" label="Trip date" value={setup.scenario.date} today={nyNow().date} onChange={date => editScenario({ date })} invalid={!!errorFor('date')} /></Field>
            <div className="grid gap-4 sm:grid-cols-2"><Field id="e3-pickup" label="Current pickup" error={errorFor('currentPickup')}><TimeField id="e3-pickup" minuteStep={1} label="Current pickup" emptyLabel="Select pickup" value={setup.scenario.currentPickup} onChange={currentPickup => editScenario({ currentPickup })} invalid={!!errorFor('currentPickup')} /></Field><Field id="e3-arrival" label="Current arrival" error={errorFor('currentArrival')}><TimeField id="e3-arrival" minuteStep={1} label="Current arrival" emptyLabel="Select arrival" value={setup.scenario.currentArrival} onChange={currentArrival => editScenario({ currentArrival })} invalid={!!errorFor('currentArrival')} /></Field></div>
            <Field id="e3-required" label="Must arrive by" error={errorFor('requiredArrival')}><TimeField id="e3-required" minuteStep={1} label="Must arrive by" emptyLabel="Select latest arrival" value={setup.scenario.requiredArrival} onChange={requiredArrival => editScenario({ requiredArrival })} invalid={!!errorFor('requiredArrival')} /></Field>
            <Field id="e3-extra" label="Added time for the optimized itinerary" hint="Compared with the current AAR itinerary, not a direct car ride." error={errorFor('extraMinutes')}><select id="e3-extra" value={setup.scenario.extraMinutes} onChange={e => editScenario({ extraMinutes: Number(e.target.value) })} className={inputCls()}>{Array.from({ length: 11 }, (_, n) => <option key={n} value={n}>{n} {n === 1 ? 'minute' : 'minutes'}</option>)}</select></Field>
            <p className="m-0 text-[0.875rem] text-ink-2">All times are New York time. The study compares a single calendar day.</p>
          </div>
        </Card>
        <Card>
          <CardTitle number="03" title="Keep their needs the same" />
          <div className="mt-5 space-y-4"><Field id="e3-mobility" label="Mobility support"><select id="e3-mobility" value={setup.scenario.mobility} onChange={e => editScenario({ mobility: e.target.value as E3Scenario['mobility'] })} className={inputCls()}>{Object.entries(MOBILITY).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
            <Field id="e3-companions" label="Companions"><select id="e3-companions" value={setup.scenario.companions} onChange={e => editScenario({ companions: Number(e.target.value) })} className={inputCls()}>{[0, 1, 2, 3, 4].map(n => <option key={n} value={n}>{n === 0 ? 'None' : n}</option>)}</select></Field>
            <CheckField checked={setup.scenario.serviceAnimal} onChange={serviceAnimal => editScenario({ serviceAnimal })}>Traveling with a service animal</CheckField>
            <Field id="e3-entrance" label="Pickup meeting point" optional><input id="e3-entrance" maxLength={160} value={setup.scenario.entrance} onChange={e => editScenario({ entrance: e.target.value })} className={inputCls()} /></Field>
            <Field id="e3-instructions" label="Pickup instructions" optional><textarea id="e3-instructions" rows={3} maxLength={500} value={setup.scenario.instructions} onChange={e => editScenario({ instructions: e.target.value })} className={inputCls()} /></Field>
            <Field id="e3-notes" label="Other accessibility needs" optional><textarea id="e3-notes" rows={2} maxLength={500} value={setup.scenario.notes} onChange={e => editScenario({ notes: e.target.value })} className={inputCls()} /></Field>
          </div>
        </Card>
        {setup.mode === 'formal' && <Card className="border-tint-2 bg-tint"><CheckField checked={setup.itineraryVerified} onChange={v => editSetup({ itineraryVerified: v })}>I verified this rider’s current itinerary, required arrival time and accessibility needs. These are not unverified example details.</CheckField><p className="mt-3 mb-0 text-[0.875rem] text-ink-2">Once the rider begins, both options are fixed for that session.</p></Card>}
        <div className="space-y-3"><Button block type="submit" icon={<ArrowRight aria-hidden className="size-5" />} className="flex-row-reverse">Prepare rider screen</Button><Button block kind="secondary" onClick={close}>Close</Button></div>
      </form>
      <section className="mt-10 border-t border-line pt-7" aria-labelledby="e3-results-title">
        <div className="flex items-center gap-3"><span className="grid size-11 place-items-center rounded-2xl bg-tint text-brand"><SlidersHorizontal aria-hidden className="size-5" /></span><div><p className="m-0 text-[0.8125rem] font-bold uppercase tracking-wider text-ink-2">Facilitator only</p><h2 id="e3-results-title" className="m-0 text-[1.5rem] font-extrabold">Session results</h2></div></div>
        <div className="mt-5 grid grid-cols-2 gap-3"><Metric label="Formal sessions started" value={`${stats.formalCount} / 5`} /><Metric label="Accepted and confirmed" value={`${stats.acceptedCount} / 5`} /></div>
        <p className="mt-4 mb-1 font-bold">{stats.status === 'not_started' ? 'No formal results yet' : stats.status === 'supported' ? 'Preset threshold met' : stats.status === 'below_threshold' ? 'Below the preset threshold' : 'Testing in progress'}</p>
        <p className="mt-0 mb-4 text-[0.9375rem] leading-relaxed text-ink-2">Success means at least 3 of 5 qualified riders accept and finish confirmation. {stats.completedCount} terminal responses; {stats.pendingCount} still in progress. {stats.rehearsalCount} rehearsal {stats.rehearsalCount === 1 ? 'session is' : 'sessions are'} excluded. Results are exploratory, not a population acceptance rate.</p>
        <div className="grid gap-3 sm:grid-cols-2"><Button kind="secondary" onClick={download} disabled={!sessions.length} icon={<Download aria-hidden className="size-5" />}>Export results CSV</Button><Button kind="secondary" onClick={copy} disabled={!sessions.length} icon={<ClipboardCopy aria-hidden className="size-5" />}>Copy results</Button></div>
        <p className="mt-2 text-[0.875rem] text-ink-2">The CSV includes timing and choices, but omits addresses and free-text accessibility or pickup details.</p><details className="mt-4 rounded-2xl border border-line bg-white p-4"><summary className="cursor-pointer font-bold text-brand-dark">Full session backup</summary><p className="mt-3 text-[0.875rem] leading-relaxed text-ink-2">The JSON backup includes the entered itinerary and travel needs. Keep it private.</p><Button kind="secondary" onClick={backup} disabled={!sessions.length}>Export JSON backup</Button></details>
        {copyText && <Field id="e3-copy-output" label="Results to copy"><textarea id="e3-copy-output" readOnly value={copyText} rows={6} onFocus={e => e.target.select()} className={inputCls()} /></Field>}
        {sessions.length > 0 && <ul className="mt-5 list-none space-y-3 p-0">{sessions.map(session => <li key={session.id} className="rounded-2xl border border-line bg-white p-4"><div className="flex flex-wrap items-center justify-between gap-2"><p className="m-0 font-bold">{session.participantId}</p><span className="rounded-full bg-canvas px-3 py-1 text-[0.8125rem] font-bold">{session.mode === 'formal' ? 'Formal' : 'Rehearsal'}</span></div><p className="mt-2 mb-0 text-[0.9375rem] text-ink-2">{session.outcome === 'accepted' ? 'Accepted + confirmed' : session.outcome === 'kept' ? 'Kept current itinerary' : session.outcome === 'stopped' ? 'Stopped without confirming' : session.stage === 'confirm' ? 'Accepted; confirmation pending' : 'Comparison in progress'} · +{session.scenario.extraMinutes} min</p>{session.outcome === 'in_progress' && <Button className="mt-3" kind="secondary" onClick={() => { setActiveId(session.id); setStage(session.stage === 'confirm' ? 'confirm' : 'compare') }}>Resume session</Button>}</li>)}</ul>}
      </section>
    </>}

    {stage === 'intro' && <>
      {header('A ride that works for you', 'Before you begin', () => setStage('setup'))}
      <p className="mt-3 mb-6 text-[1.125rem] leading-relaxed text-ink-2">You’ll see your current itinerary and one optimized shared option. Choose what works for you.</p>
      <div className="relative overflow-hidden rounded-[2rem] bg-brand px-6 py-7 text-white">
        <svg aria-hidden viewBox="0 0 280 100" className="mb-6 h-24 w-full"><path d="M20 70 C65 70 65 24 125 24S190 72 260 30" fill="none" stroke="#9DB3E0" strokeWidth="3" strokeDasharray="3 8" strokeLinecap="round" /><circle cx="20" cy="70" r="9" fill="#0039A6" stroke="white" strokeWidth="3" /><circle cx="125" cy="24" r="6" fill="#FCCC0A" /><circle cx="260" cy="30" r="10" fill="#FCCC0A" stroke="white" strokeWidth="3" /></svg>
        <p className="m-0 text-[1.5rem] leading-tight font-extrabold">Your arrival.<br />Your needs.<br />Your choice.</p>
        <p className="mt-4 mb-0 text-[1rem] leading-relaxed text-[#DCE5F7]">Both options keep your required arrival time and travel needs.</p>
      </div>
      <Card className="mt-5"><div className="flex gap-3"><CircleHelp aria-hidden className="mt-1 size-6 shrink-0 text-brand" /><div><h2 className="m-0 text-[1.125rem] font-bold">About this session</h2><p className="mt-2 mb-0 text-[1rem] leading-relaxed text-ink-2">{RESEARCH_TEXT}</p><p className="mt-2 mb-0 text-[1rem] leading-relaxed text-ink-2">There is no right answer. You can stop at any time.</p></div></div><div className="mt-5 border-t border-line pt-4"><CheckField checked={acknowledged} onChange={setAcknowledged}>I understand that my choice will not book or change a ride.</CheckField></div></Card>
      <div className="mt-6 space-y-3"><Button block disabled={!acknowledged} onClick={begin} className="flex-row-reverse" icon={<ArrowRight aria-hidden className="size-5" />}>Compare my options</Button><Button block kind="secondary" onClick={close}>Close</Button></div>
    </>}

    {active && stage === 'compare' && <>
      {header('Compare your ride options', 'Your journey, your choice')}
      <p className="mt-3 mb-5 text-ink-2">The optimized itinerary adds {sc.extraMinutes} {sc.extraMinutes === 1 ? 'minute' : 'minutes'} to your current AAR journey. Both arrive at the same time.</p>
      <RouteSummary scenario={sc} />
      <Comparison scenario={sc} />
      <NeedsSummary scenario={sc} />
      <div className="mt-6 space-y-3"><Button block kind="secondary" onClick={() => record('accept_selected')} className="border-brand font-extrabold">Accept optimized ride</Button><Button block kind="secondary" onClick={() => record('keep_selected')} className="border-brand font-extrabold">Keep current itinerary</Button><Button block kind="ghost" onClick={close}>Close</Button></div>
    </>}

    {active && stage === 'confirm' && <>
      {header('Review your choice', 'One more step', () => record('confirmation_back'))}
      <p className="mt-3 mb-5 text-ink-2">You selected the optimized shared itinerary. Check the details before confirming.</p>
      <RouteSummary scenario={sc} />
      <Card className="mt-5 overflow-hidden border-tint-2 bg-gradient-to-br from-tint to-white"><div className="flex items-center justify-between gap-3"><span className="font-bold text-brand-dark">Optimized shared ride</span><span className="rounded-full border border-tint-2 bg-white px-3 py-1 text-[0.9375rem] font-extrabold text-brand-dark">+{sc.extraMinutes} min</span></div><div className="mt-5 grid grid-cols-[1fr_auto_1fr] items-center gap-2"><div><p className="m-0 text-[0.875rem] font-bold text-ink-2">Pickup</p><p className="mt-1 mb-0 text-[1.5rem] leading-tight font-extrabold tabular-nums">{formatTime(itinerary.optimizedPickup)}</p></div><ArrowRight aria-hidden className="size-5 text-brand" /><div><p className="m-0 text-[0.875rem] font-bold text-ink-2">Arrival</p><p className="mt-1 mb-0 text-[1.5rem] leading-tight font-extrabold tabular-nums">{formatTime(itinerary.arrival)}</p></div></div><p className="mt-5 mb-0 flex items-center gap-2 border-t border-tint-2 pt-4 font-bold"><Clock aria-hidden className="size-5 shrink-0 text-brand" />{itinerary.optimizedMinutes} minutes onboard</p></Card>
      <NeedsSummary scenario={sc} />
      <p className="mt-5 text-[0.9375rem] leading-relaxed text-ink-2">Confirming records your choice for this session. Your actual AAR booking stays unchanged.</p>
      <div className="mt-5 space-y-3"><Button block onClick={() => record('accept_confirmed')} icon={<Check aria-hidden className="size-5" />}>Confirm optimized ride</Button><Button block kind="secondary" onClick={() => record('confirmation_back')}>Back to comparison</Button><Button block kind="ghost" onClick={close}>Close</Button></div>
    </>}

    {active && stage === 'result' && <>
      {header(active.outcome === 'accepted' ? 'Your choice is recorded' : active.outcome === 'kept' ? 'Current itinerary kept' : 'Session ended', 'Thank you', finish)}
      <div className="mt-7 rounded-[2rem] border border-tint-2 bg-gradient-to-b from-tint to-white p-7 text-center"><span className="mx-auto grid size-20 place-items-center rounded-full bg-white text-brand shadow-card"><CheckCircle2 aria-hidden className="size-10" /></span><p className="mt-5 mb-0 text-[1.5rem] leading-tight font-extrabold">{active.outcome === 'accepted' ? 'Optimized itinerary confirmed' : active.outcome === 'kept' ? 'You chose your current itinerary' : 'You stopped the comparison'}</p><p className="mt-3 mb-0 leading-relaxed text-ink-2">{active.outcome === 'accepted' ? 'Your acceptance and confirmation have been recorded.' : active.outcome === 'kept' ? 'Your decision has been recorded. Thank you for reviewing both options.' : 'No optimized itinerary was confirmed. Thank you for your time.'}</p></div>
      <p className="mt-5 text-center text-[1rem] leading-relaxed text-ink-2">No ride has been booked or changed.</p>
      <div className="mt-6 space-y-3"><Button block onClick={finish}>Finish session</Button><Button block kind="secondary" onClick={() => navigate('account')}>Close</Button></div>
    </>}
    <ConfirmDialog open={leaveOpen} title="Leave this comparison?" body="You can stop at any time. Leaving now records that you did not complete confirmation." confirmLabel="End session" onCancel={() => setLeaveOpen(false)} onConfirm={() => { setLeaveOpen(false); record('stopped') }} />
  </div>
}

function CheckField({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode }) {
  return <label className="flex min-h-12 cursor-pointer items-start gap-3 rounded-xl py-2 leading-relaxed"><input type="checkbox" checked={checked} onChange={e => onChange(e.target.checked)} className="mt-1 size-6 shrink-0 accent-brand" /><span className="text-[1rem]">{children}</span></label>
}
function CardTitle({ number, title }: { number: string; title: string }) {
  return <div className="flex items-center gap-3"><span className="grid size-9 shrink-0 place-items-center rounded-xl bg-tint text-[0.875rem] font-extrabold text-brand-dark">{number}</span><h2 className="m-0 text-[1.25rem] leading-tight font-extrabold">{title}</h2></div>
}
function Metric({ label, value }: { label: string; value: string }) {
  return <div className="rounded-2xl border border-line bg-white p-4"><p className="m-0 text-[1.75rem] font-extrabold tabular-nums text-brand-dark">{value}</p><p className="mt-1 mb-0 text-[0.875rem] leading-snug font-semibold text-ink-2">{label}</p></div>
}
function RouteSummary({ scenario: sc }: { scenario: E3Scenario }) {
  return <section aria-label="Trip overview" className="rounded-3xl border border-line bg-white p-5 shadow-card"><p className="m-0 mb-4 text-[0.9375rem] font-bold text-brand-dark">{formatDate(sc.date, { weekday: 'short', month: 'short', day: 'numeric' })} <span className="font-normal text-ink-2">· New York time</span></p><div className="relative space-y-4"><div aria-hidden className="absolute top-3 bottom-3 left-[9px] w-0.5 bg-tint-2" />{[['From', sc.from], ['To', sc.to]].map(([label, place], i) => <div key={label} className="relative flex gap-3"><span aria-hidden className={cx('mt-1 size-5 shrink-0 rounded-full border-[3px]', i ? 'border-brand bg-brand' : 'border-ink bg-white')} /><div className="min-w-0"><p className="m-0 text-[0.8125rem] font-bold text-ink-2">{label}</p><p className="mt-0.5 mb-0 break-words text-[1.0625rem] leading-snug font-bold">{place}</p></div></div>)}</div></section>
}
function Comparison({ scenario: sc }: { scenario: E3Scenario }) {
  const t = itineraryFor(sc)
  const rows = [['Pickup', formatTime(t.currentPickup), formatTime(t.optimizedPickup)], ['Arrival', formatTime(t.arrival), formatTime(t.arrival)], ['Travel time', `${t.currentMinutes} min`, `${t.optimizedMinutes} min`], ['Added time', '0 min', `+${t.extraMinutes} min`]]
  return <section aria-labelledby="e3-comparison-title" className="mt-5 overflow-hidden rounded-3xl border border-line bg-white shadow-card"><h2 id="e3-comparison-title" className="sr-only">Current and optimized itinerary comparison</h2><table className="w-full table-fixed border-collapse text-left"><caption className="sr-only">Both itineraries reach the destination at the same time and preserve the same travel needs.</caption><colgroup><col style={{ width: '24%' }} /><col style={{ width: '38%' }} /><col style={{ width: '38%' }} /></colgroup><thead><tr className="border-b border-line bg-tint"><th scope="col" className="px-2 py-5 text-[0.8125rem] font-semibold text-ink-2">Ride</th><th scope="col" className="min-w-0 break-words border-l border-line px-2 py-5 align-top text-[0.9375rem] leading-tight font-extrabold">Current<br /><span className="mt-1 inline-block text-[0.8125rem] font-semibold text-ink-2">AAR ride</span></th><th scope="col" className="min-w-0 break-words border-l border-line px-2 py-5 align-top text-[0.9375rem] leading-tight font-extrabold">Optimized<br /><span className="mt-1 inline-block text-[0.8125rem] font-semibold text-ink-2">Shared AAR</span></th></tr></thead><tbody>{rows.map(([label, a, b], i) => <tr key={label} className={cx(i > 0 && 'border-t border-line', i === 3 && 'bg-canvas/60')}><th scope="row" className="break-words px-2 py-4 text-[0.875rem] leading-snug font-semibold text-ink-2">{label}</th><td className="min-w-0 break-words border-l border-line px-2 py-4 text-[1.0625rem] leading-snug font-bold tabular-nums">{a}</td><td className="min-w-0 break-words border-l border-line px-2 py-4 text-[1.0625rem] leading-snug font-bold tabular-nums">{b}</td></tr>)}</tbody></table><div className="flex gap-2 border-t border-tint-2 bg-tint px-4 py-4 text-[0.9375rem] leading-snug text-brand-dark"><CheckCircle2 aria-hidden className="size-5 shrink-0" /><p className="m-0">Both meet your <strong>{formatTime(t.requiredArrival)}</strong> arrival requirement.</p></div></section>
}
function NeedsSummary({ scenario: sc }: { scenario: E3Scenario }) {
  return <section aria-labelledby="e3-needs-title" className="mt-5 rounded-3xl border border-line bg-white p-5 shadow-card"><div className="flex items-center gap-2"><ShieldCheck aria-hidden className="size-6 shrink-0 text-brand" /><h2 id="e3-needs-title" className="m-0 text-[1.125rem] font-extrabold">Your needs stay the same</h2></div><p className="mt-1 mb-4 text-[0.9375rem] text-ink-2">Included in both itineraries</p><ul className="m-0 list-none space-y-3 p-0">{[MOBILITY[sc.mobility], `${sc.companions === 0 ? 'No' : sc.companions} ${sc.companions === 1 ? 'companion' : 'companions'}`, sc.serviceAnimal ? 'Service animal included' : 'No service animal', ...(sc.entrance ? [`Pickup: ${sc.entrance}`] : []), ...(sc.instructions ? [sc.instructions] : []), ...(sc.notes ? [sc.notes] : [])].map((text, i) => <li key={i} className="flex items-start gap-2 text-[1rem] leading-relaxed"><Check aria-hidden className="mt-1 size-4 shrink-0 text-brand" /><span className="min-w-0 break-words">{text}</span></li>)}</ul></section>
}
