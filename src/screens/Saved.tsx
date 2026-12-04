import { useEffect, useRef } from 'react'
import { CheckCircle2 } from 'lucide-react'
import { useStore, navigate } from '../lib/store'
import { formatDate, formatTime } from '../lib/time'
import LateNote from '../components/LateNote'
import CancelRide from '../components/CancelRide'
import { Button, Card, StatusPill } from '../components/ui'
import { placeTitle } from './Home'
import { Stops } from './Planner'

export default function Saved({ id }: { id: string }) {
  const { s } = useStore()
  const t = s.trips.find((x) => x.id === id)
  const h = useRef<HTMLHeadingElement>(null)
  useEffect(() => { if (!t) navigate('trips', { replace: true }) }, [t])
  if (!t) return null
  return (
    <div className="mx-auto w-full max-w-2xl px-4 pt-6 pb-12 md:pt-8 sm:px-6">
      <div className="fade-up text-center">
        <span aria-hidden className="mx-auto grid size-20 place-items-center rounded-full bg-tint text-brand ring-8 ring-tint/50">
          <CheckCircle2 className="size-11" strokeWidth={2.2} />
        </span>
        <h1 ref={h} tabIndex={-1} className="mt-5 mb-3 text-[2.125rem] leading-tight font-extrabold tracking-[-0.02em] outline-none">{t.booking?.status === 'updated' ? 'Booking updated' : 'Ride confirmed'}</h1>
        <StatusPill>{t.booking?.reference}</StatusPill>
        <p className="mx-auto mt-3 mb-0 max-w-sm text-[1.125rem] font-semibold">{t.booking?.status === 'updated' ? 'Your changes are saved. Check your pickup window in Ride status.' : 'Your ride is booked. Check your pickup window in Ride status.'}</p>
      </div>
      <Card className="mt-7">
        <p className="mt-0 mb-1 font-bold text-brand-dark">{formatDate(t.date)}</p>
        <p className="mt-0 mb-4 text-[1.25rem] font-extrabold">{t.timeMode === 'arrive' ? 'Arrive by' : 'Pick up at'} {formatTime(t.time)}{t.appointment ? ` · Appointment ${formatTime(t.appointment)}` : ''}</p>
        <Stops d={t} />
        <LateNote t={t} soonest={t.booking?.soonestPickup} className="mt-4" />
      </Card>
      <div className="mt-6 grid gap-3">
        <Button onClick={() => navigate(`trip/${t.id}`, { replace: true })}>View ride status</Button>
        <Button kind="secondary" onClick={() => navigate('', { replace: true })}>Back to Home</Button>
        <CancelRide t={t} dest={placeTitle(t, 'dest')} beforeCancel={() => navigate('trips', { replace: true })} />
      </div>
    </div>
  )
}
