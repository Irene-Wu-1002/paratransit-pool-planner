// Static, illustrative map. Geography is simplified: Manhattan (west), East River, Roosevelt Island, Queens (east).
// Road route leaves the island by the Roosevelt Island Bridge into Queens, then crosses the Queensboro Bridge.

type Pos = 'none' | 'queens' | 'pickup' | 'bridge' | 'dest'

const OUT = 'M186 92 L203 40 L238 44 L242 70 L232 112 L222 176 L170 184 L110 190 L100 188 L112 150 L124 122'
const STOP = { x: 236, y: 92 }
const ORIGIN = { x: 186, y: 92 }
const DEST = { x: 124, y: 122 }
const VEH: Record<Pos, { x: number; y: number } | null> = {
  none: null,
  queens: { x: 236, y: 60 },
  pickup: { x: 190, y: 82 },
  bridge: { x: 160, y: 185 },
  dest: { x: 128, y: 116 },
}

export default function RouteMap({ reverse = false, vehicle = 'none', shared = true, label }: { reverse?: boolean; vehicle?: Pos; shared?: boolean; label: string }) {
  const v = VEH[vehicle]
  return (
    <figure className="overflow-hidden rounded-2xl border border-line bg-white">
      <svg viewBox="0 0 340 220" role="img" aria-label={label} className="block h-auto w-full">
        <rect width="340" height="220" fill="#DCEBF2" />
        {/* Manhattan */}
        <path d="M0 0 H158 L150 40 L136 90 L122 140 L106 190 L96 220 H0 Z" fill="#F3F1EA" />
        {/* Queens */}
        <path d="M232 0 H340 V220 H200 L214 180 L226 130 L236 80 L246 40 L244 0 Z" fill="#F3F1EA" />
        {/* Roosevelt Island */}
        <path d="M207 14 L213 18 L180 150 L162 206 L155 204 L170 150 Z" fill="#E7EFE2" stroke="#B9C9B0" />
        {/* streets hint */}
        <g stroke="#E2DDD0" strokeWidth="1">
          {[30, 60, 90, 120, 150, 180].map((y) => (
            <line key={y} x1="0" y1={y} x2={140 - y * 0.22} y2={y - 6} />
          ))}
          {[270, 300].map((x) => (
            <line key={x} x1={x} y1="0" x2={x - 30} y2="220" />
          ))}
        </g>
        {/* bridges */}
        <line x1="203" y1="40" x2="244" y2="44" stroke="#8A97A8" strokeWidth="5" strokeLinecap="round" />
        <line x1="100" y1="190" x2="226" y2="175" stroke="#8A97A8" strokeWidth="6" strokeLinecap="round" />
        {/* route */}
        <path d={OUT} fill="none" stroke="#fff" strokeWidth="8" strokeLinejoin="round" strokeLinecap="round" />
        <path d={OUT} fill="none" stroke="#006B63" strokeWidth="4" strokeLinejoin="round" strokeLinecap="round" strokeDasharray={reverse ? '7 5' : undefined} />
        {/* labels */}
        <g fontFamily="inherit" fill="#475569" fontWeight="700">
          <text x="14" y="70" fontSize="12" letterSpacing="2">MANHATTAN</text>
          <text x="262" y="150" fontSize="12" letterSpacing="2">QUEENS</text>
          <text x="96" y="214" fontSize="9">Queensboro Bridge</text>
          <text x="250" y="36" fontSize="9">Roosevelt Is. Bridge</text>
          <text x="164" y="132" fontSize="9" transform="rotate(-72 164 132)">Roosevelt Island</text>
          <text x="138" y="30" fontSize="8" fill="#5B7A90" transform="rotate(-72 138 30)" fontStyle="italic">East River</text>
        </g>
        {shared && (
          <g>
            <circle cx={STOP.x} cy={STOP.y} r="7" fill="#fff" stroke="#112747" strokeWidth="2.5" />
            <text x={STOP.x + 11} y={STOP.y + 4} fontSize="9" fill="#112747" fontWeight="700">Shared stop</text>
          </g>
        )}
        {/* endpoints */}
        <g>
          <circle cx={ORIGIN.x} cy={ORIGIN.y} r="9" fill={reverse ? '#112747' : '#006B63'} stroke="#fff" strokeWidth="3" />
          <text x={ORIGIN.x - 6} y={ORIGIN.y + 22} fontSize="9" fill="#112747" fontWeight="700" textAnchor="end">{reverse ? 'Drop-off' : 'Pickup'}</text>
          <rect x={DEST.x - 9} y={DEST.y - 9} width="18" height="18" rx="4" fill={reverse ? '#006B63' : '#112747'} stroke="#fff" strokeWidth="3" />
          <text x={DEST.x - 14} y={DEST.y + 4} fontSize="9" fill="#112747" fontWeight="700" textAnchor="end">{reverse ? 'Pickup' : 'Hospital'}</text>
        </g>
        {v && (
          <g>
            <circle cx={v.x} cy={v.y} r="12" fill="#F2A900" opacity=".3" />
            <circle cx={v.x} cy={v.y} r="7" fill="#F2A900" stroke="#112747" strokeWidth="2" />
          </g>
        )}
      </svg>
      <figcaption className="border-t border-line px-4 py-2 text-base leading-snug text-ink-2">Illustrative route, not live navigation. All times are listed in text.</figcaption>
    </figure>
  )
}
