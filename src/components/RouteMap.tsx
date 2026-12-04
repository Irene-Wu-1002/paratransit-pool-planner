import { useEffect, useRef, useState } from 'react'
import { Map as MLMap, Marker, Popup, NavigationControl, LngLatBounds, setWorkerUrl } from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import 'maplibre-gl/dist/maplibre-gl.css'
import { Loader2, MapPinOff, RotateCw } from 'lucide-react'
import type { Place, RouteEstimate } from '../lib/types'
import { minutes, miles } from '../lib/routing'
import { Button, cx } from './ui'

setWorkerUrl(workerUrl)

const STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty'
const LOAD_TIMEOUT_MS = 20000
// Extra room on the right for zoom buttons and at the bottom for the attribution line.
const PADDING = { top: 40, right: 64, bottom: 56, left: 40 }

/** Another rider's stop. `detail` gives the time and area, never an address. */
export interface MapStop { n: number; lat: number; lon: number; title: string; detail: string }

type MapStatus = 'loading' | 'ready' | 'error'

/**
 * Endpoint marker: a focusable button whose popup text is set via textContent (never HTML).
 * Google's terms don't allow its place names and addresses on a non-Google map, so those show only Pickup/Drop-off.
 */
function pinElement(kind: 'start' | 'end', p: Place) {
  const label = kind === 'start' ? 'Start' : 'End'
  const fromGoogle = p.providerId?.startsWith('google:')
  const where = fromGoogle ? (kind === 'start' ? 'Pickup' : 'Drop-off') : p.name ? `${p.name}, ${p.label}` : p.label
  const btn = document.createElement('button')
  btn.type = 'button'
  btn.className = `rp-pin rp-pin-${kind}`
  btn.textContent = label
  btn.setAttribute('aria-label', `${label}: ${where}`)
  const pop = document.createElement('div')
  const strong = document.createElement('strong')
  strong.textContent = label
  const addr = document.createElement('div')
  addr.textContent = where
  pop.append(strong, addr)
  return { btn, pop }
}

/**
 * OpenFreeMap vector basemap (MapLibre GL) with the real OSRM route geometry.
 * The map stays hidden until the style and tiles have loaded; any failure shows "Map unavailable" with a manual Retry.
 */
/**
 * Another rider's stop: a small anchor dot fixed at the TRUE coordinate, plus a numbered callout that layout may
 * offset in screen pixels (joined to the dot by a thin leader line). Text is set via textContent.
 */
function stopElements(s: MapStop) {
  const dot = document.createElement('div')
  dot.className = 'rp-stop-dot'
  dot.setAttribute('aria-hidden', 'true')
  const wrap = document.createElement('div')
  wrap.className = 'rp-stop-wrap'
  const leader = document.createElement('span')
  leader.className = 'rp-leader'
  leader.setAttribute('aria-hidden', 'true')
  const btn = document.createElement('button')
  btn.type = 'button'
  btn.className = 'rp-stop'
  btn.textContent = String(s.n)
  btn.setAttribute('aria-label', `Stop ${s.n}: ${s.title}, ${s.detail}`)
  wrap.append(leader, btn)
  const pop = document.createElement('div')
  const strong = document.createElement('strong')
  strong.textContent = s.title
  const street = document.createElement('div')
  street.textContent = s.detail
  pop.append(strong, street)
  return { dot, wrap, btn, leader, pop }
}

const LABEL = 28
const DIRS = [[1, -1], [-1, -1], [1, 1], [-1, 1], [0, -1], [1, 0], [0, 1], [-1, 0]].map(([x, y]) => { const l = Math.hypot(x, y); return [x / l, y / l] })
const RADII = [34, 46, 60, 76]
type Box = { x1: number; y1: number; x2: number; y2: number }
const boxAt = (cx: number, cy: number, w: number, h: number): Box => ({ x1: cx - w / 2, y1: cy - h / 2, x2: cx + w / 2, y2: cy + h / 2 })
const overlap = (a: Box, b: Box) => Math.max(0, Math.min(a.x2, b.x2) - Math.max(a.x1, b.x1)) * Math.max(0, Math.min(a.y2, b.y2) - Math.max(a.y1, b.y1))

interface StopItem { lngLat: [number, number]; label: Marker; leader: HTMLElement }

/**
 * Screen-space label placement: each callout stays at its true point when free, otherwise moves to the nearest
 * candidate offset that avoids Start/End, other stops, map controls, attribution and the map edge.
 * Only pixel offsets change; geographic coordinates never do.
 */
function layoutCallouts(m: MLMap, items: StopItem[], endpoints: { el: HTMLElement; lngLat: [number, number] }[]) {
  const c = m.getContainer()
  const W = c.clientWidth
  const H = c.clientHeight
  const cr = c.getBoundingClientRect()
  const obstacles: Box[] = []
  for (const ep of endpoints) {
    const p = m.project(ep.lngLat)
    obstacles.push(boxAt(p.x, p.y, ep.el.offsetWidth + 6, ep.el.offsetHeight + 6))
  }
  c.querySelectorAll<HTMLElement>('.maplibregl-ctrl-top-right .maplibregl-ctrl, .maplibregl-ctrl-bottom-right .maplibregl-ctrl, .maplibregl-ctrl-bottom-left .maplibregl-ctrl').forEach((el) => {
    const b = el.getBoundingClientRect()
    if (b.width && b.height) obstacles.push({ x1: b.left - cr.left - 2, y1: b.top - cr.top - 2, x2: b.right - cr.left + 2, y2: b.bottom - cr.top + 2 })
  })
  const pts = items.map((it) => m.project(it.lngLat))
  const dots = pts.map((p) => boxAt(p.x, p.y, 12, 12))
  const placed: Box[] = []
  items.forEach((it, i) => {
    const p = pts[i]
    let best: [number, number] = [0, 0]
    let bestScore = Infinity
    for (const [dx, dy] of [[0, 0], ...RADII.flatMap((rad) => DIRS.map(([ux, uy]) => [ux * rad, uy * rad]))]) {
      const b = boxAt(p.x + dx, p.y + dy, LABEL + 4, LABEL + 4)
      const outside = b.x1 < 2 || b.y1 < 2 || b.x2 > W - 2 || b.y2 > H - 2 ? 1e6 : 0
      let hit = 0
      for (const o of obstacles) hit += overlap(b, o)
      for (const o of placed) hit += overlap(b, o)
      dots.forEach((d, j) => { if (j !== i) hit += overlap(b, d) })
      const score = outside + hit * 10 + Math.hypot(dx, dy) * 0.01
      if (score < bestScore) { bestScore = score; best = [dx, dy] }
      if (!outside && hit === 0) break // candidates are ordered nearest-first
    }
    const [dx, dy] = best
    it.label.setOffset(best)
    placed.push(boxAt(p.x + dx, p.y + dy, LABEL + 4, LABEL + 4))
    const len = Math.hypot(dx, dy)
    it.leader.style.display = len > 0 ? 'block' : 'none'
    it.leader.style.width = `${len}px`
    it.leader.style.transform = `rotate(${Math.atan2(-dy, -dx)}rad)`
  })
}

/** The van during ride playback: where it is ([lon, lat]) and the part of the route already driven. */
export interface MapVan { lngLat: [number, number]; driven: [number, number][] }

/** Top-down van icon. Static markup only; nothing from the trip goes into it. */
function vanElement() {
  const el = document.createElement('div')
  el.className = 'rp-van'
  el.setAttribute('aria-hidden', 'true')
  el.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h11l4 4h2a1 1 0 0 1 1 1v5h-2"/><path d="M3 6v10h2"/><path d="M9 16h6"/><circle cx="7" cy="17" r="2"/><circle cx="17" cy="17" r="2"/><path d="M14 6v4h4"/></svg>'
  return el
}

export default function RouteMap({ origin, dest, route, stops = [], selected = null, onSelect, van = null }: {
  origin: Place
  dest: Place
  route: RouteEstimate
  stops?: MapStop[]
  selected?: number | null
  onSelect?: (i: number) => void
  van?: MapVan | null
}) {
  const el = useRef<HTMLDivElement>(null)
  const mapRef = useRef<MLMap | null>(null)
  const stopMarkers = useRef<Marker[]>([])
  const endpointsRef = useRef<{ el: HTMLElement; lngLat: [number, number] }[]>([])
  const onSelectRef = useRef(onSelect)
  onSelectRef.current = onSelect
  const stopsSig = stops.map((s) => `${s.n}:${s.lat},${s.lon}`).join('|')
  const [status, setStatus] = useState<MapStatus>('loading')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const container = el.current
    if (!container || origin.lat == null || origin.lon == null || dest.lat == null || dest.lon == null) return
    setStatus('loading')
    let map: MLMap | null = null
    let done = false
    let ro: ResizeObserver | null = null
    const fail = () => {
      if (done) return
      done = true
      setStatus('error')
      cleanup()
    }
    const cleanup = () => {
      clearTimeout(timer)
      ro?.disconnect()
      ro = null
      if (map) {
        map.getCanvas().removeEventListener('webglcontextlost', fail)
        mapRef.current = null
        endpointsRef.current = []
        map.remove() // removes all map listeners, markers, popups and the WebGL context
        map = null
      }
    }
    const timer = setTimeout(fail, LOAD_TIMEOUT_MS)

    // GeoJSON order is [longitude, latitude]; stored route coords are [latitude, longitude].
    const line = route.coords.map(([lat, lon]) => [lon, lat] as [number, number])
    const bounds = new LngLatBounds([origin.lon, origin.lat], [origin.lon, origin.lat])
    bounds.extend([dest.lon, dest.lat])
    for (const c of line) bounds.extend(c)

    try {
      const touch = window.matchMedia('(pointer: coarse)').matches
      map = new MLMap({
        container,
        style: STYLE_URL,
        bounds,
        fitBoundsOptions: { padding: PADDING },
        attributionControl: { compact: false },
        scrollZoom: false,
        dragPan: !touch,
        dragRotate: false,
        pitchWithRotate: false,
        touchPitch: false,
        maxZoom: 18,
      })
    } catch {
      // WebGL unavailable or blocked
      fail()
      return cleanup
    }
    const m = map
    mapRef.current = m
    m.touchZoomRotate.disableRotation()
    m.keyboard.disableRotation()
    m.addControl(new NavigationControl({ showCompass: false }), 'top-right')
    m.getCanvas().addEventListener('webglcontextlost', fail)
    m.getCanvas().setAttribute('aria-label', 'Route map. Use arrow keys to pan and plus or minus to zoom.')

    // Style, sprite, glyph or tile failures (including blocked/403 responses) hide the map instead of showing broken tiles.
    m.on('error', fail)
    m.on('load', () => {
      if (done) return
      m.addSource('route', { type: 'geojson', data: { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: line } } })
      m.addLayer({ id: 'route-casing', type: 'line', source: 'route', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#ffffff', 'line-width': 9 } })
      m.addLayer({ id: 'route-line', type: 'line', source: 'route', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#0039A6', 'line-width': 5.5 } })
      // Ride playback greys out the part of the route the van has already driven.
      m.addSource('driven', { type: 'geojson', data: { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [] } } })
      m.addLayer({ id: 'driven-line', type: 'line', source: 'driven', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#8A929C', 'line-width': 5.5 } })
      for (const [kind, p] of [['start', origin], ['end', dest]] as const) {
        const { btn, pop } = pinElement(kind, p)
        endpointsRef.current.push({ el: btn, lngLat: [p.lon!, p.lat!] })
        new Marker({ element: btn, anchor: 'center' })
          .setLngLat([p.lon!, p.lat!])
          .setPopup(new Popup({ offset: 18, closeButton: true, maxWidth: '15rem' }).setDOMContent(pop))
          .addTo(m)
      }
      m.fitBounds(bounds, { padding: PADDING, duration: 0 })
    })
    // Reveal only once the basemap tiles for the view have actually rendered.
    m.once('idle', () => {
      if (done) return
      clearTimeout(timer)
      setStatus('ready')
    })
    // Keep the whole route framed when the container size settles, until the rider pans or zooms.
    let userMoved = false
    m.on('movestart', (e) => { if ((e as { originalEvent?: Event }).originalEvent) userMoved = true })
    ro = new ResizeObserver(() => {
      if (!map) return
      map.resize()
      if (!userMoved) map.fitBounds(bounds, { padding: PADDING, duration: 0 })
    })
    ro.observe(container)
    return () => { done = true; cleanup() }
  }, [origin.lat, origin.lon, dest.lat, dest.lon, route.key, attempt])

  // Other riders' stop markers: replaced whenever the stop set changes, removed on unmount or map failure.
  useEffect(() => {
    const m = mapRef.current
    if (status !== 'ready' || !m) return
    const els = stops.map((s) => stopElements(s))
    // Anchor dots first so every numbered callout stacks above every dot.
    const dots = stops.map((s, i) => new Marker({ element: els[i].dot, anchor: 'center' }).setLngLat([s.lon, s.lat]).addTo(m))
    const items: StopItem[] = stops.map((s, i) => {
      els[i].btn.addEventListener('click', () => onSelectRef.current?.(i))
      const label = new Marker({ element: els[i].wrap, anchor: 'center' })
        .setLngLat([s.lon, s.lat])
        .setPopup(new Popup({ offset: 12, closeButton: true, maxWidth: '15rem' }).setDOMContent(els[i].pop))
        .addTo(m)
      return { lngLat: [s.lon, s.lat], label, leader: els[i].leader }
    })
    stopMarkers.current = items.map((x) => x.label)
    let raf = 0
    const layout = () => { raf = 0; if (mapRef.current === m) layoutCallouts(m, items, endpointsRef.current) }
    const schedule = () => { if (!raf) raf = requestAnimationFrame(layout) }
    layout()
    m.on('move', schedule)
    m.on('resize', schedule)
    return () => {
      cancelAnimationFrame(raf)
      try { m.off('move', schedule); m.off('resize', schedule) } catch { /* map already removed */ }
      for (const mk of [...items.map((x) => x.label), ...dots]) { try { mk.remove() } catch { /* map already removed */ } }
      stopMarkers.current = []
    }
  }, [status, stopsSig])

  // Selecting a row highlights its marker and opens its popup.
  useEffect(() => {
    if (status !== 'ready') return
    stopMarkers.current.forEach((mk, i) => {
      const on = i === selected
      mk.getElement().classList.toggle('is-selected', on)
      const open = mk.getPopup()?.isOpen()
      if (on && !open) mk.togglePopup()
      if (!on && open) mk.togglePopup()
    })
  }, [selected, status, stopsSig])

  // Ride playback: one van marker, moved rather than recreated on every frame.
  const vanMarker = useRef<Marker | null>(null)
  useEffect(() => {
    const m = mapRef.current
    if (status !== 'ready' || !m) return
    const src = m.getSource('driven') as { setData?: (d: unknown) => void } | undefined
    src?.setData?.({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: van && van.driven.length > 1 ? van.driven : [] } })
    if (!van) { vanMarker.current?.remove(); vanMarker.current = null; return }
    if (!vanMarker.current) vanMarker.current = new Marker({ element: vanElement(), anchor: 'center' }).setLngLat(van.lngLat).addTo(m)
    else vanMarker.current.setLngLat(van.lngLat)
  }, [status, van])
  useEffect(() => () => { vanMarker.current?.remove(); vanMarker.current = null }, [status])

  const places = `from ${origin.name ?? origin.label} to ${dest.name ?? dest.label}`
  const desc = stops.length
    ? `Map of the shared van's route. Your ride goes ${places}. ${stops.length} stops for other riders are marked.`
    : `Map showing the driving route ${places}. Estimated drive ${minutes(route.durationS)} minutes, ${miles(route.distanceM)} miles.`
  return (
    <figure className="m-0">
      <div className="relative h-60 w-full overflow-hidden rounded-2xl border border-line bg-canvas sm:h-72">
        <div ref={el} role="region" aria-label={desc} aria-busy={status === 'loading'} aria-hidden={status === 'error' || undefined} className={cx('absolute inset-0', status !== 'ready' && 'invisible')} />
        {status === 'loading' && (
          <div role="status" className="absolute inset-0 grid place-items-center text-[1rem] text-ink-2">
            <span className="inline-flex items-center gap-2"><Loader2 aria-hidden className="spin size-5 text-brand" /> Loading map…</span>
          </div>
        )}
        {status === 'error' && (
          <div role="alert" className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-4 text-center">
            <span className="inline-flex items-center gap-2 font-bold text-ink"><MapPinOff aria-hidden className="size-5 text-ink-2" /> Map unavailable</span>
            <p className="m-0 max-w-xs text-[0.9375rem] leading-snug text-ink-2">Your route estimate and addresses are still shown.</p>
            <Button kind="secondary" className="min-h-12" onClick={() => setAttempt((n) => n + 1)} icon={<RotateCw aria-hidden className="size-5" />}>Retry map</Button>
          </div>
        )}
      </div>
      <figcaption className="sr-only">{desc}</figcaption>
    </figure>
  )
}
