import { useEffect, useId, useRef, useState, type ReactNode, type ButtonHTMLAttributes } from 'react'
import { ChevronDown, Loader2, X, Users } from 'lucide-react'
import { activeProvider } from '../lib/geocode'

export const cx = (...a: (string | false | null | undefined)[]) => a.filter(Boolean).join(' ')

type Kind = 'primary' | 'secondary' | 'ghost' | 'danger'
export function Button({ kind = 'primary', busy, icon, className, children, block, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { kind?: Kind; busy?: boolean; icon?: ReactNode; block?: boolean }) {
  return (
    <button
      type="button"
      {...rest}
      aria-busy={busy || undefined}
      className={cx(
        'inline-flex min-h-14 items-center justify-center gap-2 rounded-2xl px-5 py-3 text-center text-[1.0625rem] leading-tight font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-60',
        kind === 'primary' && 'bg-brand text-white shadow-[0_1px_0_rgb(0_0_0/0.08)] hover:bg-brand-dark [&_svg]:text-white',
        kind === 'secondary' && 'border border-line-strong bg-white text-ink hover:bg-tint [&_svg]:text-brand',
        kind === 'ghost' && 'text-brand-dark hover:bg-tint',
        kind === 'danger' && 'border border-[#E6B4AE] bg-white text-red-ink hover:bg-red-soft',
        block && 'w-full',
        className,
      )}
    >
      {busy ? <Loader2 aria-hidden className="spin size-5" /> : icon}
      {children}
    </button>
  )
}

export function Card({ children, className, as: As = 'section', ...rest }: { children: ReactNode; className?: string; as?: any; [k: string]: any }) {
  return (
    <As {...rest} className={cx('rounded-2xl border border-line bg-white p-5 sm:p-6', className)}>
      {children}
    </As>
  )
}

export function Brand({ size = 40, withName = true, compact = false, onDark = false }: { size?: number; withName?: boolean; compact?: boolean; onDark?: boolean }) {
  return (
    <span className={cx('inline-flex max-w-full min-w-0 items-center', compact ? 'gap-2' : 'gap-3')}>
      <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden className="shrink-0">
        <rect width="40" height="40" rx="12" fill="#0039A6" />
        <path d="M11 29c0-6 4-8 9-8s9-3 9-9" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" />
        <circle cx="11" cy="29" r="3.6" fill="#121417" stroke="#fff" strokeWidth="2" />
        <circle cx="29" cy="11" r="4.2" fill="#FCCC0A" stroke="#fff" strokeWidth="2" />
      </svg>
      {/* Compact (phone bar) truncates rather than wrapping when the largest text size meets a narrow screen. */}
      {withName && <span className={cx('min-w-0 font-extrabold tracking-[-0.01em]', onDark ? 'text-white' : 'text-ink', compact ? 'truncate text-[1.0625rem] leading-tight' : 'text-[1.1875rem] leading-none')}>Paratransit Pool</span>}
    </span>
  )
}

export function StatusPill({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-[#EBCB8B] bg-amber-soft px-3 py-1 text-[0.9375rem] leading-tight font-bold text-amber-ink">
      <span aria-hidden className="size-2 rounded-full bg-[#C98A12]" />
      {children}
    </span>
  )
}

export function Field({ id, label, hint, error, optional, children }: { id: string; label: ReactNode; hint?: ReactNode; error?: string; optional?: boolean; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="block text-[1.0625rem] font-bold text-ink">
        {label} {optional && <span className="font-normal text-ink-2">(optional)</span>}
      </label>
      {hint && <p id={`${id}-hint`} className="mt-0.5 text-[0.9375rem] leading-snug text-ink-2">{hint}</p>}
      <div className="mt-2">{children}</div>
      {error && <p id={`${id}-err`} className="mt-2 text-[0.9375rem] leading-snug font-bold text-red-ink">{error}</p>}
    </div>
  )
}

export const inputCls = (err?: string) =>
  cx(
    'block min-h-14 w-full min-w-0 rounded-2xl border bg-white px-4 py-3 text-[1.125rem] text-ink placeholder:text-[#6E747C] outline-none transition-shadow focus:border-brand focus:ring-4 focus:ring-brand/15',
    err ? 'border-red-ink' : 'border-line-strong',
  )

export const describedBy = (id: string, hint?: unknown, err?: unknown) => [hint && `${id}-hint`, err && `${id}-err`].filter(Boolean).join(' ') || undefined

export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-[1.375rem] leading-tight font-bold tracking-[-0.01em] text-ink">{children}</h2>
      {action}
    </div>
  )
}

/** The three things every rider should know about shared rides; one copy so Help, booking and ride pages never disagree. */
export function SharingPoints() {
  return (
    <ul className="m-0 list-disc space-y-2 pl-5 marker:text-brand">
      <li>Paratransit rides may be shared with other riders going in a similar direction. Their personal details are kept private.</li>
      <li>Your pickup window appears in Ride status as soon as your booking is confirmed. Shared stops on the map are estimates; your transport provider sets the actual stops and their order.</li>
      <li>Shared rides may add about 20 minutes to your trip, including detours, pickups and drop-offs. Allow extra time before appointments; actual travel time may vary.</li>
    </ul>
  )
}

/** A labeled show/hide section, so optional details stay out of the way until a rider asks for them. */
export function Disclosure({ title, summary, icon, level = 2, defaultOpen = false, tone = 'plain', children }: {
  title: ReactNode
  /** Short text shown under the title while closed or open, e.g. a journey time. */
  summary?: ReactNode
  icon?: ReactNode
  level?: 2 | 3
  defaultOpen?: boolean
  tone?: 'plain' | 'tint'
  children: ReactNode
}) {
  const [open, setOpen] = useState(defaultOpen)
  const id = useId()
  const H = level === 2 ? 'h2' : 'h3'
  return (
    <div className={cx('rounded-2xl border', tone === 'tint' ? 'border-tint-2 bg-tint' : 'border-line bg-white')}>
      <H className="m-0">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen((o) => !o)}
          className="flex min-h-16 w-full items-center gap-3 rounded-2xl px-5 py-3 text-left text-[1.125rem] font-bold text-ink"
        >
          {icon && <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-full bg-white text-brand">{icon}</span>}
          <span className="min-w-0 flex-1">
            <span className="block">{title}</span>
            {summary && <span className="block text-[1rem] font-semibold text-ink-2">{summary}</span>}
          </span>
          <span className="shrink-0 text-[0.9375rem] font-bold text-brand-dark">{open ? 'Hide' : 'Show'}</span>
          <ChevronDown aria-hidden className={cx('size-6 shrink-0 text-brand transition-transform', open && 'rotate-180')} />
        </button>
      </H>
      {/* Mounted only while open, so maps inside measure their real size. */}
      {open && <div id={id} className="px-5 pb-5 text-[1.0625rem] leading-relaxed text-ink">{children}</div>}
    </div>
  )
}

/** Explains shared rides without promising stop order, rider counts or exact extra time. */
export function SharingInfo({ defaultOpen = false }: { defaultOpen?: boolean }) {
  return (
    <Disclosure tone="tint" level={3} defaultOpen={defaultOpen} title="How shared rides work" icon={<Users className="size-5" />}>
      <SharingPoints />
    </Disclosure>
  )
}

export function ConfirmDialog({ open, title, body, confirmLabel, cancelLabel = 'Cancel', onConfirm, onCancel }: { open: boolean; title: string; body: ReactNode; confirmLabel: string; cancelLabel?: string; onConfirm: () => void; onCancel: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) d.showModal()
    if (!open && d.open) d.close()
  }, [open])
  return (
    <dialog
      ref={ref}
      onCancel={(e) => { e.preventDefault(); onCancel() }}
      aria-labelledby="confirm-title"
      className="m-auto w-[min(92vw,28rem)] rounded-3xl border border-line bg-white p-0 text-ink shadow-2xl backdrop:bg-black/50"
    >
      <div className="p-6">
        <h2 id="confirm-title" className="text-[1.375rem] leading-tight font-bold">{title}</h2>
        <div className="mt-2 text-[1.0625rem] leading-relaxed text-ink-2">{body}</div>
        <div className="mt-6 flex flex-col gap-3 sm:flex-row-reverse">
          <Button kind="danger" onClick={onConfirm} className="sm:flex-1">{confirmLabel}</Button>
          <Button kind="secondary" onClick={onCancel} className="sm:flex-1" autoFocus>{cancelLabel}</Button>
        </div>
      </div>
    </dialog>
  )
}

export function ToastView({ text, action, onClose }: { text: string; action?: { label: string; run: () => void }; onClose: () => void }) {
  useEffect(() => {
    const t = setTimeout(onClose, action ? 10000 : 5000)
    return () => clearTimeout(t)
  }, [text, action, onClose])
  return (
    <div className="fade-up pointer-events-auto mx-auto flex w-full max-w-md items-center gap-2 rounded-2xl bg-ink py-2 pr-2 pl-5 text-white shadow-xl">
      <p className="min-w-0 flex-1 py-2 text-[1.0625rem] font-bold">{text}</p>
      {action && (
        <button type="button" onClick={action.run} className="min-h-12 rounded-xl px-4 text-[1.0625rem] font-bold text-signal underline underline-offset-4 hover:bg-white/10">
          {action.label}
        </button>
      )}
      <button type="button" onClick={onClose} aria-label="Dismiss message" className="grid size-12 shrink-0 place-items-center rounded-xl hover:bg-white/10">
        <X aria-hidden className="size-5" />
      </button>
    </div>
  )
}

/** Credit under address forms. With Google search on, its own credit shows in the suggestions instead. */
export function OsmCredit({ text = 'Address data © OpenStreetMap contributors' }: { text?: string }) {
  if (activeProvider.id !== 'photon') return null
  return (
    <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer" className="text-[0.875rem] text-ink-2 underline underline-offset-2 hover:text-ink">
      {text}
    </a>
  )
}
