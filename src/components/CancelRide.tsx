import { useState } from 'react'
import { CircleX } from 'lucide-react'
import { useStore } from '../lib/store'
import { formatDate, isPastTrip } from '../lib/time'
import type { Trip } from '../lib/types'
import { Button, ConfirmDialog } from './ui'

/** Only an upcoming booked ride can be cancelled; past or unbooked rides are just removed from the list. */
export const canCancel = (t: Trip) => !!t.booking && !isPastTrip(t.date, t.time)

/** Cancel button with its confirmation, so every screen that shows a booked ride cancels it the same way. */
export default function CancelRide({ t, dest, className, beforeCancel }: {
  t: Trip
  /** Destination name shown in the confirmation. */
  dest: string
  className?: string
  /** Runs just before the ride is removed, e.g. to leave the ride's own page or move focus. */
  beforeCancel?: () => void
}) {
  const { removeTrip } = useStore()
  const [open, setOpen] = useState(false)
  if (!canCancel(t)) return null
  return (
    <>
      <Button kind="danger" className={className} onClick={() => setOpen(true)} icon={<CircleX aria-hidden className="size-5" />}>Cancel ride</Button>
      <ConfirmDialog
        open={open}
        title="Cancel this ride?"
        body={<>Your ride to {dest} on {formatDate(t.date, { month: 'long', day: 'numeric' })} will be cancelled. Cancelling close to pickup time may count as a late cancellation or no-show under your provider's rules.</>}
        confirmLabel="Cancel ride"
        cancelLabel="Keep ride"
        onCancel={() => setOpen(false)}
        onConfirm={() => { setOpen(false); beforeCancel?.(); removeTrip(t.id, 'Ride cancelled') }}
      />
    </>
  )
}
