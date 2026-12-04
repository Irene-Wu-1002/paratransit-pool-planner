import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, Pencil, Trash2, Repeat, Info, CheckCircle2, Users } from 'lucide-react'
import { useStore, navigate, goBack, SAMPLE_TRIP_ID } from '../lib/store'
import { formatDate, formatTime, isPastTrip, NY_TZ } from '../lib/time'
import { fetchRoute, pairKey } from '../lib/routing'
import { PICKUP_WINDOW_MIN, pickupPlan, timeAt } from '../lib/pickup'
import { currentPool } from '../lib/pool'
import { usePool, type MatchState } from '../lib/usePool'
import LateNote from '../components/LateNote'
import RoutePreview, { RouteDisclosure, matchSummary, type RouteStatus } from '../components/RoutePreview'
import CancelRide, { canCancel } from '../components/CancelRide'
import { Button, Card, ConfirmDialog, SharingPoints, StatusPill } from '../components/ui'
import { NeedsList, Row, Stops } from './Planner'
import { placeTitle, upcomingTrips } from './Home'
import type { Trip } from '../lib/types'

/** Only the sample ride is matched here. Every other booked ride keeps the pickup it was booked with. */
function useSampleMatch(t: Trip | undefined) {
  const { patchTrip } = useStore()
  const open = t?.id === SAMPLE_TRIP_ID && !currentPool(t) && !isPastTrip(t.date, t.time) ? t : null
  const { pool, state, retry } = usePool(open)
  useEffect(() => { if (open && pool) patchTrip(open.id, { pool }) }, [open?.id, pool])
  const match: MatchState = t && currentPool(t) ? 'ready' : open ? state : 'idle'
  return { match, retry }
}

export default function TripDetail({ id }: { id: string }) {
  const { s, editTrip, removeTrip, patchTrip, startDraft, announce } = useStore()
  const t = s.trips.find((x) => x.id === id)
  const [confirm, setConfirm] = useState(false)
  const [rs, setRs] = useState<RouteStatus>('idle')
  const h = useRef<HTMLHeadingElement>(null)
  const { match, retry } = useSampleMatch(t)

  useEffect(() => {
    let active = true
    if (t?.origin && t.dest && pairKey(t.origin, t.dest) && t.route?.key !== pairKey(t.origin, t.dest)) {
      setRs('loading')
      fetchRoute(t.origin, t.dest).then(r => { if(active) { patchTrip(t.id, {route:r}); setRs('idle') } }).catch(() => { if(active) setRs('error') })
    }
    return () => { active = false }
  }, [t?.id, t?.origin?.lat, t?.origin?.lon, t?.dest?.lat, t?.dest?.lon])

  if (!t) {
    return (
      <div className="mx-auto w-full max-w-2xl px-4 pt-6 sm:px-6">
        <h1 ref={h} tabIndex={-1} className="text-[2rem] font-extrabold outline-none">Ride not found</h1>
        <p className="text-ink-2">It may have been removed.</p>
        <Button onClick={() => navigate('trips')}>Go to My trips</Button>
      </div>
    )
  }
  const past = isPastTrip(t.date, t.time)
  const cancellable = canCancel(t)
  const calc = () => {
    if (!t.origin || !t.dest) return
    setRs('loading')
    fetchRoute(t.origin, t.dest)
      .then((r) => { patchTrip(t.id, { route: r }); setRs('idle'); announce('Journey estimate ready') })
      .catch(() => setRs('error'))
  }
  const edit = () => { editTrip(t.id); navigate('plan/1') }
  const ret = () => {
    startDraft({
      originText: t.destText, origin: t.dest, destText: t.originText, dest: t.origin,
      date: t.date, timeMode: 'depart', mobility: t.mobility, companions: t.companions, serviceAnimal: t.serviceAnimal,
      route: null,
    })
    navigate('plan/1')
  }

  return (
    <div className="mx-auto w-full max-w-2xl px-4 pt-6 pb-12 sm:px-6 md:pt-0">
      <div className="hidden pb-3 md:block md:pt-3">
        <Button kind="ghost" className="-ml-3 px-3" onClick={() => goBack('trips')} icon={<ArrowLeft aria-hidden className="size-6" />}>My trips</Button>
      </div>
      <p className="m-0 font-bold text-brand-dark">{formatDate(t.date)}</p>
      <h1 ref={h} tabIndex={-1} className="mt-1 mb-3 text-[2rem] leading-tight font-extrabold tracking-[-0.02em] break-words outline-none">
        Ride status
      </h1>
      <p className="mt-0 mb-5 text-[1.25rem] font-bold">To {placeTitle(t, 'dest')}</p>
      {t.booking ? <BookingStatus t={t} /> : past ? <p className="m-0 font-semibold text-ink-2">This trip date has passed.</p> : (
        <div className="rounded-2xl border border-[#EBCB8B] bg-amber-soft p-4">
          <StatusPill>Not booked</StatusPill>
          <p className="mt-2 mb-0 font-semibold text-amber-ink">This ride isn't booked yet. Choose Modify booking, check the details, then confirm to book it.</p>
        </div>
      )}

      <div className="mt-5 grid gap-3 sm:grid-cols-2"><Button onClick={edit} icon={<Pencil aria-hidden className="size-5" />}>Modify booking</Button><CancelRide t={t} dest={placeTitle(t, 'dest')} beforeCancel={() => navigate('trips', { replace: true })} /><Button kind="secondary" className={cancellable ? 'sm:col-span-2' : undefined} onClick={() => navigate('shared/' + t.id)} icon={<Users aria-hidden className="size-5" />}>Shared-ride information</Button></div>
      <div className="mt-6 space-y-5">
        {/* Where, when and travel needs in one card; the map sits behind Show with the journey time in its title. */}
        <Card>
          <h2 className="mt-0 mb-3 text-[1.25rem] font-bold">Trip details</h2>
          <Stops d={t} />
          <dl className="mt-5 mb-0 grid gap-3 border-t border-line pt-4">
            <Row k="Date" v={formatDate(t.date)} />
            <Row k={t.timeMode === 'arrive' ? 'Arrive by' : 'Pick up at'} v={formatTime(t.time)} />
            {t.appointment && <Row k="Appointment" v={formatTime(t.appointment)} />}
          </dl>
          <div className="mt-5 border-t border-line pt-4"><NeedsList d={t} /></div>
        </Card>
        <RouteDisclosure t={t} status={rs} onCalculate={calc} match={match} onMatch={retry} />
        <p className="m-0 flex items-start gap-2 text-[0.9375rem] text-ink-2">
          <Info aria-hidden className="mt-0.5 size-4 shrink-0" /> Last updated {new Date(t.updatedAt).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: NY_TZ, timeZoneName: 'short' })}
        </p>
        <Button kind="secondary" block onClick={ret} icon={<Repeat aria-hidden className="size-5" />}>Book return trip</Button>
        {!cancellable && <Button kind="danger" block onClick={() => setConfirm(true)} icon={<Trash2 aria-hidden className="size-5" />}>Remove from My trips</Button>}
      </div>
      <ConfirmDialog
        open={confirm}
        title="Remove this ride?"
        body={<>Your ride to {placeTitle(t, 'dest')} on {formatDate(t.date, { month: 'long', day: 'numeric' })} will be removed from My trips.</>}
        confirmLabel="Remove"
        cancelLabel="Keep ride"
        onCancel={() => setConfirm(false)}
        onConfirm={() => { setConfirm(false); navigate('trips', { replace: true }); removeTrip(t.id) }}
      />
    </div>
  )
}


export function BookingStatus({t}: {t: Trip}) {
  const { pickup, arrival } = pickupPlan(t, t.booking?.soonestPickup)
  const pool = currentPool(t)
  return <section aria-label="Booking status" className="rounded-2xl border border-tint-2 bg-tint p-5 sm:p-6">
    <div className="flex items-center gap-3"><CheckCircle2 aria-hidden className="size-8 shrink-0 text-brand" /><div><p className="m-0 text-[1.375rem] font-extrabold text-brand-dark">{t.booking?.status === 'updated' ? 'Booking updated' : 'Ride confirmed'}</p><p className="m-0 text-[0.9375rem] text-ink-2">Booking {t.booking?.reference}</p></div></div>
    <div className="mt-5 grid gap-4 sm:grid-cols-2"><div className="rounded-2xl bg-white p-4"><p className="m-0 text-[0.9375rem] font-semibold text-ink-2">Pickup window</p><p className="mt-1 mb-0 text-[1.25rem] font-extrabold">{timeAt(t,pickup)} – {timeAt(t,pickup+PICKUP_WINDOW_MIN)}</p></div><div className="rounded-2xl bg-white p-4"><p className="m-0 text-[0.9375rem] font-semibold text-ink-2">Estimated arrival</p><p className="mt-1 mb-0 text-[1.25rem] font-extrabold">{timeAt(t,arrival-5)} – {timeAt(t,arrival)}</p></div></div>
    <LateNote t={t} soonest={t.booking?.soonestPickup} className="mt-4" />
    {pool && <p className="mt-4 mb-0 flex items-center gap-2 text-[1rem] font-bold text-brand-dark"><Users aria-hidden className="size-5 shrink-0" /> {matchSummary(pool)}</p>}
    <p className="mt-4 mb-0 text-[1rem] font-semibold">{t.entrance ? 'Meet at: ' + t.entrance : 'Please be ready at your pickup address.'}</p>
    <p className="mt-3 mb-0 text-[0.9375rem] text-ink-2">Times are estimates and may change with traffic.</p>
  </section>
}
export function SharedRideInfo({id}: {id?: string}) {
  const {s, patchTrip} = useStore()
  const t = id ? s.trips.find(x => x.id === id) : upcomingTrips(s.trips).find(x => x.booking)
  const [rs, setRs] = useState<RouteStatus>('idle')
  const { match, retry } = useSampleMatch(t)
  const calculate = () => {
    if(!t?.origin || !t.dest) return
    setRs('loading')
    fetchRoute(t.origin,t.dest).then(route => {patchTrip(t.id,{route});setRs('idle')}).catch(() => setRs('error'))
  }
  return <div className="mx-auto w-full max-w-2xl px-4 pt-6 pb-12 sm:px-6 md:pt-0">
    <div className="hidden pb-3 md:block md:pt-3">
      <Button kind="ghost" className="-ml-3 px-3" onClick={() => navigate(id ? 'trip/' + id : '')} icon={<ArrowLeft aria-hidden className="size-6" />}>{id ? 'Ride status' : 'Home'}</Button>
    </div>
    <h1 tabIndex={-1} className="mt-0 mb-5 text-[2rem] leading-tight font-extrabold outline-none">Shared-ride information</h1>
    <Card><h2 className="mt-0 mb-3 text-[1.25rem] font-bold">What to expect</h2><div className="text-[1.0625rem] leading-relaxed"><SharingPoints /></div></Card>
    {t && <Card className="mt-5"><h2 className="mt-0 mb-1 text-[1.25rem] font-bold">Your upcoming ride</h2><p className="mt-0 mb-4 text-ink-2">{formatDate(t.date)} · To {placeTitle(t,'dest')}</p><Stops d={t} /><div className="mt-4"><RoutePreview t={t} status={rs} onCalculate={calculate} match={match} onMatch={retry} /></div></Card>}
    {t && <Button block className="mt-6" onClick={() => navigate('trip/' + t.id)}>View ride status</Button>}
  </div>
}
