import { useEffect, useRef } from 'react'
import { ArrowLeft, ClipboardList, CalendarCheck, Route, MapPinned, ShieldCheck } from 'lucide-react'
import { goBack } from '../lib/store'
import { Button, Card, SharingInfo } from '../components/ui'

export default function Help({ from }: { from?: string | null }) {
  const h = useRef<HTMLHeadingElement>(null)
  const Item = ({ icon, title, children }: { icon: React.ReactNode; title: string; children: React.ReactNode }) => (
    <Card>
      <div className="flex items-start gap-4">
        <span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-2xl bg-mint text-teal">{icon}</span>
        <div className="min-w-0">
          <h2 className="mt-1 mb-2 text-[1.25rem] leading-tight font-bold">{title}</h2>
          <div className="text-[1.0625rem] leading-relaxed text-ink [&_p]:m-0 [&_p+p]:mt-2">{children}</div>
        </div>
      </div>
    </Card>
  )
  return (
    <div className="mx-auto w-full max-w-2xl px-4 pb-12 sm:px-6">
      {from === 'plan' ? (
        <div className="pb-3 md:pt-3">
          <Button kind="ghost" className="-ml-3 px-3" onClick={() => goBack('plan/1')} icon={<ArrowLeft aria-hidden className="size-6" />}>Back to your booking</Button>
        </div>
      ) : <div className="pt-2 md:pt-6" />}
      <h1 ref={h} tabIndex={-1} className="mt-0 mb-6 text-[2rem] leading-tight font-extrabold tracking-[-0.02em] outline-none">Help</h1>
      <div className="space-y-4">
        <Item icon={<ClipboardList className="size-6" />} title="Booking a ride">
          <ol className="m-0 list-decimal space-y-1.5 pl-5 marker:font-bold marker:text-teal">
            <li><strong>Trip details:</strong> where you are going and when.</li>
            <li><strong>Travel needs:</strong> pickup details, mobility support and who is traveling with you.</li>
            <li><strong>Review:</strong> check everything, then choose Confirm booking.</li>
          </ol>
        </Item>
        <Item icon={<CalendarCheck className="size-6" />} title="After you book">
          <p>Your ride is booked when you choose Confirm booking. You get a booking reference and a pickup window right away.</p>
          <p>Find them in My trips, under Ride status. Driver details appear closer to pickup. To change or cancel a ride, open it in My trips.</p>
        </Item>
        <SharingInfo defaultOpen />
        <Item icon={<Route className="size-6" />} title="Journey estimates">
          <p>Journey estimates use map data plus about 20 minutes for shared detours, pickups and drop-offs. They don't include live traffic.</p>
          <p>Be ready for the pickup window shown in Ride status.</p>
        </Item>
        <Item icon={<MapPinned className="size-6" />} title="Addresses and maps">
          <p>Address suggestions and maps use OpenStreetMap data. Only the words you type in an address box are used to search.</p>
          <p>If an address can't be found, you can still use it as typed.</p>
          <p><a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer" className="font-bold text-teal-dark underline underline-offset-2">© OpenStreetMap contributors</a></p>
        </Item>
        <Item icon={<ShieldCheck className="size-6" />} title="Your information">
          <p>Your rides, saved places and settings are kept in this browser on this device. You can remove them anytime from Account.</p>
        </Item>
      </div>
    </div>
  )
}
