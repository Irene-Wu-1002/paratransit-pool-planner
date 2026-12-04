import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import type { Draft, Prefs, SavedPlace, Store, Trip, TripFields, TravelNeeds } from './types'

import { nyNow } from './time'
import { samePickup, soonestPickup } from './pickup'
export const STORE_KEY = 'paratransit-pool:planner:v1'
/** Study sessions open with ?study=<id> in the hash URL (e.g. #/?study=P01); navigate() keeps it on every route. */
export const studyIdOf = (params: URLSearchParams) => (params.get('study') ?? '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40)
export function storeKeyFor(params: URLSearchParams) {
  const id = studyIdOf(params)
  return id ? 'paratransit-pool:e2:' + (params.get('nav') === 'original' ? 'original' : 'improved') + ':' + id : STORE_KEY
}
/** True only in a study session, so research tools stay out of riders' everyday screens. */
export function useStudyMode() { return !!studyIdOf(useLocation().query) }
export function useNavigationVariant() { return useLocation().query.get('nav') === 'original' ? 'original' : 'improved' }

export const uid = () => Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4)

/** The sample ride every rider starts with. It has no match until it is first opened. */
export const SAMPLE_TRIP_ID = 'e2-upcoming-ride'
export function upcomingFixture(): Trip {
  const dt = new Date(nyNow().date + 'T12:00:00Z'); dt.setUTCDate(dt.getUTCDate() + 1)
  return { ...blankDraft(), id: SAMPLE_TRIP_ID, date: dt.toISOString().slice(0,10),
    originText: '546 Main Street, Roosevelt Island, New York, NY',
    origin: { name: 'Roosevelt Island Senior Center', label: '546 Main Street, New York, NY 10044', lat: 40.7615, lon: -73.9497, located: true },
    destText: '525 East 68th Street, New York, NY 10065',
    dest: { name: 'Weill Cornell Medical Center', label: '525 East 68th Street, New York, NY 10065', lat: 40.7649, lon: -73.9542, located: true },
    time: '09:00', appointment: '09:30', entrance: 'Main entrance', mobility: 'walker',
    booking: { reference: 'PP-612001', status: 'confirmed' }, createdAt: Date.now(), updatedAt: Date.now() }
}
const fresh = (): Store => ({ version: 1, e2Ready: true, prefs: { name: '', text: 'standard', usualNeeds: null }, places: [], trips: [upcomingFixture()], draft: null })

function load(storageKey = STORE_KEY): Store {
  try {
    const raw = localStorage.getItem(storageKey)
    if (!raw) return fresh()
    const s = JSON.parse(raw)
    if (s?.version !== 1) return fresh()
    return {
      ...fresh(),
      ...s,
      prefs: { ...fresh().prefs, ...s.prefs, usualNeeds: readUsualNeeds(s.prefs?.usualNeeds) },
      places: Array.isArray(s.places) ? s.places : [],
      e2Ready: true,
      trips: [...(Array.isArray(s.trips) ? s.trips : []), ...(!s.e2Ready && !(s.trips ?? []).some((t: Trip) => t.id === SAMPLE_TRIP_ID) ? [upcomingFixture()] : [])],
    }
  } catch {
    return fresh()
  }
}

export function blankDraft(): Draft {
  return {
    id: uid(), editing: false,
    originText: '', origin: null, destText: '', dest: null,
    date: '', timeMode: 'arrive', time: '', appointment: '',
    entrance: '', unit: '', instructions: '',
    mobility: 'none', companions: 0, serviceAnimal: false, notes: '', route: null,
  }
}

/** Copy just the reusable fields so saved defaults never share mutable trip state. */
export function travelNeedsOf(d: TravelNeeds): TravelNeeds {
  return {
    mobility: d.mobility, companions: d.companions, serviceAnimal: d.serviceAnimal,
    entrance: d.entrance, unit: d.unit, instructions: d.instructions, notes: d.notes,
  }
}

/** Older stores remain opt-out; malformed preference values cannot break the form. */
export function readUsualNeeds(value: unknown): TravelNeeds | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const n = value as Partial<TravelNeeds>
  if (!['mobility', 'companions', 'serviceAnimal', 'entrance', 'unit', 'instructions', 'notes'].some((key) => Object.prototype.hasOwnProperty.call(value, key))) return null
  const text = (v: unknown, max: number) => typeof v === 'string' ? v.slice(0, max) : ''
  return {
    mobility: n.mobility === 'walker' || n.mobility === 'wheelchair' ? n.mobility : 'none',
    companions: typeof n.companions === 'number' && Number.isInteger(n.companions) && n.companions >= 0 && n.companions <= 4 ? n.companions : 0,
    serviceAnimal: n.serviceAnimal === true,
    entrance: text(n.entrance, 120), unit: text(n.unit, 40),
    instructions: text(n.instructions, 300), notes: text(n.notes, 500),
  }
}

export function sameTravelNeeds(a: TravelNeeds, b: TravelNeeds) {
  return a.mobility === b.mobility && a.companions === b.companions && a.serviceAnimal === b.serviceAnimal &&
    a.entrance === b.entrance && a.unit === b.unit && a.instructions === b.instructions && a.notes === b.notes
}

/** Explicit fields win over defaults, including empty strings and false. */
export function draftWithUsualNeeds(prefs: Prefs, patch?: Partial<Draft>): Draft {
  return { ...blankDraft(), ...(readUsualNeeds(prefs.usualNeeds) ?? {}), ...patch }
}

const fieldsOf = (d: TripFields): TripFields => ({
  booking: d.booking, id: d.id, originText: d.originText, origin: d.origin, destText: d.destText, dest: d.dest,
  date: d.date, timeMode: d.timeMode, time: d.time, appointment: d.appointment,
  entrance: d.entrance, unit: d.unit, instructions: d.instructions,
  mobility: d.mobility, companions: d.companions, serviceAnimal: d.serviceAnimal, notes: d.notes, route: d.route, pool: d.pool,
})

export interface Toast { id: number; text: string; action?: { label: string; run: () => void } }

interface Api {
  s: Store
  update: (fn: (s: Store) => Store) => void
  setDraft: (patch: Partial<Draft> | null) => void
  startDraft: (d?: Partial<Draft>) => Draft
  editTrip: (id: string) => void
  saveDraft: (patch?: Partial<Draft>) => string | null
  removeTrip: (id: string, doneText?: string) => void
  patchTrip: (id: string, patch: Partial<Trip>) => void
  setPrefs: (p: Partial<Prefs>) => void
  saveUsualNeeds: (needs: TravelNeeds) => void
  removeUsualNeeds: () => void
  addPlace: (p: Omit<SavedPlace, 'id'>) => void
  removePlace: (id: string) => void
  toast: Toast | null
  showToast: (text: string, action?: Toast['action']) => void
  dismissToast: () => void
  announce: (msg: string) => void
  liveMsg: string
  resetAll: () => void
}

const StoreCtx = createContext<Api>(null as any)
export const useStore = () => useContext(StoreCtx)

export function StoreProvider({ children, storageKey = STORE_KEY }: { children: ReactNode; storageKey?: string }) {
  const [s, setS] = useState<Store>(() => load(storageKey))
  const ref = useRef(s)
  ref.current = s
  const [toast, setToast] = useState<Toast | null>(null)
  const [liveMsg, setLive] = useState('')

  useEffect(() => {
    try { localStorage.setItem(storageKey, JSON.stringify(s)) } catch {}
  }, [s, storageKey])

  const update = useCallback((fn: (s: Store) => Store) => {
    setS((prev) => {
      const n = fn(prev)
      ref.current = n
      return n
    })
  }, [])

  const announce = useCallback((m: string) => {
    setLive('')
    setTimeout(() => setLive(m), 50)
  }, [])
  const showToast = useCallback((text: string, action?: Toast['action']) => {
    setToast({ id: Date.now(), text, action })
    announce(text)
  }, [announce])

  const api: Api = {
    s, update, toast, showToast, announce, liveMsg,
    dismissToast: () => setToast(null),
    setDraft: (patch) => update((x) => ({ ...x, draft: patch === null ? null : { ...(x.draft ?? draftWithUsualNeeds(x.prefs)), ...patch } })),
    startDraft: (d) => {
      const nd = draftWithUsualNeeds(ref.current.prefs, d)
      update((x) => ({ ...x, draft: nd }))
      return nd
    },
    editTrip: (id) => update((x) => {
      const t = x.trips.find((y) => y.id === id)
      return t ? { ...x, draft: { ...fieldsOf(t), editing: true } } : x
    }),
    // Upserts by draft id, so repeated taps can never create duplicate trips.
    saveDraft: (patch) => {
      if (!ref.current.draft) return null
      const d = { ...ref.current.draft, ...patch }
      const now = Date.now()
      update((x) => {
        const existing = x.trips.find((t) => t.id === d.id)
        const trip: Trip = { ...fieldsOf(d), booking: { reference: existing?.booking?.reference ?? 'PP-' + d.id.slice(-6).toUpperCase(), status: existing?.booking ? 'updated' : 'confirmed', soonestPickup: existing?.booking && samePickup(existing, d) ? existing.booking.soonestPickup : soonestPickup(new Date(now)) }, createdAt: existing?.createdAt ?? now, updatedAt: now }
        const trips = existing ? x.trips.map((t) => (t.id === d.id ? trip : t)) : [...x.trips, trip]
        return { ...x, trips, draft: null }
      })
      return d.id
    },
    removeTrip: (id, doneText = 'Ride removed') => {
      const idx = ref.current.trips.findIndex((t) => t.id === id)
      const trip = ref.current.trips[idx]
      if (!trip) return
      // Unsaved changes to this ride go with it; confirming them later would book the cancelled ride again.
      const edits = ref.current.draft?.id === id ? ref.current.draft : null
      update((x) => ({ ...x, trips: x.trips.filter((t) => t.id !== id), draft: x.draft?.id === id ? null : x.draft }))
      showToast(doneText, {
        label: 'Undo',
        run: () => {
          update((x) => {
            if (x.trips.some((t) => t.id === id)) return x
            const trips = [...x.trips]
            trips.splice(Math.min(idx, trips.length), 0, trip)
            return { ...x, trips, draft: x.draft ?? edits }
          })
          setToast(null)
          announce('Ride restored')
        },
      })
    },
    patchTrip: (id, patch) => update((x) => ({ ...x, trips: x.trips.map((t) => (t.id === id ? { ...t, ...patch } : t)) })),
    setPrefs: (p) => update((x) => ({ ...x, prefs: { ...x.prefs, ...p } })),
    saveUsualNeeds: (needs) => {
      const snapshot = readUsualNeeds(travelNeedsOf(needs))
      if (!snapshot) return
      update((x) => ({ ...x, prefs: { ...x.prefs, usualNeeds: snapshot } }))
      showToast('Usual travel needs saved')
    },
    removeUsualNeeds: () => {
      const previous = ref.current.prefs.usualNeeds
      if (!previous) return
      update((x) => ({ ...x, prefs: { ...x.prefs, usualNeeds: null } }))
      showToast('Saved travel needs removed', {
        label: 'Undo',
        run: () => {
          update((x) => ({ ...x, prefs: { ...x.prefs, usualNeeds: travelNeedsOf(previous) } }))
          setToast(null)
          announce('Usual travel needs restored')
        },
      })
    },
    addPlace: (p) => update((x) => ({ ...x, places: [...x.places, { ...p, id: uid() }] })),
    removePlace: (id) => update((x) => ({ ...x, places: x.places.filter((p) => p.id !== id) })),
    resetAll: () => { update(() => fresh()) },
  }
  return <StoreCtx.Provider value={api}>{children}</StoreCtx.Provider>
}

// ---------- navigation (hash routes so browser Back works) ----------
export interface Loc { path: string[]; query: URLSearchParams }
const parse = (): Loc => {
  const h = window.location.hash.replace(/^#\/?/, '')
  const [p, q] = h.split('?')
  return { path: p.split('/').filter(Boolean), query: new URLSearchParams(q ?? '') }
}
let depth = 0
export function useLocation() {
  const [loc, setLoc] = useState(parse)
  useEffect(() => {
    const on = () => setLoc(parse())
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  return loc
}
export function navigate(to: string, opts: { replace?: boolean } = {}) {
  const [path, search = ''] = to.replace(/^\//, '').split('?')
  const params = new URLSearchParams(search)
  const current = new URLSearchParams(window.location.hash.split('?')[1] ?? '')
  if(current.get('nav') === 'original') params.set('nav', 'original')
  if(current.get('study')) params.set('study', current.get('study')!)
  const hash = '#/' + path + (params.size ? '?' + params.toString() : '')
  if (opts.replace) {
    history.replaceState(history.state, '', hash)
    window.dispatchEvent(new HashChangeEvent('hashchange'))
  } else {
    depth++
    window.location.hash = hash
  }
}
/** Goes back within the app, or to `fallback` when there is no in-app history. */
export function goBack(fallback = '') {
  if (depth > 0) {
    depth--
    history.back()
  } else navigate(fallback, { replace: true })
}
