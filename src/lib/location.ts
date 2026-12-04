import { useCallback, useEffect, useRef, useState } from 'react'
import type { Place } from './types'
import { inServiceArea } from './serviceArea.ts'

/** `ask`: the browser will ask the rider for permission. `off`: no permission, no signal, or outside the NYC area. */
type LocationStatus = 'checking' | 'ask' | 'waiting' | 'on' | 'off'

/**
 * The rider's current location, used only to list nearby places first. It is kept in memory and never saved.
 * Riders who already allowed it are located right away; otherwise the browser asks only when `request` is called.
 */
export function useMyLocation() {
  const [here, setHere] = useState<Place | null>(null)
  const [status, setStatus] = useState<LocationStatus>('checking')
  const started = useRef(false)
  const mounted = useRef(true)

  const request = useCallback(() => {
    if (started.current) return
    started.current = true
    if (!navigator.geolocation) return setStatus('off')
    setStatus('waiting')
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        if (!mounted.current) return
        const at: Place = { label: 'My location', lat: coords.latitude, lon: coords.longitude, located: true }
        const ok = inServiceArea(at)
        setHere(ok ? at : null)
        setStatus(ok ? 'on' : 'off')
      },
      () => { if (mounted.current) setStatus('off') },
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 5 * 60_000 },
    )
  }, [])

  useEffect(() => {
    mounted.current = true
    const check = async () => {
      if (!navigator.geolocation) return 'denied'
      try { return (await navigator.permissions.query({ name: 'geolocation' })).state } catch { return 'prompt' }
    }
    check().then((state) => {
      if (!mounted.current || started.current) return
      if (state === 'granted') request()
      else setStatus(state === 'denied' ? 'off' : 'ask')
    })
    return () => { mounted.current = false }
  }, [request])

  return { here, status, request }
}
