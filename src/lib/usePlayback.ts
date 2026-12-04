import { useEffect, useRef, useState } from 'react'
import type { Timeline } from './playback'

export type PlayState = 'idle' | 'playing' | 'paused' | 'done'

/** Runs a ride timeline with play, pause, restart and "next stop" (for a presenter who wants to talk at each stop). */
export function usePlayback(tl: Timeline | null) {
  const [state, setState] = useState<PlayState>('idle')
  const [ms, setMs] = useState(0)
  const msRef = useRef(0)
  /** When set, playback pauses on reaching this playback time. */
  const stopAt = useRef<number | null>(null)

  const set = (v: number) => { msRef.current = v; setMs(v) }

  // A new route starts over.
  useEffect(() => { setState('idle'); set(0); stopAt.current = null }, [tl])

  useEffect(() => {
    if (state !== 'playing' || !tl) return
    let raf = 0
    let last = performance.now()
    const tick = (now: number) => {
      const next = Math.min(tl.total, msRef.current + (now - last))
      last = now
      const hold = stopAt.current
      if (hold != null && next >= hold) {
        set(hold)
        stopAt.current = null
        setState(hold >= tl.total ? 'done' : 'paused')
        return
      }
      set(next)
      if (next >= tl.total) { setState('done'); return }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [state, tl])

  return {
    state,
    ms,
    play: () => {
      if (!tl) return
      stopAt.current = null
      if (state === 'done') set(0)
      setState('playing')
    },
    pause: () => { stopAt.current = null; setState('paused') },
    restart: () => { stopAt.current = null; set(0); setState('paused') },
    /** Drive on to the next stop and wait there. */
    next: () => {
      if (!tl) return
      const from = state === 'done' ? 0 : msRef.current
      if (state === 'done') set(0)
      const k = tl.arrive.findIndex((a) => a > from + 1)
      // Hold once the van has finished boarding at the next stop, or at the very end.
      stopAt.current = k < 0 ? tl.total : Math.min(tl.total, tl.arrive[k] + 1)
      setState('playing')
    },
  }
}
