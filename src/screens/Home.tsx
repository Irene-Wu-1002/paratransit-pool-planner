import { MapPin, Search, CalendarDays, Star, Type, CircleHelp, ChevronRight, ArrowRight } from 'lucide-react'
import { useStore, navigate, useNavigationVariant } from '../lib/store'
import { greeting, todayLong, formatDate, formatTime, isPastTrip } from '../lib/time'
import { Brand, Button, Card, SharingInfo, StatusPill, SectionTitle } from '../components/ui'
import type { SavedPlace, Trip } from '../lib/types'

export const upcomingTrips = (trips: Trip[]) =>
  trips.filter((t) => !isPastTrip(t.date, t.time)).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))

export const placeTitle = (t: { originText: string; origin: any; destText: string; dest: any }, which: 'origin' | 'dest') =>
  which === 'origin' ? t.origin?.name ?? t.originText.split(',')[0] : t.dest?.name ?? t.destText.split(',')[0]

export default function Home() {
  const navigationVariant = useNavigationVariant()
  const { s, startDraft, setDraft, editTrip } = useStore()
  const next = upcomingTrips(s.trips)[0]
  const d = s.draft

  const planTo = (sp?: SavedPlace, toField = false) => {
    if (sp) {
      if (d && !d.editing) setDraft({ destText: sp.text, dest: sp.place, route: null })
      else startDraft({ destText: sp.text, dest: sp.place })
      navigate('plan/1')
    } else {
      if (!d || d.editing) startDraft()
      navigate(toField ? 'plan/1?focus=dest' : 'plan/1')
    }
  }

  return (
    <div className="mx-auto w-full max-w-2xl space-y-8 px-4 pt-2 pb-10 sm:px-6 md:pt-6">
      <header className="md:hidden"><Brand /></header>
      <div>
        <p className="m-0 text-[1rem] font-semibold text-ink-2">{todayLong()}</p>
        <h1 tabIndex={-1} className="mt-1 mb-0 outline-none text-[2.125rem] leading-[1.1] font-extrabold tracking-[-0.02em] break-words">{greeting(s.prefs.name)}</h1>
        <p className="mt-2 mb-0 text-ink-2">Book your next ride, check its status, and manage your journey in one place.</p>
      </div>

      <section aria-labelledby="where-h" className="relative overflow-hidden rounded-[2rem] border border-mint-2 bg-gradient-to-br from-[#E3F2EE] via-[#EEF6F3] to-white p-5 shadow-card sm:p-7">
        <svg aria-hidden viewBox="0 0 200 120" className="pointer-events-none absolute -top-2 -right-6 w-52 opacity-60">
          <path d="M10 110 C 60 110, 70 60, 110 55 S 170 20, 190 10" fill="none" stroke="#9ED4C8" strokeWidth="3" strokeDasharray="2 9" strokeLinecap="round" />
          <circle cx="190" cy="10" r="6" fill="#9ED4C8" />
        </svg>
        <h2 id="where-h" className="relative m-0 max-w-[16ch] text-[1.75rem] leading-tight font-extrabold tracking-[-0.015em]">Where would you like to go?</h2>
        {d && (d.originText || d.destText) ? (
          <div className="relative mt-5 rounded-2xl border border-line bg-white p-4">
            <p className="m-0 text-[0.9375rem] font-bold text-teal-dark">{d.editing ? 'Changes not saved yet' : 'Booking in progress'}</p>
            <p className="mt-1 mb-3 font-bold break-words">{d.destText ? `To ${placeTitle(d, 'dest')}` : `From ${placeTitle(d, 'origin')}`}</p>
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => navigate('plan/1')} icon={<ArrowRight aria-hidden className="size-5" />} className="flex-row-reverse">Continue</Button>
              <Button kind="ghost" onClick={() => setDraft(null)}>Discard</Button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => planTo(undefined, true)}
            className="relative mt-5 flex min-h-16 w-full items-center gap-3 rounded-2xl border border-line-strong bg-white px-4 text-left text-[1.125rem] text-ink-2 shadow-sm hover:border-teal"
          >
            <Search aria-hidden className="size-6 shrink-0 text-teal" />
            <span className="min-w-0 flex-1">Search for an address or place</span>
          </button>
        )}
        {s.places.length > 0 && (
          <div className="relative mt-4">
            <p className="m-0 mb-2 text-[0.9375rem] font-bold text-ink-2">Your places</p>
            <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
              {s.places.slice(0, 6).map((p) => (
                <li key={p.id}>
                  <button type="button" onClick={() => planTo(p)} aria-label={`Book a ride to ${p.nickname}`} className="inline-flex min-h-12 items-center gap-2 rounded-full border border-line-strong bg-white px-4 font-bold hover:border-teal hover:bg-mint">
                    <Star aria-hidden className="size-4 text-teal" /> {p.nickname}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
        {!(d && (d.originText || d.destText)) && (
          <Button block className="relative mt-5" onClick={() => planTo()} icon={<MapPin aria-hidden className="size-5" />}>Book a ride</Button>
        )}
      </section>

      {next && (
        <section aria-labelledby="next-h">
          <SectionTitle action={<Button kind="ghost" className="-mr-3 min-h-12 px-3 text-[1rem]" onClick={() => navigate('trips')}>All trips</Button>}>
            <span id="next-h">Your next ride</span>
          </SectionTitle>
          <TripCard t={next} />
        </section>
      )}

      <section aria-labelledby="short-h">
        <SectionTitle><span id="short-h">Shortcuts</span></SectionTitle>
        <div className="grid grid-cols-1 gap-3 min-[400px]:grid-cols-2">
          {navigationVariant === 'improved' ? <>
            <Shortcut icon={<CalendarDays aria-hidden className="size-6" />} label="Ride status" onClick={() => navigate(next ? 'trip/' + next.id : 'trips')} />
            <Shortcut icon={<ArrowRight aria-hidden className="size-6" />} label="Modify booking" onClick={() => { if(next) { editTrip(next.id); navigate('plan/1') } else navigate('trips') }} />
            <Shortcut icon={<MapPin aria-hidden className="size-6" />} label="Shared-ride information" onClick={() => navigate('shared')} />
            <Shortcut icon={<CalendarDays aria-hidden className="size-6" />} label="My trips" onClick={() => navigate('trips')} />
          </> : <>
          <Shortcut icon={<CalendarDays aria-hidden className="size-6" />} label="My trips" onClick={() => navigate('trips')} />
          <Shortcut icon={<Star aria-hidden className="size-6" />} label="Saved places" onClick={() => navigate('account?section=places')} />
          <Shortcut icon={<Type aria-hidden className="size-6" />} label="Text size" onClick={() => navigate('account?section=text')} />
          <Shortcut icon={<CircleHelp aria-hidden className="size-6" />} label="Help" onClick={() => navigate('help')} />
          </>}
        </div>
      </section>

      <SharingInfo />
      <Button kind="secondary" block onClick={() => navigate('shared')}>Shared-ride information</Button>
    </div>
  )
}

function Shortcut({ icon, label, onClick }: { icon: React.ReactNode; label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="flex min-h-16 items-center gap-3 rounded-2xl border border-line bg-white px-4 py-3 text-left font-bold shadow-card hover:border-teal">
      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-mint text-teal">{icon}</span>
      <span className="min-w-0 flex-1 break-words">{label}</span>
      <ChevronRight aria-hidden className="size-5 shrink-0 text-ink-2" />
    </button>
  )
}

export function TripCard({ t }: { t: Trip }) {
  const past = isPastTrip(t.date, t.time)
  return (
    <Card as="article" className="p-0 sm:p-0">
      <button type="button" onClick={() => navigate(`trip/${t.id}`)} className="block w-full rounded-3xl p-5 text-left hover:bg-canvas/60 sm:p-6" aria-label={`Ride to ${placeTitle(t, 'dest')}, ${formatDate(t.date)}. Open details.`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="m-0 text-[1rem] font-bold text-teal-dark">{formatDate(t.date, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })}</p>
          {past ? <span className="text-[0.9375rem] font-semibold text-ink-2">Past</span> : <StatusPill>{t.booking ? (t.booking.status === 'updated' ? 'Booking updated' : 'Confirmed') : 'Not booked'}</StatusPill>}
        </div>
        <p className="mt-2 mb-0 text-[1.375rem] leading-tight font-extrabold break-words">{placeTitle(t, 'dest')}</p>
        <p className="mt-1 mb-0 break-words text-ink-2">From {placeTitle(t, 'origin')}</p>
        <p className="mt-3 mb-0 flex items-center justify-between gap-2 font-bold">
          <span>{t.timeMode === 'arrive' ? 'Arrive by' : 'Pick up at'} {formatTime(t.time)}</span>
          <ChevronRight aria-hidden className="size-6 text-teal" />
        </p>
      </button>
    </Card>
  )
}
