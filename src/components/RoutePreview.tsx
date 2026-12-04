import { useEffect, useMemo, useState, lazy, Suspense, type ReactNode } from 'react'
import { Loader2, RotateCw, Route as RouteIcon, MapPinOff, Play, Pause, SkipForward, RotateCcw, Check } from 'lucide-react'
import type { Place, PoolPlan, RouteEstimate, TripFields } from '../lib/types'
import { fetchRouteThrough, miles, pairKey } from '../lib/routing'
import { currentPool, MAX_EXTRA_MIN } from '../lib/pool'
import { journeyBreakdown, timeAt } from '../lib/pickup'
import type { MatchState } from '../lib/usePool'
import type { MapStop } from './RouteMap'
import { buildTimeline, positionAt } from '../lib/playback'
import { usePlayback } from '../lib/usePlayback'
import { Button, Disclosure, cx } from './ui'

const RouteMap = lazy(() => import('./RouteMap'))

export type RouteStatus = 'idle' | 'loading' | 'error'

interface Props {
  t: TripFields
  status: RouteStatus
  onCalculate: () => void
  match: MatchState
  onMatch: () => void
}

const count = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`

/** One line for a match, used wherever the rider sees their ride. */
export function matchSummary(p: PoolPlan) {
  return p.status === 'matched'
    ? `About ${p.rideMin} min, shared with ${count(p.riders, 'rider')}`
    : `About ${p.rideMin} min, riding alone`
}

const directRoute = (t: TripFields) => (t.route && t.route.key === pairKey(t.origin, t.dest) ? t.route : null)

export default function RoutePreview({ t, status, onCalculate, match, onMatch }: Props) {
  const { origin, dest } = t
  const pool = currentPool(t)
  const route = directRoute(t)

  if (!pairKey(origin, dest) || !origin || !dest) {
    return (
      <div className="flex items-start gap-3 rounded-2xl bg-canvas p-4 text-[1rem] leading-snug text-ink-2">
        <MapPinOff aria-hidden className="mt-0.5 size-5 shrink-0" />
        <p className="m-0">A map and shared ride need located addresses for both places. You can still book this ride.</p>
      </div>
    )
  }
  if (pool?.status === 'matched') return <SharedRide t={t} pool={pool} origin={origin} dest={dest} />
  return (
    <div className="flex flex-col gap-4">
      {match === 'loading' && <Busy>Finding riders going your way…</Busy>}
      {match === 'error' && (
        <Problem title="Riders couldn't be matched." retry={onMatch}>You can still book. We allow {MAX_EXTRA_MIN} extra minutes in case your ride is shared.</Problem>
      )}
      {route ? (
        <>
          <MapBox><RouteMap origin={origin} dest={dest} route={route} /></MapBox>
          {pool ? <Alone pool={pool} /> : match !== 'loading' && <Allowance route={route} />}
          <RouteCredit />
        </>
      ) : status === 'loading' ? <Busy>Calculating journey estimate…</Busy>
        : status === 'error' ? <Problem title="The journey estimate couldn't be loaded." retry={onCalculate}>Check your connection and try again, or continue without it.</Problem>
        : (
          <div className="rounded-2xl bg-canvas p-4">
            <p className="m-0 mb-3 text-[1rem] leading-snug text-ink-2">See the route on a map with an estimated journey time.</p>
            <Button kind="secondary" onClick={onCalculate} icon={<RouteIcon aria-hidden className="size-5" />}>Show journey estimate</Button>
          </div>
        )}
    </div>
  )
}

/** The map, stops and credits behind one Show control; the journey time stays visible in its title so nothing essential is hidden. */
export function RouteDisclosure(props: Props) {
  const { t, status, match } = props
  const pool = currentPool(t)
  const route = directRoute(t)
  const summary = !pairKey(t.origin, t.dest)
    ? 'Not available for these addresses'
    : pool
      ? matchSummary(pool)
      : match === 'loading'
        ? 'Finding riders going your way…'
        : route
          ? `About ${journeyBreakdown(route.durationS).totalMin} min, including time for sharing`
          : status === 'loading'
            ? 'Calculating…'
            : status === 'error'
              ? "Couldn't load. Open to try again."
              : undefined
  return (
    <Disclosure title="Shared ride and route map" summary={summary}>
      <RoutePreview {...props} />
    </Disclosure>
  )
}

/** A matched ride: the van's real route through every stop, and the time it takes. */
function SharedRide({ t, pool, origin, dest }: { t: TripFields; pool: PoolPlan; origin: Place; dest: Place }) {
  const [route, setRoute] = useState<RouteEstimate | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [selected, setSelected] = useState<number | null>(null)
  useEffect(() => {
    let live = true
    setRoute(null)
    setFailed(false)
    setSelected(null)
    fetchRouteThrough(pool.stops.map((s) => [s.lon, s.lat])).then((r) => { if (live) setRoute(r) }, () => { if (live) setFailed(true) })
    return () => { live = false }
  }, [pool.key, attempt])

  const rows = pool.stops.map((s) => {
    const mine = s.who === 'you'
    const on = s.kind === 'pickup'
    return {
      mine, on, time: timeAt(t, s.at), area: s.area, lat: s.lat, lon: s.lon,
      title: mine ? (on ? 'You get on' : 'You get off') : `Rider ${s.who} gets ${on ? 'on' : 'off'}`,
    }
  })
  // Your own stops are the Start and End pins, so only the other riders' stops are numbered.
  const stops: MapStop[] = rows.filter((r) => !r.mine).map((r, i) => ({ n: i + 1, lat: r.lat, lon: r.lon, title: r.title, detail: `${r.time}, near ${r.area}` }))
  const tl = useMemo(() => (route ? buildTimeline(route.coords, pool.stops) : null), [route, pool.key])
  const pb = usePlayback(tl)
  const pos = tl && pb.state !== 'idle' ? positionAt(tl, pb.ms) : null
  const reached = pos?.reached ?? 0
  let n = -1
  return (
    <div className="flex flex-col gap-4">
      {route
        ? <MapBox><RouteMap origin={origin} dest={dest} route={route} stops={stops} selected={selected} onSelect={setSelected} van={pos && { lngLat: pos.lngLat, driven: pos.driven }} /></MapBox>
        : failed
          ? <Problem title="The van's route couldn't be drawn." retry={() => setAttempt((x) => x + 1)}>Your stops and times are still shown below.</Problem>
          : <Busy>Drawing the van's route…</Busy>}
      {tl && <Playback pool={pool} rows={rows} pb={pb} reached={reached} />}
      <Time min={pool.rideMin} with={`shared with ${count(pool.riders, 'rider')}`}>
        {pool.directMin} min driving + {pool.boardingMin} min getting on and off + {Math.max(0, pool.extraMin)} min for other riders
      </Time>
      <section aria-labelledby="van-stops-h" className="rounded-2xl border border-line bg-canvas/60 p-4">
        <h3 id="van-stops-h" className="m-0 mb-2 text-[1.0625rem] font-bold">Your van's stops</h3>
        <ol className="m-0 list-none space-y-2 p-0">
          {rows.map((r, j) => {
            const i = r.mine ? -1 : ++n
            const done = pb.state !== 'idle' && j < reached
            const now = pb.state !== 'idle' && j === reached - 1
            const text = (
              <span className="min-w-0 flex-1">
                <span className="block font-bold">{r.title}</span>
                <span className="block text-[0.9375rem] leading-snug break-words text-ink-2">{r.mine ? r.area : `Near ${r.area}`}</span>
              </span>
            )
            const time = <span className="shrink-0 font-bold tabular-nums">{r.time}</span>
            return (
              <li key={r.title} aria-current={now ? 'step' : undefined} className={cx('relative rounded-xl transition-opacity', done && !now && 'opacity-60', now && 'ring-4 ring-signal')}>
                {done && <span aria-label="Done" className="absolute -top-2 -left-2 z-10 grid size-6 place-items-center rounded-full bg-ink text-white"><Check aria-hidden className="size-4" /></span>}
                {r.mine ? (
                  <div className="flex min-h-14 w-full items-center gap-3 rounded-xl border border-tint-2 bg-tint px-3 py-2">
                    <span aria-hidden className="grid size-8 shrink-0 place-items-center"><span className={cx('size-4 rounded-full', r.on ? 'border-[3px] border-ink bg-white' : 'bg-brand ring-4 ring-tint-2')} /></span>
                    {text}{time}
                  </div>
                ) : (
                  <button
                    type="button"
                    aria-pressed={selected === i}
                    onClick={() => setSelected(i)}
                    className={cx('flex min-h-14 w-full items-center gap-3 rounded-xl border px-3 py-2 text-left', selected === i ? 'border-[#C98A12] bg-amber-soft' : 'border-line bg-white hover:bg-tint/50')}
                  >
                    <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-full border-2 border-white bg-signal font-extrabold text-ink shadow-sm">{i + 1}</span>
                    {text}{time}
                  </button>
                )}
              </li>
            )
          })}
        </ol>
      </section>
      <RouteCredit />
    </div>
  )
}

type Row = { mine: boolean; on: boolean; time: string; area: string; title: string }

/** "Play the ride": controls, what just happened, and who is in the van right now. */
function Playback({ pool, rows, pb, reached }: { pool: PoolPlan; rows: Row[]; pb: ReturnType<typeof usePlayback>; reached: number }) {
  // Who is on board after the stops reached so far, in boarding order.
  const aboard: string[] = []
  rows.slice(0, reached).forEach((r, j) => {
    const who = r.mine ? 'You' : pool.stops[j].who
    if (r.on) aboard.push(who)
    else if (aboard.includes(who)) aboard.splice(aboard.indexOf(who), 1)
  })
  const last = reached > 0 ? rows[reached - 1] : null
  const finished = pb.state === 'done'
  const saved = pool.separateMin - pool.driveMin
  const playing = pb.state === 'playing'
  return (
    <section aria-labelledby="playback-h" className="rounded-2xl border border-line bg-white p-4">
      <h3 id="playback-h" className="m-0 text-[1.0625rem] font-bold">Watch the shared ride</h3>
      {pb.state === 'idle' ? (
        <p className="mt-1 mb-3 text-[1rem] leading-snug text-ink-2">See one van pick up and drop off everyone on this ride, stop by stop.</p>
      ) : (
        <div className="mt-2 mb-3 flex flex-col gap-3">
          <p aria-live="polite" className="m-0 min-h-[3.25rem] text-[1.0625rem] leading-snug">
            {finished ? (
              <><span className="block font-bold">Ride complete</span><span className="block text-ink-2">One van carried you and {count(pool.riders, 'other rider')}.{saved > 0 && ` Separate vans would drive ${pool.separateMin} min; this van drove ${pool.driveMin} min.`}</span></>
            ) : last && (
              <><span className="block font-bold">Stop {reached} of {rows.length} · {last.time}</span><span className="block text-ink-2">{last.title}, {last.mine ? 'at ' + last.area : 'near ' + last.area}</span></>
            )}
          </p>
          <div>
            <p className="m-0 mb-1.5 text-[0.9375rem] font-bold text-ink-2">In the van now: {aboard.length ? count(aboard.length, 'rider') : 'empty'}</p>
            <ul aria-label="Riders in the van" className="m-0 flex min-h-9 list-none flex-wrap gap-2 p-0">
              {aboard.map((w) => (
                <li key={w} className={cx('inline-flex h-9 min-w-9 items-center justify-center rounded-full border-2 border-white px-2.5 font-extrabold shadow-sm', w === 'You' ? 'bg-brand text-white' : 'bg-signal text-ink')}>
                  {w === 'You' ? 'You' : <><span className="sr-only">Rider </span>{w}</>}
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {playing
          ? <Button kind="secondary" onClick={pb.pause} icon={<Pause aria-hidden className="size-5" />}>Pause</Button>
          : <Button onClick={pb.play} icon={<Play aria-hidden className="size-5" />}>{finished ? 'Play again' : pb.state === 'idle' ? 'Play the ride' : 'Resume'}</Button>}
        {!finished && <Button kind="secondary" onClick={pb.next} icon={<SkipForward aria-hidden className="size-5" />}>Next stop</Button>}
        {pb.state !== 'idle' && !finished && <Button kind="ghost" onClick={pb.restart} icon={<RotateCcw aria-hidden className="size-5" />}>Restart</Button>}
      </div>
    </section>
  )
}

function Alone({ pool }: { pool: PoolPlan }) {
  return <Time min={pool.rideMin} with="riding alone">{pool.directMin} min driving + {pool.boardingMin} min getting on and off</Time>
}

/** A ride without a match, such as one booked while offline. */
function Allowance({ route }: { route: RouteEstimate }) {
  const j = journeyBreakdown(route.durationS)
  return (
    <Time min={j.totalMin} with={`${miles(route.distanceM)} mi`}>
      {j.drivingMin} min driving + {j.stopMin} min in case you share the ride
    </Time>
  )
}

function Time({ min, with: extra, children }: { min: number; with: string; children: ReactNode }) {
  return (
    <div>
      <p className="m-0 text-[1.5rem] leading-tight font-extrabold text-ink">About {min} min <span className="font-semibold text-ink-2">· {extra}</span></p>
      <p className="mt-1 mb-0 text-[1rem] leading-snug text-ink-2">{children}</p>
    </div>
  )
}

const MapBox = ({ children }: { children: ReactNode }) => (
  <Suspense fallback={<div className="h-60 w-full rounded-2xl border border-line bg-canvas sm:h-72" />}>{children}</Suspense>
)

function Busy({ children }: { children: ReactNode }) {
  return (
    <div role="status" className="flex min-h-24 items-center gap-3 rounded-2xl bg-canvas p-4 text-[1.0625rem] text-ink-2">
      <Loader2 aria-hidden className="spin size-6 text-brand" /> {children}
    </div>
  )
}

function Problem({ title, retry, children }: { title: string; retry: () => void; children: ReactNode }) {
  return (
    <div role="alert" className="rounded-2xl border border-[#EBCB8B] bg-amber-soft p-4">
      <p className="m-0 font-bold text-amber-ink">{title}</p>
      <p className="mt-1 mb-3 text-[1rem] leading-snug text-amber-ink">{children}</p>
      <Button kind="secondary" onClick={retry} icon={<RotateCw aria-hidden className="size-5" />}>Try again</Button>
    </div>
  )
}

/** Routing and data credits (OSRM demo server and OpenStreetMap); basemap credits appear inside the map. */
export function RouteCredit() {
  const a = 'inline-flex min-h-8 items-center underline underline-offset-2 hover:text-ink'
  return (
    <p className="m-0 flex flex-wrap items-center gap-x-5 gap-y-1 text-[0.875rem] text-ink-2">
      <a className={a} href="https://project-osrm.org/" target="_blank" rel="noreferrer">Routing by OSRM</a>
      <a className={a} href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a>
      <a className={a} href="https://www.openstreetmap.org/fixthemap" target="_blank" rel="noreferrer">Report a map issue</a>
    </p>
  )
}
