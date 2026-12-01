import { CalendarPlus } from 'lucide-react'
import { useStore, navigate } from '../lib/store'
import { isPastTrip } from '../lib/time'
import { Button, Card } from '../components/ui'
import { TripCard, upcomingTrips } from './Home'

export default function Trips() {
  const { s, startDraft } = useStore()
  const up = upcomingTrips(s.trips)
  const past = s.trips.filter((t) => isPastTrip(t.date, t.time)).sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time))
  const plan = () => { if (!s.draft) startDraft(); navigate('plan/1') }
  return (
    <div className="mx-auto w-full max-w-2xl px-4 pt-2 pb-10 md:pt-6 sm:px-6">
      <h1 tabIndex={-1} className="mt-0 mb-2 outline-none text-[2rem] leading-tight font-extrabold tracking-[-0.02em]">My trips</h1>
      <p className="mt-0 mb-6 text-ink-2">View your upcoming rides, check their status, or make changes.</p>
      {s.trips.length === 0 ? (
        <Card className="text-center">
          <span aria-hidden className="mx-auto grid size-14 place-items-center rounded-2xl bg-mint text-teal"><CalendarPlus className="size-7" /></span>
          <h2 className="mt-4 mb-1 text-[1.375rem] font-bold">No rides yet</h2>
          <p className="mt-0 mb-5 text-ink-2">Your bookings will appear here.</p>
          <Button onClick={plan}>Book a ride</Button>
        </Card>
      ) : (
        <div className="space-y-8">
          <section aria-labelledby="up-h">
            <h2 id="up-h" className="mt-0 mb-3 text-[1.375rem] font-bold">Upcoming</h2>
            {up.length ? <ul className="m-0 list-none space-y-3 p-0">{up.map((t) => <li key={t.id}><TripCard t={t} /></li>)}</ul> : <p className="m-0 text-ink-2">No upcoming rides.</p>}
          </section>
          {past.length > 0 && (
            <section aria-labelledby="past-h">
              <h2 id="past-h" className="mt-0 mb-3 text-[1.375rem] font-bold">Past</h2>
              <ul className="m-0 list-none space-y-3 p-0">{past.map((t) => <li key={t.id}><TripCard t={t} /></li>)}</ul>
            </section>
          )}
          <Button kind="secondary" block onClick={plan} icon={<CalendarPlus aria-hidden className="size-5" />}>Book another ride</Button>
        </div>
      )}
    </div>
  )
}
