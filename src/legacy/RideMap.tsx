import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { M, RI, QB, RIB, ROUTE, proj, routeLen, toPickupPx, STOP_PX, trackPoint, type LatLon, type Derived, type Rider, type Signal, type Phase, RIDERS } from './ride'
import { VEHICLE } from './data'

export const LEVEL_COLOR = { light: '#1E9E57', moderate: '#E39A0B', heavy: '#D2372C', unknown: '#8A94A3' } as const
const LAMP: Record<Phase, string> = { red: '#FF4B3E', amber: '#FFB21A', green: '#2BD46A' }

// Vector basemap drawn in Web-Mercator pixels (zoom 16) from approximate WGS84 geometry.
// One coordinate system for land, streets, route and vehicle keeps everything registered.
const O = proj([40.776, -73.976])
const W = (ll: LatLon): [number, number] => { const p = proj(ll); return [p[0] - O[0], p[1] - O[1]] }
const pxPath = (pts: [number, number][]) => pts.map((p, i) => `${i ? 'L' : 'M'}${(p[0] - O[0]).toFixed(1)} ${(p[1] - O[1]).toFixed(1)}`).join('')
const path = (pts: LatLon[], close = false) => pts.map((p, i) => `${i ? 'L' : 'M'}${W(p).map((v) => v.toFixed(1)).join(' ')}`).join('') + (close ? 'Z' : '')
const range = (a: number, b: number, step: number) => { const r: number[] = []; for (let x = a; x <= b + 1e-9; x += step) r.push(+x.toFixed(6)); return r }

const SHORE = -0.65
const manhattan = path([...range(30, 96, 1).map((n) => M(n, SHORE)), M(96, 14), M(30, 14)], true)
const RI_N = 40.7722, RI_S = 40.7505
const island = path([RI(RI_S - 0.0004), ...range(RI_S, RI_N, 0.0012).map((l) => RI(l, 0.0011)), RI(RI_N + 0.0004), ...range(RI_S, RI_N, 0.0012).reverse().map((l) => RI(l, -0.0011))], true)
const queens = path([...range(40.7505, 40.778, 0.001).reverse().map((l) => RI(l, 0.0042)), [40.748, -73.9555], [40.743, -73.959], [40.743, -73.915], [40.778, -73.915]], true)
const quad = (n0: number, n1: number, a0: number, a1: number) => path([M(n0, a0), M(n0, a1), M(n1, a1), M(n1, a0)], true)
const AVES: [number, string, number][] = [[0, 'York Ave', 1], [1, '1st Ave', 2], [2, '2nd Ave', 2], [3, '3rd Ave', 2], [4, 'Lexington Ave', 1], [5, 'Park Ave', 1], [6, 'Madison Ave', 1]]
const MAJOR = new Set([57, 59, 60, 65, 66, 72, 79, 86])

// City blocks: split into lots with a little tonal variation to read as built fabric.
const blocks: { d: string; f: string }[] = []
const AV_EDGES = [-0.45, 0, 1, 2, 3, 4, 5, 5.9]
for (let n = 32; n < 95; n++) for (let i = 0; i < AV_EDGES.length - 1; i++) {
  const a0 = AV_EDGES[i] + 0.09, a1 = AV_EDGES[i + 1] - 0.09
  const mid = (a0 + a1) / 2
  const hosp = n >= 68 && n < 71 && i === 0
  ;[[a0, mid - 0.02], [mid + 0.02, a1]].forEach(([x0, x1], k) => blocks.push({ d: quad(n + 0.16, n + 0.84, x0, x1), f: hosp ? '#F3DEDF' : (n * 7 + i * 3 + k) % 5 === 0 ? '#DCD8CF' : '#E5E1D8' }))
}
const qBlocks: string[] = []
for (let l = 40.7445; l < 40.776; l += 0.0016) for (const [o0, o1] of [[0.0064, 0.0098], [0.0112, 0.0150], [0.0164, 0.0205]]) {
  const p = (lat: number, off: number): LatLon => { const b = RI(lat, off); return [b[0] - (off - 0.0042) * 0.6, b[1]] }
  qBlocks.push(path([p(l + 0.0002, o0), p(l + 0.0002, o1), p(l + 0.0013, o1), p(l + 0.0013, o0)], true))
}
const qPt = (lat: number, off: number): LatLon => { const b = RI(lat, off); return [b[0] - (off - 0.0042) * 0.6, b[1]] }
const parks = [
  quad(59.8, 96, 5.95, 14), quad(76.2, 77.8, -0.5, -0.08), quad(67.1, 67.9, 1.1, 1.9), quad(60.1, 60.9, -0.5, -0.06),
  path([RI(RI_S - 0.0004), RI(RI_S, 0.0011), RI(40.7535, 0.0011), RI(40.7535, -0.0011), RI(RI_S, -0.0011)], true),
  path([RI(40.7703, 0.0011), RI(RI_N, 0.0011), RI(RI_N + 0.0004), RI(RI_N, -0.0011), RI(40.7703, -0.0011)], true),
  path([qPt(40.7552, 0.0043), qPt(40.7552, 0.0072), qPt(40.7588, 0.0072), qPt(40.7588, 0.0043)], true),
  path([qPt(40.7655, 0.0043), qPt(40.7655, 0.0064), qPt(40.7676, 0.0064), qPt(40.7676, 0.0043)], true),
]
const STOP_LL = (d: Derived) => d.stops.map((x) => x.pos)

interface Label { t: string; at: LatLon; size: number; pri: number; kind: 'water' | 'area' | 'street' | 'poi' | 'district'; rot?: number }
const avAngle = (() => { const a = W(M(60, 1)), b = W(M(70, 1)); return (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI + 180 })()
const stAngle = avAngle + 90 - 180
const bAngle = (s: [LatLon, LatLon]) => { const a = W(s[0]), b = W(s[1]); let g = (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI; if (g > 90) g -= 180; if (g < -90) g += 180; return g }
const LABELS: Label[] = [
  { t: 'Weill Cornell Medical Center', at: M(69.6, -0.25), size: 12, pri: 0, kind: 'poi' },
  { t: 'Queensboro Bridge', at: [40.7563, -73.9512], size: 12, pri: 1, kind: 'street', rot: bAngle(QB) },
  { t: 'Roosevelt Island Bridge', at: [40.7612, -73.9471], size: 11, pri: 2, kind: 'street' },
  { t: 'ROOSEVELT ISLAND', at: RI(40.7652, 0), size: 11, pri: 2, kind: 'district', rot: -48 },
  { t: 'East River', at: M(63.5, -1.6), size: 13, pri: 3, kind: 'water', rot: -48 },
  { t: 'East River', at: [40.7655, -73.9452], size: 11, pri: 6, kind: 'water', rot: -48 },
  { t: 'UPPER EAST SIDE', at: M(73, 3.4), size: 13, pri: 3, kind: 'district' },
  { t: 'QUEENS', at: [40.7615, -73.9345], size: 14, pri: 3, kind: 'district' },
  { t: 'LONG ISLAND CITY', at: [40.7505, -73.9445], size: 11, pri: 5, kind: 'district' },
  { t: 'MANHATTAN', at: M(55, 4.6), size: 14, pri: 4, kind: 'district' },
  { t: 'Vernon Blvd', at: qPt(40.7642, 0.0055), size: 10, pri: 6, kind: 'street', rot: -48 },
  { t: 'Main St', at: RI(40.7676), size: 10, pri: 7, kind: 'street', rot: -48 },
  ...AVES.slice(0, 4).map(([a, t]) => ({ t, at: M(62.3, a), size: 10, pri: 5, kind: 'street' as const, rot: avAngle })),
  ...AVES.slice(0, 3).map(([a, t]) => ({ t, at: M(74.5, a), size: 10, pri: 8, kind: 'street' as const, rot: avAngle })),
  { t: 'E 68th St', at: M(68, 2.5), size: 10, pri: 6, kind: 'street', rot: stAngle },
  { t: 'E 72nd St', at: M(72, 2.5), size: 10, pri: 7, kind: 'street', rot: stAngle },
  { t: 'E 59th St', at: M(59, 3.5), size: 10, pri: 7, kind: 'street', rot: stAngle },
  { t: 'E 79th St', at: M(79, 2.5), size: 10, pri: 8, kind: 'street', rot: stAngle },
  { t: 'FDR Dr', at: M(71.5, -0.5), size: 10, pri: 7, kind: 'street', rot: avAngle },
  { t: 'Queensbridge Park', at: qPt(40.757, 0.0058), size: 10, pri: 7, kind: 'area' },
  { t: 'Rainey Park', at: qPt(40.7666, 0.0054), size: 10, pri: 8, kind: 'area' },
  { t: 'Four Freedoms Park', at: RI(40.7515, -0.0004), size: 10, pri: 8, kind: 'area' },
  { t: 'Central Park', at: M(64, 7.4), size: 11, pri: 6, kind: 'area' },
  { t: "St. Catherine's Park", at: M(67.5, 1.5), size: 9, pri: 9, kind: 'area' },
]

export type Cam = 'follow' | 'route' | 'focus'
export interface TrafficLayer { show: boolean; sig: (x: Signal) => { phase: Phase; left: number } | null; selSeg: number | null; onSeg: (i: number) => void }
export interface WalkLayer { path: LatLon[]; pos: LatLon; meet: LatLon; done: boolean }
export default function RideMap({ d, cam, focus, frame, highlight, compact, traffic, walk, hideVeh }: { d: Derived; cam: Cam; focus?: LatLon[]; frame?: LatLon[]; highlight?: Rider | null; compact?: boolean; traffic?: TrafficLayer; walk?: WalkLayer; hideVeh?: boolean }) {
  const box = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ w: 360, h: 300 })
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setSize({ w: Math.max(1, e.contentRect.width), h: Math.max(1, e.contentRect.height) }))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const [snap, setSnap] = useState(false)
  const lastCam = useRef(cam + JSON.stringify(focus))
  useEffect(() => {
    const k = cam + JSON.stringify(focus) + size.w + 'x' + size.h
    if (k !== lastCam.current) { lastCam.current = k; setSnap(true); const h = setTimeout(() => setSnap(false), 480); return () => clearTimeout(h) }
  }, [cam, focus, size.w, size.h])

  const veh = d.veh.p
  const vw: [number, number] = [veh[0] - O[0], veh[1] - O[1]]
  const { w, h } = size
  // Camera target
  const view = useMemo(() => {
    // Keep framed content clear of overlays: control row (top), live chip (bottom-left), sheet lip (bottom).
    const P = { t: 64, r: traffic?.show ? 112 : 22, b: compact ? 60 : 66, l: 22 }
    const sx0 = (P.l + w - P.r) / 2, sy0 = (P.t + h - P.b) / 2
    const fit = (pts: [number, number][], minSpan: number) => {
      const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1])
      let [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
      if (x1 - x0 < minSpan) { const c = (x0 + x1) / 2; x0 = c - minSpan / 2; x1 = c + minSpan / 2 }
      if (y1 - y0 < minSpan) { const c = (y0 + y1) / 2; y0 = c - minSpan / 2; y1 = c + minSpan / 2 }
      const k = Math.max(0.12, Math.min(1.6, Math.min((w - P.l - P.r) / (x1 - x0), (h - P.t - P.b) / (y1 - y0))))
      return { cx: (x0 + x1) / 2 - (sx0 - w / 2) / k, cy: (y0 + y1) / 2 - (sy0 - h / 2) / k, k }
    }
    if (walk && cam !== 'route') return fit(walk.path.map(W), 90)
    if (cam === 'route') return fit(ROUTE.map(W), 300)
    if (cam === 'focus' && focus?.length) return fit([...focus.map(W), vw], 420)
    if (frame?.length) return fit([...frame.map(W), vw], 520)
    const k = Math.max(0.3, Math.min(1.2, Math.min(w, h * 1.3) / 560))
    return { cx: vw[0] - (sx0 - w / 2) / k, cy: vw[1] - (sy0 - h / 2) / k, k }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cam, traffic?.show, JSON.stringify(focus), JSON.stringify(frame), w, h, frame ? vw[0] : 0, frame ? vw[1] : 0, cam === 'follow' ? vw[0] : 0, cam === 'follow' ? vw[1] : 0, compact, JSON.stringify(walk?.path), hideVeh])
  const { cx, cy, k } = view
  const tx = w / 2 - cx * k, ty = h / 2 - cy * k
  const toS = (p: [number, number]) => [p[0] * k + tx, p[1] * k + ty]

  // Signals: always the next one; others ahead appear once zoomed in.
  const sigShown = traffic ? d.sigAhead.filter((x, i) => (d.nextSig && i === 0) || k >= 0.6).slice(0, 4) : []
  // Label placement with collision avoidance (screen space)
  const labels = useMemo(() => {
    const placed: [number, number, number, number][] = []
    const hit = (b: [number, number, number, number]) => placed.some((q) => b[0] < q[2] && b[2] > q[0] && b[1] < q[3] && b[3] > q[1])
    // markers are obstacles
    placed.push([w - 310, 0, w, 58], [0, 0, 130, 44], [0, h - 64, 260, h], [w - 120, h - 150, w, h])
    ;(traffic ? sigShown.map((x) => W(x.pos)) : []).forEach((p) => { const [x, y] = toS(p); placed.push([x - 4, y - 50, x + 104, y + 4]) })
    ;[vw, ...STOP_LL(d).map(W)].forEach((p) => { const [x, y] = toS(p); placed.push([x - 24, y - 24, x + 24, y + 24]) })
    if (d.pre) { const [x, y] = toS(W(d.stops[1].pos)); placed.push([x - 60, y - 52, x + 60, y + 14]) }
    const fs = k < 0.45 ? 0.9 : 1
    return [...LABELS].sort((a, b) => a.pri - b.pri).filter((L) => {
      if (k < 0.42 && L.kind === 'street' && L.pri > 2) return false
      const [x, y] = toS(W(L.at))
      const tw = L.t.length * L.size * fs * (L.kind === 'district' ? 0.68 : 0.56), th = L.size * fs * 1.25
      const r = ((L.rot ?? 0) * Math.PI) / 180
      const bw = Math.abs(tw * Math.cos(r)) + Math.abs(th * Math.sin(r)), bh = Math.abs(tw * Math.sin(r)) + Math.abs(th * Math.cos(r))
      const b: [number, number, number, number] = [x - bw / 2 - 3, y - bh / 2 - 3, x + bw / 2 + 3, y + bh / 2 + 3]
      if (b[0] < 2 || b[2] > w - 2 || b[1] < 2 || b[3] > h - 20) return false
      if (hit(b)) return false
      placed.push(b)
      return true
    }).map((L) => ({ ...L, size: L.size * fs }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [k, tx, ty, w, h, d.stops.map((x) => x.status).join(), sigShown.map((x) => x.id).join()])

  const u = 1 / k // one screen pixel in world units
  // Marker grows a little when zoomed in, shrinks a little when zoomed out.
  const vs = Math.max(0.8, Math.min(1.15, 0.78 + k * 0.4))
  // Unwrapped heading so the van turns the short way round.
  const rotRef = useRef<number | null>(null)
  const target = d.veh.angle + 90
  if (rotRef.current == null) rotRef.current = target
  else { const diff = ((target - rotRef.current + 540) % 360) - 180; if (Math.abs(diff) > 0.5) rotRef.current += diff }
  const rot = rotRef.current
  const routeD = path(ROUTE)
  const live = d.live
  const done = Math.max(0.001, d.dist)
  const hl = new Set(highlight ? d.stops.filter((x) => x.rider === highlight).map((x) => x.n) : [])

  return (
    <div ref={box} className="relative h-full w-full overflow-hidden bg-[#BFD9EC]">
      <svg width={w} height={h} className="block" role="img" aria-label={`Map. Vehicle near ${d.where}. Route from Roosevelt Island over the Roosevelt Island Bridge, through Queens, and over the Queensboro Bridge to Weill Cornell.`}>
        <g className={snap ? 'cam-snap' : live ? 'cam' : ''} style={{ transform: `translate(${tx}px, ${ty}px) scale(${k})` }}>
          <path d={queens} fill="#F2F0EA" stroke="#B5CCDD" strokeWidth={1.4 * u} />
          <path d={manhattan} fill="#F2F0EA" stroke="#B5CCDD" strokeWidth={1.4 * u} />
          <path d={island} fill="#F2F0EA" stroke="#B5CCDD" strokeWidth={1.4 * u} />
          {qBlocks.map((b, i) => <path key={i} d={b} fill={i % 4 === 0 ? '#DCD8CF' : '#E6E2D9'} />)}
          {blocks.map((b, i) => <path key={i} d={b.d} fill={b.f} />)}
          {parks.map((p, i) => <path key={i} d={p} fill="#CFE6C4" />)}
          {/* Roosevelt Island buildings */}
          {range(40.7545, 40.7695, 0.0011).map((l, i) => <path key={i} d={path([RI(l, -0.00085), RI(l, -0.0002), RI(l + 0.0007, -0.0002), RI(l + 0.0007, -0.00085)], true)} fill="#DCD8CF" />)}
          {range(40.7552, 40.7695, 0.0013).map((l, i) => <path key={i} d={path([RI(l, 0.0002), RI(l, 0.00085), RI(l + 0.0008, 0.00085), RI(l + 0.0008, 0.0002)], true)} fill="#E1DDD4" />)}
          {/* streets */}
          <g stroke="#FFFFFF" strokeLinecap="round" fill="none">
            {range(32, 94, 1).map((n) => <path key={n} d={path([M(n, -0.45), M(n, 5.95)])} strokeWidth={MAJOR.has(n) ? 11 : 6} />)}
            {AVES.map(([a, , wgt]) => <path key={a} d={path([M(30, a), M(96, a)])} strokeWidth={wgt > 1 ? 13 : 10} />)}
            {range(40.7445, 40.776, 0.0016).map((l) => <path key={l} d={path([qPt(l, 0.0046), qPt(l, 0.0215)])} strokeWidth={7} />)}
            {[0.0055, 0.0105, 0.0157].map((o) => <path key={o} d={path(range(40.744, 40.777, 0.002).map((l) => qPt(l, o)))} strokeWidth={o === 0.0105 ? 12 : 10} />)}
            <path d={path(range(RI_S + 0.0025, RI_N - 0.0015, 0.001).map((l) => RI(l)))} strokeWidth={9} />
          </g>
          <path d={path([M(30, -0.52), M(96, -0.52)])} stroke="#F6D88A" strokeWidth={13} fill="none" />
          {/* bridges: casing + deck */}
          {[QB, RIB].map((b, i) => (
            <g key={i}>
              <path d={path(b)} stroke="#8E9AAB" strokeWidth={i ? 15 : 24} strokeLinecap="butt" fill="none" />
              <path d={path(b)} stroke="#FFF6DC" strokeWidth={i ? 11 : 19} strokeLinecap="butt" fill="none" />
            </g>
          ))}
          {/* route: completed muted, remaining bold */}
          <path d={routeD} stroke="#FFFFFF" strokeWidth={13 * u} fill="none" strokeLinejoin="round" strokeLinecap="round" />
          <path d={routeD} stroke="#97A3B6" strokeWidth={6 * u} fill="none" strokeLinejoin="round" strokeLinecap="round" pathLength={routeLen} strokeDasharray={`${done} ${routeLen * 2}`} style={{ transition: live ? 'stroke-dasharray .5s linear' : undefined }} />
          {traffic?.show ? (
            <>
              {/* route outline under traffic colors keeps the selected route recognizable */}
              <path d={routeD} stroke="#183153" strokeWidth={10 * u} fill="none" strokeLinejoin="round" strokeLinecap="round" />
              {d.segs.map((g) => {
                const off = d.tr.trafficOff
                const sp = path(ROUTE.slice(g.i0, g.i1 + 1))
                return (
                  <g key={g.i}>
                    {traffic.selSeg === g.i && <path d={sp} stroke="#fff" strokeWidth={16 * u} fill="none" strokeLinecap="round" strokeLinejoin="round" opacity={0.95} />}
                    <path d={sp} stroke={off ? LEVEL_COLOR.unknown : LEVEL_COLOR[g.level]} strokeWidth={(traffic.selSeg === g.i ? 7 : 5.5) * u} fill="none" strokeLinecap="butt" strokeLinejoin="round" strokeDasharray={off ? `${7 * u} ${5 * u}` : undefined} />
                    <path
                      d={sp} stroke="transparent" strokeWidth={24 * u} fill="none" className="cursor-pointer outline-none" role="button" tabIndex={0}
                      aria-label={`${g.name}: ${off ? 'traffic information unavailable' : `${g.level} traffic`}`}
                      onClick={() => traffic.onSeg(g.i)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); traffic.onSeg(g.i) } }}
                    />
                  </g>
                )
              })}
              <path d={routeD} stroke="#97A3B6" strokeWidth={6.5 * u} fill="none" strokeLinejoin="round" strokeLinecap="round" pathLength={routeLen} strokeDasharray={`${done} ${routeLen * 2}`} className="pointer-events-none" style={{ transition: live ? 'stroke-dasharray .5s linear' : undefined }} />
            </>
          ) : (
            <path d={routeD} stroke="#2D6CDF" strokeWidth={7 * u} fill="none" strokeLinejoin="round" strokeLinecap="round" pathLength={routeLen} strokeDasharray={`0 ${done} ${routeLen * 2}`} style={{ transition: live ? 'stroke-dasharray .5s linear' : undefined }} />
          )}
          {/* pre-pickup: remaining road to Amy, bold over a muted shared route */}
          {d.pre && (
            <>
              <path d={pxPath(toPickupPx(d))} stroke="#FFFFFF" strokeWidth={14 * u} fill="none" strokeLinejoin="round" strokeLinecap="round" />
              <path d={pxPath(toPickupPx(d))} stroke="#2D6CDF" strokeWidth={8 * u} fill="none" strokeLinejoin="round" strokeLinecap="round" />
            </>
          )}
          {/* labels */}
          {labels.map((L, i) => {
            const [x, y] = W(L.at)
            const st = L.kind === 'water' ? { fill: '#4F7898', fontStyle: 'italic', fontWeight: 600 } : L.kind === 'district' ? { fill: '#6C7A8D', fontWeight: 800, letterSpacing: 2 * u } : L.kind === 'area' ? { fill: '#3E7A3A', fontWeight: 600 } : L.kind === 'poi' ? { fill: '#183153', fontWeight: 800 } : { fill: '#5B6676', fontWeight: 600 }
            return (
              <text key={i} x={x} y={y} transform={L.rot ? `rotate(${L.rot} ${x} ${y})` : undefined} fontSize={L.size * u} textAnchor="middle" dominantBaseline="middle" stroke="#F7F5F0" strokeWidth={3 * u} paintOrder="stroke" style={st as any}>{L.t}</text>
            )
          })}
          {/* stops */}
          {d.stops.map((x) => {
            const [sx, sy] = W(x.pos)
            const isHl = hl.has(x.n)
            const doneS = x.status === 'done'
            if (x.isAmyDest) return (
              <g key={x.n} transform={`translate(${sx} ${sy}) scale(${u})`}>
                <circle r={22} fill="#007F78" opacity={0.16} />
                <path d="M0 4 C -12 -8 -14 -14 -14 -20 A14 14 0 1 1 14 -20 C 14 -14 12 -8 0 4Z" transform="translate(0 -4)" fill="#007F78" stroke="#fff" strokeWidth={2.5} />
                <path d="M-5 -24h10M0 -29v10" stroke="#fff" strokeWidth={3} strokeLinecap="round" />
                {isHl && <circle r={26} fill="none" stroke="#183153" strokeWidth={3} />}
              </g>
            )
            if (x.rider === 'amy' && d.pre) return (
              <g key={x.n} transform={`translate(${sx} ${sy}) scale(${u})`}>
                <circle r={20} fill="#007F78" opacity={0.18} />
                <circle r={11} fill="#fff" stroke="#007F78" strokeWidth={5} />
                <circle r={4} fill="#007F78" />
                <g transform={walk ? 'translate(-74 8)' : 'translate(0 -40)'}>
                  <rect x={-52} y={-15} width={104} height={30} rx={15} fill="#007F78" stroke="#fff" strokeWidth={2.5} />
                  <text fontSize={14} fontWeight={800} textAnchor="middle" dominantBaseline="central" fill="#fff">Your pickup</text>
                  {!walk && <path d="M-6 15 L0 23 L6 15Z" fill="#007F78" />}
                </g>
              </g>
            )
            if (x.rider === 'amy') return (
              <g key={x.n} transform={`translate(${sx} ${sy}) scale(${u})`}>
                <circle r={9} fill={doneS ? '#97A3B6' : '#fff'} stroke={doneS ? '#fff' : '#007F78'} strokeWidth={3.5} />
                {isHl && <circle r={15} fill="none" stroke="#183153" strokeWidth={3} />}
              </g>
            )
            // other riders: general area only
            return (
              <g key={x.n}>
                <circle cx={sx} cy={sy} r={70} fill={isHl ? RIDERS[x.rider].color : '#6C7A8D'} opacity={isHl ? 0.22 : doneS ? 0.08 : 0.13} stroke={isHl ? RIDERS[x.rider].color : 'none'} strokeWidth={2 * u} strokeDasharray={`${5 * u} ${4 * u}`} />
                <g transform={`translate(${sx} ${sy}) scale(${u})`}>
                  <circle r={11} fill={doneS ? '#B7C0CD' : '#fff'} stroke={isHl ? RIDERS[x.rider].color : doneS ? '#fff' : '#6C7A8D'} strokeWidth={isHl ? 3.5 : 2} />
                  <text fontSize={11} fontWeight={800} textAnchor="middle" dominantBaseline="central" fill={doneS ? '#fff' : '#183153'}>{x.n}</text>
                </g>
              </g>
            )
          })}
          {/* traffic lights: housing beside the intersection, live countdown next to it */}
          {sigShown.map((x) => {
            const [sx, sy] = W(x.pos)
            const st = traffic!.sig(x)
            const isNext = x.id === d.nextSig?.id
            const sl = trackPoint(x.track, x.d - STOP_PX)
            const word = st ? { red: 'Red', amber: 'Yellow', green: 'Green' }[st.phase] : 'No data'
            const txt = st ? `${word} ${st.left}s` : word
            const pw = isNext ? 22 + txt.length * 8.6 : 12 + String(st?.left ?? '?').length * 8 + 10
            return (
              <g key={x.id} className="pointer-events-none">
                {isNext && (
                  <g transform={`translate(${sl.p[0] - O[0]} ${sl.p[1] - O[1]}) rotate(${sl.angle}) scale(${u})`}>
                    <rect x={-2.5} y={-11} width={5} height={22} rx={1.5} fill={st?.phase === 'red' ? '#FF4B3E' : '#fff'} stroke="#183153" strokeWidth={1.5} />
                  </g>
                )}
                <g transform={`translate(${sx} ${sy}) scale(${u * (isNext ? 1.12 : 0.88)})`}>
                  <path d="M0 0 L12 -12" stroke="#183153" strokeWidth={2} />
                  <g transform="translate(12 -44)">
                    {isNext && <rect x={-5} y={-5} width={26} height={46} rx={10} fill="#fff" stroke="#183153" strokeWidth={2} />}
                    <rect width={16} height={36} rx={5} fill="#1B2533" />
                    {(['red', 'amber', 'green'] as Phase[]).map((ph, i) => (
                      <g key={ph}>
                        {st?.phase === ph && isNext && <circle cx={8} cy={7 + i * 11} r={7} fill={LAMP[ph]} opacity={0.35} />}
                        <circle cx={8} cy={7 + i * 11} r={3.9} fill={st?.phase === ph ? LAMP[ph] : '#3A4656'} />
                      </g>
                    ))}
                    {!st && <text x={8} y={20} fontSize={13} fontWeight={800} textAnchor="middle" dominantBaseline="central" fill="#fff">?</text>}
                    {/* countdown */}
                    <g transform={`translate(${isNext ? 26 : 21} ${isNext ? 4 : 8})`}>
                      <rect width={pw} height={isNext ? 26 : 20} rx={isNext ? 13 : 10} fill={isNext ? '#183153' : '#fff'} stroke={st ? LAMP[st.phase] : '#8A94A3'} strokeWidth={isNext ? 3 : 2} />
                      <text x={pw / 2} y={isNext ? 13.5 : 10.5} fontSize={isNext ? 14 : 12} fontWeight={800} textAnchor="middle" dominantBaseline="central" fill={isNext ? '#fff' : '#183153'} style={{ fontVariantNumeric: 'tabular-nums' }}>
                        {isNext ? txt : st ? `${st.left}s` : '?'}
                      </text>
                    </g>
                  </g>
                </g>
              </g>
            )
          })}
          {walk && (
            <g>
              <path d={path(walk.path)} stroke="#FFFFFF" strokeWidth={10 * u} fill="none" strokeLinecap="round" strokeLinejoin="round" />
              <path d={path(walk.path)} stroke="#0B7A75" strokeWidth={5 * u} fill="none" strokeLinecap="round" strokeLinejoin="round" strokeDasharray={`${0.1 * u} ${9 * u}`} style={{ strokeWidth: 6 * u }} />
              {!walk.done && (
                <g style={{ transform: `translate(${W(walk.pos)[0]}px, ${W(walk.pos)[1]}px)`, transition: 'transform .5s linear' }}>
                  <g transform={`scale(${u})`}>
                    <circle r={16} fill="#0B7A75" opacity={0.18} />
                    <circle r={11} fill="#fff" stroke="#0B7A75" strokeWidth={3} />
                    <circle cy={-3.5} r={2.6} fill="#0B7A75" />
                    <path d="M-4 5 Q0 -1 4 5 Z" fill="#0B7A75" />
                  </g>
                </g>
              )}
            </g>
          )}
          {/* vehicle: top-down accessible van, body color matches the assigned vehicle */}
          {!hideVeh && <g style={{ transform: `translate(${vw[0]}px, ${vw[1]}px)`, transition: live ? 'transform .5s linear' : undefined }}>
            <g transform={`scale(${u * vs})`}>
              {live && !d.held && <circle r={20} fill="#2D6CDF" className="pulse-ring" />}
              <circle r={24} fill="#2D6CDF" opacity={0.14} />
              <g style={{ transform: `rotate(${rot}deg)`, transition: live ? 'transform .6s ease-out' : undefined }}>
                <VanTopDown body={live ? VEHICLE.body : '#C9CED6'} />
              </g>
            </g>
          </g>}
        </g>
      </svg>
      <p className="pointer-events-none absolute right-1 bottom-7 rounded bg-white/85 whitespace-nowrap px-1.5 py-0.5 text-[11px] leading-tight text-[#4A5A70]">
        Simulated map
      </p>
    </div>
  )
}

// Top-down Ford Transit-style high-roof van, nose pointing up (−y). Navy outline + soft shadow keep it readable on any road color.
function VanTopDown({ body }: { body: string }) {
  return (
    <g>
      <rect x={-10.5} y={-17} width={23} height={38} rx={6} fill="#0E1A2B" opacity={0.28} transform="translate(1.5 2.5)" />
      {/* mirrors */}
      <rect x={-14} y={-10} width={4} height={5} rx={1.5} fill="#183153" />
      <rect x={10} y={-10} width={4} height={5} rx={1.5} fill="#183153" />
      {/* body */}
      <path d="M-10 -12 Q-10 -19 -4 -20 L4 -20 Q10 -19 10 -12 L10 17 Q10 20 7 20 L-7 20 Q-10 20 -10 17Z" fill={body} stroke="#183153" strokeWidth={2.2} />
      {/* hood + windshield */}
      <path d="M-7.5 -13.5 Q0 -16.5 7.5 -13.5 L7 -9 Q0 -10.5 -7 -9Z" fill="#2B3A52" />
      {/* high roof panel */}
      <rect x={-7} y={-6.5} width={14} height={23} rx={2.5} fill="none" stroke="#9AA6B8" strokeWidth={1.2} />
      <path d="M-4 -2 H4 M-4 3 H4 M-4 8 H4" stroke="#B8C1CE" strokeWidth={1} />
      {/* rear lift door */}
      <path d="M-6 18.2 H6" stroke="#183153" strokeWidth={1.4} strokeLinecap="round" />
      {/* accessibility badge on roof */}
      <circle cx={0} cy={12} r={3.4} fill="#2D6CDF" />
      <circle cx={0} cy={10.6} r={0.8} fill="#fff" />
      <path d="M-0.4 11.6 V13 H1.2 M-1.6 12.4 A1.7 1.7 0 1 0 1.4 14" stroke="#fff" strokeWidth={0.7} fill="none" strokeLinecap="round" />
      {/* headlights */}
      <rect x={-8} y={-19.2} width={3.6} height={1.6} rx={0.8} fill="#FFE9A8" />
      <rect x={4.4} y={-19.2} width={3.6} height={1.6} rx={0.8} fill="#FFE9A8" />
    </g>
  )
}
