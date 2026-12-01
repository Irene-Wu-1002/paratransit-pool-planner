import { createPortal } from 'react-dom'
import { createContext, useContext, useEffect, useRef, type ReactNode } from 'react'
import { ArrowLeft, Home, CircleHelp, AlertTriangle, CheckCircle2, Info, XCircle, ChevronRight, Loader2 } from 'lucide-react'
import type { AppState } from './data'

export type Tab = 'home' | 'trips' | 'help' | 'account'
export interface Route {
  name: string
  p?: any
}
export interface Ctx {
  s: AppState
  set: (fn: (s: AppState) => AppState) => void
  go: (name: string, p?: any) => void
  replace: (name: string, p?: any) => void
  back: () => void
  switchTab: (t: Tab, routes?: Route[]) => void
  announce: (msg: string) => void
  get: () => AppState
}
export const AppCtx = createContext<Ctx>(null as any)
export const useApp = () => useContext(AppCtx)

const cx = (...a: (string | false | null | undefined)[]) => a.filter(Boolean).join(' ')

// ---------- screen shell ----------
export function Screen({
  title,
  eyebrow,
  step,
  back = true,
  help = true,
  children,
  footer,
  onBack,
}: {
  title: string
  eyebrow?: string
  step?: [number, number, string]
  back?: boolean
  help?: boolean
  children: ReactNode
  footer?: ReactNode
  onBack?: () => void
}) {
  const app = useApp()
  const h = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    h.current?.focus({ preventScroll: true })
  }, [title])
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {(back || help) && (
        <div className="flex items-center justify-between gap-2 px-3 pt-2">
          {back ? (
            <button
              onClick={onBack ?? app.back}
              className="flex min-h-12 items-center gap-1.5 rounded-xl px-2 text-lg font-semibold text-teal hover:bg-teal-soft"
            >
              <ArrowLeft aria-hidden className="size-6" /> Back
            </button>
          ) : (
            <span />
          )}
          <span className="flex flex-wrap items-center justify-end">
          {back && (
            <button onClick={() => app.switchTab('home', [{ name: 'home' }])} className="flex min-h-12 items-center gap-1.5 rounded-xl px-3 text-lg font-semibold text-teal hover:bg-teal-soft">
              <Home aria-hidden className="size-6" /> Home
            </button>
          )}
          {help && (
            <button
              onClick={() => app.go('help', { from: title })}
              className="flex min-h-12 items-center gap-1.5 rounded-xl px-3 text-lg font-semibold text-teal hover:bg-teal-soft"
            >
              <CircleHelp aria-hidden className="size-6" /> Help
            </button>
          )}
          </span>
        </div>
      )}
      <main className="scroll-thin min-h-0 flex-1 overflow-y-auto px-5 pb-8">
        {step && (
          <div className="mt-2 mb-3">
            <p className="text-base font-semibold text-ink-2">
              Step {step[0]} of {step[1]} · {step[2]}
            </p>
            <div className="mt-2 flex gap-1.5" aria-hidden>
              {Array.from({ length: step[1] }, (_, i) => (
                <span key={i} className={cx('h-1.5 flex-1 rounded-full', i < step[0] ? 'bg-teal' : 'bg-line')} />
              ))}
            </div>
          </div>
        )}
        {eyebrow && <p className="mt-2 text-base font-semibold text-teal">{eyebrow}</p>}
        <h1 ref={h} tabIndex={-1} className="mt-1 mb-5 text-[1.75rem] leading-tight font-bold tracking-[-0.01em] text-ink outline-none">
          {title}
        </h1>
        <div className="fade-up">{children}</div>
      </main>
      {footer && <div className="border-t border-line bg-white px-5 pt-3 pb-4 [&>*+*]:mt-2">{footer}</div>}
    </div>
  )
}

// ---------- buttons ----------
type BtnKind = 'primary' | 'secondary' | 'ghost' | 'danger' | 'warn'
export function Button({
  children,
  kind = 'primary',
  onClick,
  disabled,
  busy,
  icon,
  className,
  type = 'button',
  ...rest
}: {
  children: ReactNode
  kind?: BtnKind
  onClick?: () => void
  disabled?: boolean
  busy?: boolean
  icon?: ReactNode
  className?: string
  type?: 'button' | 'submit'
  'aria-describedby'?: string
}) {
  const k = {
    primary: 'bg-teal text-white hover:bg-teal-dark shadow-[0_1px_0_rgba(0,0,0,.08)]',
    secondary: 'bg-white text-teal border-2 border-teal hover:bg-teal-soft',
    ghost: 'bg-transparent text-teal hover:bg-teal-soft',
    danger: 'bg-red text-white hover:bg-red-ink',
    warn: 'bg-white text-red-ink border-2 border-red-ink hover:bg-red-soft',
  }[kind]
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      className={cx(
        'flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl px-5 py-3 text-center text-lg leading-snug font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-60',
        k,
        className,
      )}
      {...rest}
    >
      {busy ? <Loader2 aria-hidden className="spin size-6" /> : icon}
      <span>{children}</span>
    </button>
  )
}

export function LinkBtn({ children, onClick, label }: { children: ReactNode; onClick: () => void; label?: string }) {
  return (
    <button
      onClick={onClick}
      aria-label={label}
      className="min-h-11 shrink-0 rounded-lg px-2 text-lg font-bold text-teal underline decoration-2 underline-offset-4 hover:bg-teal-soft"
    >
      {children}
    </button>
  )
}

// ---------- surfaces ----------
export function Card({ children, className, as: As = 'section' }: { children: ReactNode; className?: string; as?: any }) {
  return <As className={cx('rounded-2xl border border-line bg-white shadow-[0_1px_2px_rgba(17,39,71,.05)]', /(^|\s)p[xy]?-/.test(className ?? '') ? '' : 'p-4', /(^|\s)py-/.test(className ?? '') && 'px-4', className)}>{children}</As>
}

export function Row({ icon, label, children, action }: { icon?: ReactNode; label: string; children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex items-start gap-3 py-3">
      {icon && <span className="mt-0.5 shrink-0 text-teal">{icon}</span>}
      <div className="min-w-0 flex-1">
        <p className="text-base font-semibold text-ink-2">{label}</p>
        <div className="text-lg leading-snug text-ink">{children}</div>
      </div>
      {action}
    </div>
  )
}

export function NavRow({ icon, title, sub, onClick, trailing }: { icon?: ReactNode; title: string; sub?: string; onClick: () => void; trailing?: ReactNode }) {
  return (
    <button onClick={onClick} className="flex min-h-16 w-full items-center gap-3 rounded-xl px-1 py-3 text-left hover:bg-canvas">
      {icon && <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-teal-soft text-teal">{icon}</span>}
      <span className="min-w-0 flex-1">
        <span className="block text-lg leading-snug font-bold text-ink">{title}</span>
        {sub && <span className="block text-base leading-snug text-ink-2">{sub}</span>}
      </span>
      {trailing}
      <ChevronRight aria-hidden className="size-6 shrink-0 text-ink-2" />
    </button>
  )
}

export function Notice({ tone = 'info', title, children, live }: { tone?: 'info' | 'warn' | 'error' | 'success'; title: string; children?: ReactNode; live?: boolean }) {
  const t = {
    info: ['bg-teal-soft border-teal/30 text-ink', <Info key="i" aria-hidden className="size-6 text-teal" />],
    warn: ['bg-amber-soft border-amber-line text-ink', <AlertTriangle key="w" aria-hidden className="size-6 text-amber-ink" />],
    error: ['bg-red-soft border-red-ink/40 text-ink', <XCircle key="e" aria-hidden className="size-6 text-red-ink" />],
    success: ['bg-teal-soft border-teal/40 text-ink', <CheckCircle2 key="s" aria-hidden className="size-6 text-teal" />],
  }[tone]
  const prefix = { info: '', warn: 'Attention: ', error: 'Problem: ', success: '' }[tone]
  return (
    <div role={live ? (tone === 'error' ? 'alert' : 'status') : undefined} className={cx('flex gap-3 rounded-2xl border p-4', t[0] as string)}>
      <span className="mt-0.5 shrink-0">{t[1]}</span>
      <div className="min-w-0">
        <p className="text-lg leading-snug font-bold">
          <span className="sr-only">{prefix}</span>
          {title}
        </p>
        {children && <div className="mt-1 text-lg leading-snug text-ink">{children}</div>}
      </div>
    </div>
  )
}

export function Choice({
  name,
  checked,
  onChange,
  title,
  sub,
  icon,
  type = 'radio',
}: {
  name: string
  checked: boolean
  onChange: () => void
  title: string
  sub?: ReactNode
  icon?: ReactNode
  type?: 'radio' | 'checkbox'
}) {
  return (
    <label
      className={cx(
        'flex min-h-16 cursor-pointer items-start gap-3 rounded-2xl border-2 bg-white p-4 transition-colors has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-teal',
        checked ? 'border-teal bg-teal-soft/60' : 'border-line hover:border-ink-2',
      )}
    >
      <input type={type} name={name} checked={checked} onChange={onChange} className="mt-1 size-6 shrink-0 accent-teal" />
      {icon && <span className="mt-0.5 shrink-0 text-teal">{icon}</span>}
      <span className="min-w-0">
        <span className="block text-lg leading-snug font-bold text-ink">{title}</span>
        {sub && <span className="mt-0.5 block text-base leading-snug text-ink-2">{sub}</span>}
      </span>
    </label>
  )
}

export function Toggle({ checked, onChange, label, sub }: { checked: boolean; onChange: (v: boolean) => void; label: string; sub?: string }) {
  return (
    <div className="flex items-center gap-4 py-3">
      <div className="min-w-0 flex-1">
        <p className="text-lg leading-snug font-bold text-ink">{label}</p>
        {sub && <p className="text-base leading-snug text-ink-2">{sub}</p>}
      </div>
      <button
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={() => onChange(!checked)}
        className={cx('relative h-9 w-16 shrink-0 rounded-full border-2 transition-colors', checked ? 'border-teal bg-teal' : 'border-ink-2 bg-white')}
      >
        <span className={cx('absolute top-1/2 size-6 -translate-y-1/2 rounded-full transition-all', checked ? 'left-8 bg-white' : 'left-1 bg-ink-2')} />
        <span className="sr-only">{checked ? 'On' : 'Off'}</span>
      </button>
    </div>
  )
}

export function Stepper({ value, onChange, min = 0, max = 3, label }: { value: number; onChange: (n: number) => void; min?: number; max?: number; label: string }) {
  return (
    <div className="flex items-center gap-3" role="group" aria-label={label}>
      <button
        aria-label={`Fewer people. Currently ${value}`}
        disabled={value <= min}
        onClick={() => onChange(value - 1)}
        className="grid size-14 place-items-center rounded-2xl border-2 border-teal text-3xl font-bold text-teal disabled:border-line disabled:text-line"
      >
        −
      </button>
      <output aria-live="polite" className="min-w-12 text-center text-3xl font-bold text-ink">
        {value}
      </output>
      <button
        aria-label={`More people. Currently ${value}`}
        disabled={value >= max}
        onClick={() => onChange(value + 1)}
        className="grid size-14 place-items-center rounded-2xl border-2 border-teal text-3xl font-bold text-teal disabled:border-line disabled:text-line"
      >
        +
      </button>
    </div>
  )
}

export function Dialog({ open, title, children, onClose }: { open: boolean; title: string; children: ReactNode; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const prev = document.activeElement as HTMLElement | null
    ref.current?.querySelector<HTMLElement>('h2')?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
      if (e.key === 'Tab' && ref.current) {
        const f = ref.current.querySelectorAll<HTMLElement>('button, [href], input, select')
        const first = f[0]
        const last = f[f.length - 1]
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault()
          last.focus()
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault()
          first.focus()
        }
      }
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      prev?.focus?.()
    }
  }, [open])
  if (!open) return null
  // Rendered at phone-screen level so a dialog opened inside a sheet still covers the whole screen.
  const host = document.querySelector('.phone')
  const el = (
    <div className="absolute inset-0 z-40 flex items-end bg-ink/50 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:items-center">
      <div ref={ref} role="dialog" aria-modal="true" aria-labelledby="dlg-t" className="fade-up max-h-full w-full overflow-y-auto rounded-3xl bg-white p-5 shadow-xl">
        <h2 id="dlg-t" tabIndex={-1} className="text-2xl leading-tight font-bold text-ink outline-none">
          {title}
        </h2>
        <div className="mt-3 [&>*+*]:mt-3">{children}</div>
      </div>
    </div>
  )
  return host ? createPortal(el, host) : el
}

export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mt-7 mb-3 flex items-end justify-between gap-2">
      <h2 className="text-xl leading-tight font-bold text-ink">{children}</h2>
      {action}
    </div>
  )
}

export function Pill({ tone = 'teal', children }: { tone?: 'teal' | 'amber' | 'grey' | 'red'; children: ReactNode }) {
  const t = {
    teal: 'bg-teal-soft text-teal-dark border-teal/30',
    amber: 'bg-amber-soft text-amber-ink border-amber-line',
    grey: 'bg-canvas text-ink-2 border-line',
    red: 'bg-red-soft text-red-ink border-red-ink/30',
  }[tone]
  return <span className={cx('inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-base leading-tight font-bold', t)}>{children}</span>
}

export { cx }
