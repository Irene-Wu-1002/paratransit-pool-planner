import { useRef, type ReactNode } from 'react'
import { ArrowLeft } from 'lucide-react'
import { goBack } from '../lib/store'
import { Button, Card, SharingPoints } from '../components/ui'
import { activeProvider } from '../lib/geocode'

/** One plain page of short answers: no icons or nested boxes, so riders can read straight down. */
export default function Help({ from }: { from?: string | null }) {
  const h = useRef<HTMLHeadingElement>(null)
  return (
    <div className="mx-auto w-full max-w-2xl px-4 pt-6 pb-12 sm:px-6">
      {from === 'plan' && (
        <div className="hidden pb-3 md:block">
          <Button kind="ghost" className="-ml-3 px-3" onClick={() => goBack('plan/1')} icon={<ArrowLeft aria-hidden className="size-6" />}>Back to your booking</Button>
        </div>
      )}
      <h1 ref={h} tabIndex={-1} className="mt-0 mb-6 text-[2rem] leading-tight font-extrabold tracking-[-0.02em] outline-none">Help</h1>
      <Card className="divide-y divide-line py-1 sm:py-1">
        <Topic title="Booking a ride">
          <ol className="m-0 list-decimal space-y-1.5 pl-5 marker:font-bold marker:text-brand">
            <li><strong>Trip details:</strong> where you are going and when.</li>
            <li><strong>Travel needs:</strong> mobility support, who is traveling with you, and any pickup instructions.</li>
            <li><strong>Review:</strong> check everything, then choose Confirm booking.</li>
          </ol>
          <p className="pt-2">Pickup times must be at least 1 hour from now, and arrive-by times at least 2 hours from now. Pickup is also at least 1 hour after you book, so a long trip with a close arrive-by time may mean arriving late.</p>
        </Topic>
        <Topic title="After you book">
          <p>You get a booking reference and a pickup window right away. Find them in My trips, under Ride status.</p>
          <p>To change or cancel a ride, open it in My trips and choose Modify booking or Cancel ride.</p>
        </Topic>
        <Topic title="Shared rides">
          <SharingPoints />
        </Topic>
        <Topic title="Journey estimates">
          <p>Times come from map data, plus a few minutes for getting on and off and for other riders' stops. If riders can't be matched, we allow 20 extra minutes. Live traffic isn't included.</p>
        </Topic>
        <Topic title="Text size">
          <p>Choose Text size at the top of Home, or in Settings. Changes apply right away.</p>
        </Topic>
        <Topic title="Addresses and maps">
          <p>
            {activeProvider.id === 'google' ? 'Address suggestions come from Google Maps. Maps use OpenStreetMap data.' : 'Address suggestions and maps use OpenStreetMap data.'}
            {' '}Only the words you type in an address box are used to search. If an address can't be found, you can still use it as typed.
          </p>
          <p>Rides must start and end in the Access-A-Ride service area: New York City, and up to 3/4 mile past the city line into Nassau and Westchester. New Jersey isn't served.</p>
          <p><a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer" className="font-bold text-brand-dark underline underline-offset-2">© OpenStreetMap contributors</a></p>
        </Topic>
        {/* The one place that tells riders what isn't connected yet. Keep it while bookings reach no provider. */}
        <Topic title="About this version">
          <p>Rides booked here are not sent to a transport provider yet, so no van will come. Other riders are sample requests.</p>
        </Topic>
        <Topic title="Your information">
          <p>Your rides, saved places and settings are kept in this browser on this device. You can remove them anytime from Settings.</p>
        </Topic>
      </Card>
    </div>
  )
}

function Topic({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="py-5">
      <h2 className="mt-0 mb-2 text-[1.25rem] leading-tight font-bold">{title}</h2>
      <div className="text-[1.0625rem] leading-relaxed text-ink [&_p]:m-0 [&_p+p]:mt-2">{children}</div>
    </section>
  )
}
