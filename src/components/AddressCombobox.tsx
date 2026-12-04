import { useEffect, useId, useMemo, useRef, useState, type Ref } from 'react'
import { MapPin, X, Loader2, Star, PencilLine, CheckCircle2, AlertTriangle, RotateCw } from 'lucide-react'
import type { Place, SavedPlace } from '../lib/types'
import { searchPlaces, locatePlace, placeText, pointKey, SearchTimeout, activeProvider } from '../lib/geocode'
import { knownOutside } from '../lib/serviceArea'
import { cx, describedBy } from './ui'

interface Opt { key: string; kind: 'saved' | 'result' | 'manual'; place: Place; fill: string; title: string; sub: string; note?: string }
type Status = 'idle' | 'loading' | 'done' | 'error' | 'timeout'

export default function AddressCombobox({
  id, label, hint, placeholder, text, place, onChange, saved = [], near = null, other = null, onSearch, error, inputRef, tone = 'start',
}: {
  id: string
  label: string
  hint?: string
  placeholder?: string
  text: string
  place: Place | null
  onChange: (text: string, place: Place | null) => void
  saved?: SavedPlace[]
  /** Stores with many branches are listed closest to this point first. */
  near?: Place | null
  /** The other end of the trip, which is left out of the suggestions. */
  other?: Place | null
  /** Runs when the rider types. */
  onSearch?: () => void
  error?: string
  inputRef?: Ref<HTMLInputElement>
  tone?: 'start' | 'end'
}) {
  const listId = useId()
  const statusId = useId()
  const wrap = useRef<HTMLDivElement>(null)
  const local = useRef<HTMLInputElement | null>(null)
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState<string | null>(null) // set only by typing, so reloads never trigger searches
  const [status, setStatus] = useState<Status>('idle')
  const [results, setResults] = useState<Place[]>([])
  const [active, setActive] = useState(-1)
  const [retry, setRetry] = useState(0)
  /** A picked suggestion whose location is still being looked up, or could not be. */
  const [locating, setLocating] = useState<{ key: string; failed: boolean } | null>(null)
  const locateCtrl = useRef<AbortController | null>(null)
  const q = text.trim()

  const stopLocating = () => { locateCtrl.current?.abort(); setLocating(null) }
  useEffect(() => () => locateCtrl.current?.abort(), [])

  useEffect(() => {
    if (query === null || place) return
    const qq = query.trim()
    if (qq.length < 3) { setStatus('idle'); setResults([]); return }
    setStatus('loading')
    const ctrl = new AbortController()
    const t = setTimeout(() => {
      searchPlaces(qq, ctrl.signal, { near, other })
        .then((r) => { if (!ctrl.signal.aborted) { setResults(r); setStatus('done') } })
        .catch((e) => { if (!ctrl.signal.aborted) { setResults([]); setStatus(e instanceof SearchTimeout ? 'timeout' : 'error') } })
    }, 700)
    return () => { clearTimeout(t); ctrl.abort() }
  }, [query, retry, pointKey(near), pointKey(other), !place])

  const opts: Opt[] = useMemo(() => {
    if (place) return []
    const ql = q.toLowerCase()
    const sv = saved
      .filter((s) => !ql || s.nickname.toLowerCase().includes(ql) || s.text.toLowerCase().includes(ql))
      .slice(0, 4)
      .map<Opt>((s) => ({ key: 's' + s.id, kind: 'saved', place: s.place, fill: s.text, title: s.nickname, sub: s.place.located ? s.place.label : `${s.text} · Address not located` }))
    const rs = status === 'done' && query !== null
      ? results.map<Opt>((p, i) => ({
          key: 'r' + i + (p.providerId ?? ''), kind: 'result', place: p, fill: placeText(p),
          title: p.name ?? p.label.split(', ')[0], sub: p.name ? p.label : p.label.split(', ').slice(1).join(', ') || p.label,
          note: knownOutside(p) ? 'Outside the Access-A-Ride service area' : p.noHouseNumber ? 'No house number listed' : undefined,
        }))
      : []
    const manual = q.length >= 3 && query !== null && ['done', 'error', 'timeout'].includes(status)
      ? [{ key: 'manual', kind: 'manual' as const, place: { label: q, located: false }, fill: q, title: `Use “${q}” as typed`, sub: 'Address not located, so no map or journey estimate' }]
      : []
    return [...sv, ...rs, ...manual]
  }, [place, q, saved, status, results, query])

  useEffect(() => { setActive(-1) }, [opts.length, status])

  const finish = (fill: string, p: Place) => {
    onChange(fill, p)
    setQuery(null)
    setOpen(false)
    setActive(-1)
  }

  const select = (o: Opt) => {
    if (o.kind !== 'result' || o.place.located) return finish(o.fill, o.place)
    if (locating?.key === o.key && !locating.failed) return
    locateCtrl.current?.abort()
    const ctrl = new AbortController()
    locateCtrl.current = ctrl
    setLocating({ key: o.key, failed: false })
    locatePlace(o.place, ctrl.signal)
      .then((p) => { if (!ctrl.signal.aborted) { setLocating(null); finish(placeText(p), p) } })
      .catch(() => { if (!ctrl.signal.aborted) setLocating({ key: o.key, failed: true }) })
  }

  let msg = ''
  if (!place) {
    if (locating && !locating.failed) msg = 'Finding this place on the map…'
    else if (locating?.failed) msg = "Couldn't find this place on the map. Try it again, or choose another suggestion."
    else if (status === 'loading') msg = 'Searching addresses…'
    else if (status === 'error') msg = "Address search isn't available right now."
    else if (status === 'timeout') msg = 'Address search is taking too long.'
    else if (status === 'done' && query !== null && results.length === 0) msg = 'No matching addresses found. Check the spelling, or use the address as typed.'
    else if (status === 'done' && results.length) msg = `${results.length} suggestion${results.length > 1 ? 's' : ''} found.`
    else if (q.length > 0 && q.length < 3) msg = 'Type at least 3 characters to search.'
    else if (!q && !opts.length) msg = 'Type a street address or place name.'
  }
  const showPanel = open && !place && (opts.length > 0 || !!msg)
  const showCredit = status === 'done' && results.length > 0

  const onKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setOpen(true)
      setActive((a) => Math.min(a + 1, opts.length - 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActive((a) => Math.max(a - 1, 0))
    } else if (e.key === 'Enter') {
      if (showPanel && active >= 0 && opts[active]) { e.preventDefault(); select(opts[active]) }
    } else if (e.key === 'Escape') {
      if (open) { e.preventDefault(); setOpen(false) }
    }
  }

  const setRefs = (el: HTMLInputElement | null) => {
    local.current = el
    if (typeof inputRef === 'function') inputRef(el)
    else if (inputRef) (inputRef as React.MutableRefObject<HTMLInputElement | null>).current = el
  }

  return (
    <div
      ref={wrap}
      className="min-w-0 scroll-mt-24"
      onBlur={(e) => { if (!wrap.current?.contains(e.relatedTarget as Node)) setOpen(false) }}
    >
      <label htmlFor={id} className="block text-[1.0625rem] font-bold text-ink">{label}</label>
      {hint && <p id={`${id}-hint`} className="mt-0.5 text-[0.9375rem] leading-snug text-ink-2">{hint}</p>}
      <div className="relative mt-2">
        <span aria-hidden className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2">
          {tone === 'start'
            ? <span className="block size-4 rounded-full border-[3px] border-ink bg-white" />
            : <MapPin className="size-5 text-brand" strokeWidth={2.5} />}
        </span>
        <input
          ref={setRefs}
          id={id}
          type="text"
          role="combobox"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="search"
          aria-autocomplete="list"
          aria-expanded={showPanel}
          aria-controls={listId}
          aria-activedescendant={showPanel && active >= 0 ? `${listId}-${active}` : undefined}
          aria-invalid={!!error || undefined}
          aria-describedby={describedBy(id, hint, error)}
          placeholder={placeholder}
          value={text}
          onChange={(e) => { stopLocating(); onChange(e.target.value, null); setQuery(e.target.value); setOpen(true); onSearch?.() }}
          onFocus={() => setOpen(true)}
          onPointerUp={(e) => {
            // Only when the rider taps the field: make room for suggestions above the on-screen keyboard.
            if (e.pointerType !== 'mouse' && window.innerWidth < 640) setTimeout(() => wrap.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }), 320)
          }}
          onClick={() => setOpen(true)}
          onKeyDown={onKey}
          className={cx(
            'block min-h-14 w-full min-w-0 rounded-2xl border bg-white py-3 pr-14 pl-11 text-[1.125rem] text-ink placeholder:text-[#6E747C] outline-none focus:border-brand focus:ring-4 focus:ring-brand/15',
            error ? 'border-red-ink' : 'border-line-strong',
          )}
        />
        {text && (
          <button
            type="button"
            onClick={() => { stopLocating(); onChange('', null); setQuery(''); setOpen(true); local.current?.focus() }}
            aria-label={`Clear ${label}`}
            className="absolute top-1/2 right-1 grid size-12 -translate-y-1/2 place-items-center rounded-xl text-ink-2 hover:bg-tint hover:text-ink"
          >
            <X aria-hidden className="size-5" />
          </button>
        )}
      </div>

      {showPanel && (
        <div className="mt-2 overflow-hidden rounded-2xl border border-line bg-white shadow-card">
          <ul id={listId} role="listbox" aria-label={`${label} suggestions`} className="m-0 list-none p-1.5">
            {opts.map((o, i) => (
              <li
                key={o.key}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={i === active}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => select(o)}
                onMouseMove={() => setActive(i)}
                className={cx(
                  'flex min-h-14 cursor-pointer items-start gap-3 rounded-xl px-3 py-2.5',
                  i === active ? 'bg-tint ring-2 ring-brand/40' : 'hover:bg-tint/60',
                  o.kind === 'manual' && 'border-t border-line',
                )}
              >
                <span aria-hidden className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-full bg-tint text-brand">
                  {o.kind === 'saved' ? <Star className="size-4" />
                    : o.kind === 'manual' ? <PencilLine className="size-4" />
                    : locating?.key === o.key && !locating.failed ? <Loader2 className="spin size-4" />
                    : <MapPin className="size-4" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-bold break-words text-ink">{o.title}</span>
                  <span className="block text-[0.9375rem] leading-snug break-words text-ink-2">{o.sub}</span>
                  {o.note && <span className="mt-0.5 block text-[0.875rem] font-semibold text-amber-ink">{o.note}</span>}
                </span>
              </li>
            ))}
          </ul>
          <div id={statusId} role="status" aria-live="polite" className={cx('flex flex-wrap items-center gap-x-3 gap-y-1 px-4', msg || showCredit ? 'pt-1 pb-3' : 'h-0')}>
            {(status === 'loading' || (locating && !locating.failed)) && <Loader2 aria-hidden className="spin size-5 text-brand" />}
            {msg && (
              <span className={cx('text-[0.9375rem] leading-snug', locating?.failed ? 'font-bold text-amber-ink' : 'text-ink-2', !locating && status === 'done' && results.length > 0 && 'sr-only')}>
                {msg}
              </span>
            )}
            {(status === 'error' || status === 'timeout') && (
              <button type="button" onClick={() => setRetry((n) => n + 1)} className="inline-flex min-h-12 items-center gap-1.5 rounded-xl px-3 font-bold text-brand-dark hover:bg-tint">
                <RotateCw aria-hidden className="size-4" /> Try again
              </button>
            )}
            {showCredit && (activeProvider.id === 'google'
              ? (
                // Google's text attribution rules: "Google Maps" unchanged and untranslated, Roboto or sans-serif at
                // weight 400, gray #5E5E5E, 12–16 px (fixed px, so the app's text-size setting can't push it past 16).
                <span translate="no" className="ml-auto text-[14px] font-normal tracking-normal whitespace-nowrap text-[#5E5E5E]" style={{ fontFamily: 'Roboto, sans-serif' }}>
                  {activeProvider.attribution.text}
                </span>
              )
              : (
                <a href={activeProvider.attribution.href} target="_blank" rel="noreferrer" className="ml-auto text-[0.8125rem] text-ink-2 underline underline-offset-2">
                  {activeProvider.attribution.text}
                </a>
              ))}
          </div>
        </div>
      )}

      {place?.located && !error && (
        <p className="mt-2 flex items-start gap-1.5 text-[0.9375rem] leading-snug text-brand-dark">
          <CheckCircle2 aria-hidden className="mt-0.5 size-4 shrink-0" />
          <span>Located{place.noHouseNumber ? ' (no house number in map data — add entrance details later)' : ''}</span>
        </p>
      )}
      {place && !place.located && (
        <p className="mt-2 flex items-start gap-1.5 text-[0.9375rem] leading-snug text-amber-ink">
          <AlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0" />
          <span>Address not located. You can still book this ride, but without a map or journey estimate.</span>
        </p>
      )}
      {error && <p id={`${id}-err`} className="mt-2 text-[0.9375rem] leading-snug font-bold text-red-ink">{error}</p>}
    </div>
  )
}
