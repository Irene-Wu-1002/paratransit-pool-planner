import { useEffect, useRef, useState } from 'react'
import { Check, Star, Trash2, Plus } from 'lucide-react'
import { useStore, navigate } from '../lib/store'
import type { Place, TextSize } from '../lib/types'
import AddressCombobox from '../components/AddressCombobox'
import { Button, Card, ConfirmDialog, Field, OsmCredit, cx, inputCls, describedBy } from '../components/ui'

const SIZES: [TextSize, string, string][] = [['standard', 'Standard', 'text-[1.125rem]'], ['large', 'Large', 'text-[1.3rem]'], ['largest', 'Largest', 'text-[1.5rem]']]

export default function Account({ section }: { section?: string | null }) {
  const { s, setPrefs, removePlace, resetAll, showToast, announce } = useStore()
  const [name, setName] = useState(s.prefs.name)
  const [nameSaved, setNameSaved] = useState(false)
  const [confirmAll, setConfirmAll] = useState(false)
  const [confirmPlace, setConfirmPlace] = useState<string | null>(null)
  const h = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    // The shell resets scroll for plain navigation; deep links to a section scroll to it instead.
    if (!section) return
    const r = requestAnimationFrame(() => requestAnimationFrame(() => {
      const el = document.getElementById(`${section}-h`)
      el?.scrollIntoView({ block: 'start' })
      el?.focus({ preventScroll: true })
    }))
    return () => cancelAnimationFrame(r)
  }, [section])

  const saveName = (e: React.FormEvent) => {
    e.preventDefault()
    setPrefs({ name: name.trim() })
    setName(name.trim())
    setNameSaved(true)
    announce('Name saved')
  }
  const placeToRemove = s.places.find((p) => p.id === confirmPlace)

  return (
    <div className="mx-auto w-full max-w-2xl space-y-6 px-4 pt-2 pb-12 md:pt-6 sm:px-6">
      <h1 ref={h} tabIndex={-1} className="m-0 text-[2rem] leading-tight font-extrabold tracking-[-0.02em] outline-none">Account</h1>

      <Card>
        <h2 id="profile-h" tabIndex={-1} className="mt-0 mb-4 scroll-mt-24 text-[1.375rem] font-bold outline-none">Your name</h2>
        <form onSubmit={saveName} className="space-y-4">
          <Field id="display-name" label="Name to show" optional hint="Used to greet you on the Home screen">
            <input
              id="display-name" type="text" autoComplete="given-name" maxLength={40} value={name}
              aria-describedby="display-name-hint"
              onChange={(e) => { setName(e.target.value); setNameSaved(false) }}
              className={inputCls()}
            />
          </Field>
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" disabled={name.trim() === s.prefs.name}>Save name</Button>
            {nameSaved && <span role="status" className="inline-flex items-center gap-1.5 font-bold text-teal-dark"><Check aria-hidden className="size-5" /> Saved</span>}
          </div>
        </form>
      </Card>

      <Card>
        <h2 id="text-h" tabIndex={-1} className="mt-0 mb-1 scroll-mt-24 text-[1.375rem] font-bold outline-none">Text size</h2>
        <p className="mt-0 mb-4 text-ink-2">Changes apply right away.</p>
        <fieldset className="m-0 min-w-0 border-0 p-0">
          <legend className="sr-only">Text size</legend>
          <div className="grid gap-2 sm:grid-cols-3">
            {SIZES.map(([k, l, cls]) => (
              <label key={k} className={cx('flex min-h-16 cursor-pointer items-center gap-3 rounded-2xl border px-4 py-3 has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-[#1F5FBF]', s.prefs.text === k ? 'border-teal bg-mint' : 'border-line-strong bg-white hover:bg-canvas')}>
                <input type="radio" name="text-size" checked={s.prefs.text === k} onChange={() => { setPrefs({ text: k }); announce(`${l} text`) }} className="size-6 shrink-0 accent-teal" />
                <span aria-hidden className={cx('font-extrabold', cls)}>Aa</span>
                <span className="font-bold">{l}</span>
              </label>
            ))}
          </div>
        </fieldset>
      </Card>

      <Card>
        <h2 id="places-h" tabIndex={-1} className="mt-0 mb-1 scroll-mt-24 text-[1.375rem] font-bold outline-none">Saved places</h2>
        <p className="mt-0 mb-4 text-ink-2">Choose them quickly when planning a trip.</p>
        {s.places.length > 0 ? (
          <ul className="m-0 mb-5 list-none space-y-2 p-0">
            {s.places.map((p) => (
              <li key={p.id} className="flex items-center gap-3 rounded-2xl border border-line p-3 pl-4">
                <Star aria-hidden className="size-5 shrink-0 text-teal" />
                <div className="min-w-0 flex-1">
                  <p className="m-0 font-bold break-words">{p.nickname}</p>
                  <p className="m-0 text-[0.9375rem] break-words text-ink-2">{p.place.name ? `${p.place.name}, ${p.place.label}` : p.text}{!p.place.located && ' · Address not located'}</p>
                </div>
                <button type="button" onClick={() => setConfirmPlace(p.id)} aria-label={`Remove ${p.nickname}`} className="grid size-12 shrink-0 place-items-center rounded-xl text-red-ink hover:bg-red-soft">
                  <Trash2 aria-hidden className="size-5" />
                </button>
              </li>
            ))}
          </ul>
        ) : <p className="mt-0 mb-5 text-ink-2">No saved places yet.</p>}
        <AddPlaceForm />
      </Card>

      <Card className="border-mint-2 bg-gradient-to-br from-mint to-white">
        <p className="mt-0 mb-2 text-[0.8125rem] font-extrabold uppercase tracking-[0.13em] text-teal-dark">Ride comparison</p>
        <h2 className="mt-0 mb-2 text-[1.375rem] font-bold">A closer look at your options</h2>
        <p className="mt-0 mb-4 text-ink-2">Compare a current itinerary with an optimized shared ride in a guided research session.</p>
        <Button kind="secondary" block onClick={() => navigate('e3')}>Open ride comparison</Button>
      </Card>

      <Card>
        <h2 className="mt-0 mb-1 text-[1.375rem] font-bold">Your information</h2>
        <p className="mt-0 mb-4 text-ink-2">Your rides, saved places and settings are stored in this browser.</p>
        <Button kind="danger" onClick={() => setConfirmAll(true)} icon={<Trash2 aria-hidden className="size-5" />}>Remove all saved information</Button>
      </Card>

      <ConfirmDialog
        open={!!placeToRemove}
        title={`Remove ${placeToRemove?.nickname ?? 'place'}?`}
        body="It will no longer appear in your saved places. Booked rides keep their addresses."
        confirmLabel="Remove place"
        onCancel={() => setConfirmPlace(null)}
        onConfirm={() => { if (placeToRemove) { removePlace(placeToRemove.id); showToast(`${placeToRemove.nickname} removed`) } setConfirmPlace(null) }}
      />
      <ConfirmDialog
        open={confirmAll}
        title="Remove all saved information?"
        body="This removes your rides, saved places, name and settings from this browser. This can't be undone."
        confirmLabel="Remove everything"
        onCancel={() => setConfirmAll(false)}
        onConfirm={() => { setConfirmAll(false); resetAll(); setName(''); showToast('All saved information removed') }}
      />
    </div>
  )
}

function AddPlaceForm() {
  const { s, addPlace, showToast } = useStore()
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const [place, setPlace] = useState<Place | null>(null)
  const [nick, setNick] = useState('')
  const [err, setErr] = useState<{ addr?: string; nick?: string }>({})
  const addrRef = useRef<HTMLInputElement | null>(null)
  const nickRef = useRef<HTMLInputElement | null>(null)

  if (!open) return <Button kind="secondary" onClick={() => setOpen(true)} icon={<Plus aria-hidden className="size-5" />}>Add a place</Button>

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    const n = nick.trim()
    const er: typeof err = {}
    if (!text.trim()) er.addr = 'Enter an address.'
    else if (!place) er.addr = 'Choose an address from the list, or choose “Use as typed”.'
    if (!n) er.nick = 'Enter a name, such as Home or Clinic.'
    else if (s.places.some((p) => p.nickname.toLowerCase() === n.toLowerCase())) er.nick = 'You already have a place with this name.'
    setErr(er)
    if (er.addr) return addrRef.current?.focus()
    if (er.nick) return nickRef.current?.focus()
    addPlace({ nickname: n, text: text.trim(), place: place! })
    showToast(`${n} saved`)
    setText(''); setPlace(null); setNick(''); setOpen(false)
  }

  return (
    <form noValidate onSubmit={submit} className="space-y-4 rounded-2xl bg-mint p-4 sm:p-5">
      <h3 className="m-0 text-[1.125rem] font-bold">Add a place</h3>
      <AddressCombobox
        id="new-place" label="Address" tone="end" placeholder="Address or place name"
        text={text} place={place} error={err.addr} inputRef={(el) => { addrRef.current = el }}
        onChange={(t, p) => { setText(t); setPlace(p); setErr((x) => ({ ...x, addr: undefined })) }}
      />
      <Field id="new-place-name" label="Name for this place" hint="For example: Home, Clinic, Senior center" error={err.nick}>
        <input
          ref={nickRef} id="new-place-name" type="text" maxLength={40} value={nick}
          aria-invalid={!!err.nick || undefined} aria-describedby={describedBy('new-place-name', true, err.nick)}
          onChange={(e) => { setNick(e.target.value); setErr((x) => ({ ...x, nick: undefined })) }}
          className={inputCls(err.nick)}
        />
      </Field>
      <div className="flex flex-wrap gap-2">
        <Button type="submit">Save place</Button>
        <Button kind="ghost" onClick={() => { setOpen(false); setErr({}) }}>Cancel</Button>
      </div>
      <OsmCredit />
    </form>
  )
}
