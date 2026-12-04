import { useEffect, useMemo, useState } from 'react'
import type { Draft, PoolPlan, Trip } from './types'
import { matchPool, poolKey, poolPoints, type Matrix } from './pool'
import { fetchMatrix, fetchRouteSteps, pairKey } from './routing'
import { routeRiders, type RouteRider } from './routeRiders'
import { SAMPLE_RIDERS } from './sampleRiders'
import { soonestPickup } from './pickup'

/** `idle`: not enough details to match yet. */
export type MatchState = 'idle' | 'loading' | 'ready' | 'error'

/** Riders along the trip's own route. Without the route's streets there are none, and only sample riders are checked. */
const ridersAlong = (t: Draft | Trip, pair: string) =>
  fetchRouteSteps(t.origin!, t.dest!).then((steps) => routeRiders(pair, steps), (): RouteRider[] => [])

/**
 * Matches a ride with sample riders, or riders along its route. Travel times load once both addresses are known, so
 * changing the time or needs matches again right away. A `saved` match for the same trip details is kept, so a booked
 * pickup doesn't move.
 */
export function usePool(t: Draft | Trip | null | undefined, saved?: PoolPlan | null) {
  const pair = t ? pairKey(t.origin, t.dest) : null
  const key = t ? poolKey(t) : null
  const kept = saved && saved.key === key ? saved : null
  const [loaded, setLoaded] = useState<{ pair: string; matrix: Matrix; along: RouteRider[] } | null>(null)
  const [failed, setFailed] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!t || !pair || kept || loaded?.pair === pair) return
    let live = true
    setFailed(null)
    ridersAlong(t, pair)
      .then((along) => fetchMatrix(poolPoints(t, SAMPLE_RIDERS, along)).then((matrix) => ({ pair, matrix, along })))
      .then(
        (x) => { if (live) setLoaded(x) },
        () => { if (live) setFailed(pair) },
      )
    return () => { live = false }
  }, [pair, !!kept, attempt])

  const ready = loaded && loaded.pair === pair ? loaded : null
  const match = (soonest: string) => kept ?? (t && ready ? matchPool(t, ready.matrix, soonest, SAMPLE_RIDERS, ready.along) : null)
  const soonest = soonestPickup()
  const pool = useMemo(() => match(soonest), [kept, ready, key, soonest])
  const state: MatchState = pool ? 'ready' : !key ? 'idle' : failed === pair ? 'error' : ready ? 'error' : 'loading'
  return {
    pool, state,
    retry: () => setAttempt((n) => n + 1),
    /** The match as of this moment, for saving: the soonest pickup may have moved since the last render. */
    latest: () => match(soonestPickup()),
  }
}
