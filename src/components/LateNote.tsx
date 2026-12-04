import { pickupPlan, timeAt } from '../lib/pickup'
import type { TripFields } from '../lib/types'
import { cx } from './ui'

/** Tells the rider when the soonest pickup is too late for their arrive-by time. Shows nothing otherwise. */
export default function LateNote({ t, soonest, className }: { t: TripFields; soonest?: string; className?: string }) {
  const plan = pickupPlan(t, soonest)
  if (!plan.late) return null
  return (
    <p role="status" className={cx('m-0 rounded-xl bg-amber-soft px-3 py-2 text-[1rem] leading-snug text-amber-ink', className)}>
      <strong>You may arrive late.</strong> The soonest pickup is {timeAt(t, plan.pickup)}, so you would arrive around {timeAt(t, plan.arrival)}.
    </p>
  )
}
