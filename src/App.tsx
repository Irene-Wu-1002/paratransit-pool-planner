import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { Home as HomeIcon, CalendarDays, CircleHelp, Settings, ArrowLeft, X } from 'lucide-react'
import { StoreProvider, useStore, useLocation, navigate, goBack, storeKeyFor, useNavigationVariant } from './lib/store'
import { Brand, ToastView, cx } from './components/ui'
import { TextSizeButton } from './components/TextSize'
import Home from './screens/Home'
import Trips from './screens/Trips'
import TripDetail, { SharedRideInfo } from './screens/TripDetail'
import Planner from './screens/Planner'
import Saved from './screens/Saved'
import Help from './screens/Help'
import Account from './screens/Account'
import E3Study from '../E3Study'

export default function App() {
  const loc = useLocation()
  const storageKey = storeKeyFor(loc.query)
  return (
    <StoreProvider key={storageKey} storageKey={storageKey}>
      <Shell />
    </StoreProvider>
  )
}

type Tab = 'home' | 'trips' | 'help' | 'account'
const TABS: [Tab, string, string, typeof HomeIcon][] = [
  ['home', 'Home', '', HomeIcon],
  ['trips', 'My trips', 'trips', CalendarDays],
  ['help', 'Help', 'help', CircleHelp],
  // Route stays "account" so existing links keep working; riders look for text size under Settings.
  ['account', 'Settings', 'account', Settings],
]

function Shell() {
  const { s, toast, dismissToast, liveMsg } = useStore()
  const loc = useLocation()
  const [typing, setTyping] = useState(false)
  const [head, a1, ] = loc.path
  const improved = useNavigationVariant() === 'improved'

  useEffect(() => { document.title = 'Paratransit Pool'; document.documentElement.lang = 'en' }, [])

  // On every route change (tabs, details, each planner step): once layout settles, return the page to the top
  // and move focus to the new heading without scrolling. Deep links to an Account section or a field keep their own target.
  const routeKey = loc.path.join('/') + '?' + loc.query.toString()
  useEffect(() => {
    const section = loc.query.get('section')
    const field = loc.query.get('focus')
    let r2 = 0
    const r1 = requestAnimationFrame(() => {
      r2 = requestAnimationFrame(() => {
        if (section) return
        window.scrollTo(0, 0)
        const se = document.scrollingElement
        if (se) se.scrollTop = 0
        const target = (field && document.getElementById(field)) || document.querySelector<HTMLElement>('main h1')
        if (!target) return
        if (target.tagName === 'H1' && !target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1')
        target.focus({ preventScroll: true })
      })
    })
    return () => { cancelAnimationFrame(r1); cancelAnimationFrame(r2) }
  }, [routeKey])
  useEffect(() => { document.documentElement.dataset.text = s.prefs.text }, [s.prefs.text])
  // Hide the bottom bar while the on-screen keyboard is likely open.
  useEffect(() => {
    const isField = (t: EventTarget | null) => t instanceof HTMLElement && (t.tagName === 'TEXTAREA' || (t.tagName === 'INPUT' && !['checkbox', 'radio', 'button', 'submit'].includes((t as HTMLInputElement).type)))
    const on = (e: FocusEvent) => setTyping(isField(e.target))
    const off = () => setTimeout(() => setTyping(isField(document.activeElement)), 0)
    document.addEventListener('focusin', on)
    document.addEventListener('focusout', off)
    return () => { document.removeEventListener('focusin', on); document.removeEventListener('focusout', off) }
  }, [])

  let screen: React.ReactNode
  let tab: Tab | null = 'home'
  // Phone top bar actions: Back on sub-pages, Close while booking. Desktop pages keep their own labeled buttons.
  let back: (() => void) | undefined
  let close: (() => void) | undefined
  const flow = head === 'plan' || head === 'saved' || head === 'e3'
  switch (head) {
    case 'e3': screen = <E3Study />; tab = null; break
    case 'plan': {
      const step = Number(a1) === 2 ? 2 : Number(a1) === 3 ? 3 : 1
      const d = s.draft
      screen = <Planner step={step} />
      tab = null
      back = () => navigate(step > 1 ? `plan/${step - 1}` : d?.editing ? `trip/${d.id}` : '')
      close = () => navigate('')
      break
    }
    case 'saved': screen = <Saved id={a1 ?? ''} />; tab = 'trips'; close = () => navigate('', { replace: true }); break
    case 'shared': screen = <SharedRideInfo id={a1} />; tab = 'trips'; back = () => navigate(a1 ? 'trip/' + a1 : ''); break
    case 'trips': screen = <Trips />; tab = 'trips'; break
    case 'trip': screen = <TripDetail id={a1 ?? ''} />; tab = 'trips'; back = () => goBack('trips'); break
    case 'help':
      screen = <Help key={loc.query.get('from') ?? ''} from={loc.query.get('from')} />
      tab = 'help'
      if (loc.query.get('from') === 'plan') back = () => goBack('plan/1')
      break
    case 'account': screen = <Account section={loc.query.get('section')} />; tab = 'account'; break
    default: screen = <Home />
  }

  return (
    <div className="flex min-h-[100dvh] flex-col">
      <div role="status" aria-live="polite" className="sr-only">{liveMsg}</div>
      {/* Phone top bar: stays put while scrolling and pads itself below the Dynamic Island, so the app name and the
          way back or out are always visible and content never slides half-hidden under the status bar. */}
      {/* Both top bars use the black band of MTA station signage, with white type. */}
      <header className="sticky top-0 z-30 bg-black pt-[var(--safe-top)] text-white md:hidden">
        <div className="mx-auto flex min-h-16 max-w-2xl items-center gap-1 px-2 sm:px-4">
          {back && <BarButton label="Back" onClick={back}><ArrowLeft aria-hidden className="size-6" /></BarButton>}
          <div className={cx('flex min-w-0 flex-1', !back && 'pl-2')}><Brand size={32} compact onDark /></div>
          {close
            ? <BarButton label="Close" onClick={close}><X aria-hidden className="size-6" /></BarButton>
            : improved && head !== 'e3' && <TextSizeButton onDark />}
        </div>
      </header>
      <header className={cx('sticky top-0 z-20 hidden bg-black text-white md:block', flow && 'md:hidden')}>
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-6 py-3">
          <button type="button" onClick={() => navigate('')} className="rounded-xl" aria-label="Paratransit Pool, Home"><Brand onDark /></button>
          <div className="flex items-center gap-3">
          <nav aria-label="Main">
            <ul className="m-0 flex list-none gap-1 p-0">
              {TABS.map(([k, l, path, I]) => (
                <li key={k}>
                  <button type="button" onClick={() => navigate(path)} aria-current={tab === k ? 'page' : undefined} className={cx('flex min-h-12 items-center gap-2 rounded-xl px-4 font-bold', tab === k ? 'bg-brand text-white' : 'text-white/80 hover:bg-white/10 hover:text-white')}>
                    <I aria-hidden className="size-5" /> {l}
                  </button>
                </li>
              ))}
            </ul>
          </nav>
          {improved && <TextSizeButton onDark />}
          </div>
        </div>
      </header>

      <main key={head ?? 'home'} className={cx('flex-1', !flow && 'pb-28 md:pb-10')}>{screen}</main>

      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-30 px-3 pb-[calc(env(safe-area-inset-bottom)+0.75rem)]">
        {toast && (
          <div className={cx('mb-2', !flow && !typing && 'max-md:mb-24')}>
            <ToastView key={toast.id} text={toast.text} action={toast.action} onClose={dismissToast} />
          </div>
        )}
      </div>

      {!flow && !typing && (
        <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
          <ul className="mx-auto m-0 grid max-w-xl list-none grid-cols-4 p-1">
            {TABS.map(([k, l, path, I]) => (
              <li key={k} className="min-w-0">
                <button type="button" onClick={() => navigate(path)} aria-current={tab === k ? 'page' : undefined} className={cx('flex min-h-16 w-full flex-col items-center justify-center gap-0.5 rounded-xl px-0.5 text-[0.875rem] leading-tight font-bold', tab === k ? 'text-brand-dark' : 'text-ink-2')}>
                  <span className={cx('grid h-8 w-14 max-w-full place-items-center rounded-full', tab === k && 'bg-brand text-white')}><I aria-hidden className="size-6" /></span>
                  <span className="max-w-full truncate">{l}</span>
                </button>
              </li>
            ))}
          </ul>
        </nav>
      )}
    </div>
  )
}

function BarButton({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" aria-label={label} onClick={onClick} className="grid size-12 shrink-0 place-items-center rounded-xl text-white hover:bg-white/15">
      {children}
    </button>
  )
}
