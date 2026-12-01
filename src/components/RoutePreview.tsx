import { useEffect, useMemo, useRef, useState } from 'react'
import { Loader2, RotateCw, Route as RouteIcon, MapPinOff } from 'lucide-react'
import type { Place, RouteEstimate } from '../lib/types'
import { enrichRoute, miles, pairKey } from '../lib/routing'
import { journeyBreakdown, pickSharedStops, type SharedStop } from '../lib/sharedStops'
import { lazy, Suspense } from 'react'
import { Button, Disclosure, cx } from './ui'

const RouteMap = lazy(() => import('./RouteMap'))

export type RouteStatus = 'idle' | 'loading' | 'error'
type StopsState = 'idle' | 'loading' | 'error'

// Routes whose step lookup failed this session: no automatic repeat until the rider taps Try again.
const failedEnrich = new Set<string>()

/** Estimated shared stops for a route; adds step data to older saved routes with one de-duplicated request. */
function useSharedStops(route: RouteEstimate | null, onRouteUpdate?: (r: RouteEstimate) => void) {
  const [state, setState] = useState<StopsState>('idle')
  const [attempt, setAttempt] = useState(0)
  const cb = useRef(onRouteUpdate)
  cb.current = onRouteUpdate
  const key = route?.key
  const hasSteps = !!route?.steps
  useEffect(() => {
    if (!route || route.steps) { setState('idle'); return }
    if (attempt === 0 && failedEnrich.has(route.key)) { setState('error'); return }
    let live = true
    setState('loading')
    enrichRoute(route)
      .then((r) => { if (!live) return; failedEnrich.delete(r.key); cb.current?.(r); setState('idle') })
      .catch(() => { if (!live) return; failedEnrich.add(route.key); setState('error') })
    return () => { live = false } // ignore responses for a route that has since changed
  }, [key, hasSteps, attempt])
  const stops = useMemo(() => (route?.steps ? pickSharedStops(route) : []), [key, route?.steps])
  return { stops, state: hasSteps ? 'idle' : state, retry: () => { if (key) failedEnrich.delete(key); setAttempt((n) => n + 1) } }
}

export default function RoutePreview({ origin, dest, route, status, onCalculate, onRouteUpdate }: {
  origin: Place | null
  dest: Place | null
  route: RouteEstimate | null
  status: RouteStatus
  onCalculate: () => void
  /** Persists step data added to an older route. Callers must ignore it if their route key has changed. */
  onRouteUpdate?: (r: RouteEstimate) => void
}) {
  const key = pairKey(origin, dest)
  const valid = route && key && route.key === key ? route : null
  const { stops, state, retry } = useSharedStops(valid, onRouteUpdate)
  const [selected, setSelected] = useState<number | null>(null)
  useEffect(() => setSelected(null), [valid?.key, stops.length])

  if (!key) {
    return (
      <div className="flex items-start gap-3 rounded-2xl bg-canvas p-4 text-[1rem] leading-snug text-ink-2">
        <MapPinOff aria-hidden className="mt-0.5 size-5 shrink-0" />
        <p className="m-0">A map and journey estimate need located addresses for both places. You can still book this ride.</p>
      </div>
    )
  }
  if (valid && origin && dest) {
    return (
      <div className="space-y-4">
        <Suspense fallback={<div className="h-60 w-full rounded-2xl border border-line bg-canvas sm:h-72" />}>
          <RouteMap origin={origin} dest={dest} route={valid} stops={stops} selected={selected} onSelect={setSelected} />
        </Suspense>
        <JourneyEstimate route={valid} />
        <SharedStopsList stops={stops} state={state} selected={selected} onSelect={setSelected} onRetry={retry} />
        <p className="m-0 text-[1rem] leading-snug text-ink-2">
          Shared stops shown here are estimates. Your transport provider sets the actual stops and their order. Traffic may add time.
        </p>
        <RouteCredit />
      </div>
    )
  }
  if (status === 'loading') {
    return (
      <div role="status" className="flex min-h-24 items-center gap-3 rounded-2xl bg-canvas p-4 text-[1.0625rem] text-ink-2">
        <Loader2 aria-hidden className="spin size-6 text-teal" /> Calculating journey estimate…
      </div>
    )
  }
  if (status === 'error') {
    return (
      <div role="alert" className="rounded-2xl border border-[#EBCB8B] bg-amber-soft p-4">
        <p className="m-0 font-bold text-amber-ink">The journey estimate couldn't be loaded.</p>
        <p className="mt-1 mb-3 text-[1rem] leading-snug text-amber-ink">Check your connection and try again, or continue without it.</p>
        <Button kind="secondary" onClick={onCalculate} icon={<RotateCw aria-hidden className="size-5" />}>Try again</Button>
      </div>
    )
  }
  return (
    <div className="rounded-2xl bg-canvas p-4">
      <p className="m-0 mb-3 text-[1rem] leading-snug text-ink-2">See the route on a map with an estimated journey time.</p>
      <Button kind="secondary" onClick={onCalculate} icon={<RouteIcon aria-hidden className="size-5" />}>Show journey estimate</Button>
    </div>
  )
}

type PreviewProps = Parameters<typeof RoutePreview>[0]

/** The map, stops and credits behind one Show control; the journey time stays visible in its title so nothing essential is hidden. */
export function RouteDisclosure(props: PreviewProps) {
  const key = pairKey(props.origin, props.dest)
  const valid = props.route && key && props.route.key === key ? props.route : null
  const summary = !key
    ? 'Not available for these addresses'
    : valid
      ? `About ${journeyBreakdown(valid.durationS).totalMin} min, including shared stops`
      : props.status === 'loading'
        ? 'Calculating…'
        : props.status === 'error'
          ? "Couldn't load. Open to try again."
          : undefined
  return (
    <Disclosure title="Route map and journey time" summary={summary}>
      <RoutePreview {...props} />
    </Disclosure>
  )
}

function JourneyEstimate({ route }: { route: RouteEstimate }) {
  const j = journeyBreakdown(route.durationS)
  return (
    <div>
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <p className="m-0 text-[1rem] font-bold text-ink-2">Estimated journey</p>
        <p className="m-0 text-[1.5rem] leading-tight font-extrabold text-ink">
          About {j.totalMin} min <span className="font-semibold text-ink-2">·</span> {miles(route.distanceM)} mi
        </p>
      </div>
      <p className="mt-1 mb-0 text-[1rem] leading-snug text-ink-2">
        {j.drivingMin} min direct driving + about {j.stopMin} min for shared detours, pickups and drop-offs
      </p>
      <p className="mt-1 mb-0 text-[0.9375rem] leading-snug text-ink-2">The extra time is for the whole trip. Actual travel time and distance may vary.</p>
    </div>
  )
}

function SharedStopsList({ stops, state, selected, onSelect, onRetry }: {
  stops: SharedStop[]
  state: StopsState
  selected: number | null
  onSelect: (i: number) => void
  onRetry: () => void
}) {
  return (
    <section aria-labelledby="shared-stops-h" className="rounded-2xl border border-line bg-canvas/60 p-4">
      <h3 id="shared-stops-h" className="m-0 mb-2 text-[1.0625rem] font-bold">Estimated shared stops</h3>
      {state === 'loading' && (
        <p role="status" className="m-0 flex items-center gap-2 text-[1rem] text-ink-2"><Loader2 aria-hidden className="spin size-5 text-teal" /> Finding estimated shared stops…</p>
      )}
      {state === 'error' && (
        <div role="alert">
          <p className="mt-0 mb-2 text-[1rem] leading-snug text-ink-2">Shared stop estimates couldn't be loaded. Your journey estimate is still shown.</p>
          <Button kind="secondary" className="min-h-12" onClick={onRetry} icon={<RotateCw aria-hidden className="size-5" />}>Try again</Button>
        </div>
      )}
      {state === 'idle' && stops.length === 0 && <p className="m-0 text-[1rem] text-ink-2">None estimated for this route.</p>}
      {state === 'idle' && stops.length > 0 && (
        <ol className="m-0 list-none space-y-2 p-0">
          {stops.map((s, i) => (
            <li key={s.n}>
              <button
                type="button"
                aria-pressed={selected === i}
                onClick={() => onSelect(i)}
                className={cx('flex min-h-14 w-full items-center gap-3 rounded-xl border px-3 py-2 text-left', selected === i ? 'border-[#C98A12] bg-amber-soft' : 'border-line bg-white hover:bg-mint/50')}
              >
                <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-full border-2 border-white bg-[#F4B544] font-extrabold text-ink shadow-sm">{s.n}</span>
                <span className="min-w-0 flex-1">
                  <span className="block font-bold">Shared stop {s.n}</span>
                  <span className="block text-[0.9375rem] leading-snug break-words text-ink-2">On {s.street} · about {miles(s.atM)} mi into the trip</span>
                </span>
              </button>
            </li>
          ))}
        </ol>
      )}
    </section>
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
