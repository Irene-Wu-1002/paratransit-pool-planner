import { useEffect, useId, useRef, useState } from 'react'
import { ALargeSmall } from 'lucide-react'
import { useStore } from '../lib/store'
import type { TextSize } from '../lib/types'
import { Button, cx } from './ui'

export const TEXT_SIZES: [TextSize, string, string][] = [
  ['standard', 'Standard', 'text-[1.125rem]'],
  ['large', 'Large', 'text-[1.3rem]'],
  ['largest', 'Largest', 'text-[1.5rem]'],
]

/** Three large choices that apply right away. Each picker gets its own radio group name, so two on one page never clash. */
export function TextSizePicker({ row = false }: { row?: boolean }) {
  const { s, setPrefs, announce } = useStore()
  const name = useId()
  return (
    <fieldset className="m-0 min-w-0 border-0 p-0">
      <legend className="sr-only">Text size</legend>
      <div className={cx('grid gap-2', row && 'sm:grid-cols-3')}>
        {TEXT_SIZES.map(([k, l, cls]) => (
          <label
            key={k}
            className={cx(
              'flex min-h-16 cursor-pointer items-center gap-3 rounded-2xl border px-4 py-3 has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-[#1F5FBF]',
              s.prefs.text === k ? 'border-brand bg-tint' : 'border-line-strong bg-white hover:bg-canvas',
            )}
          >
            <input type="radio" name={name} checked={s.prefs.text === k} onChange={() => { setPrefs({ text: k }); announce(`${l} text`) }} className="size-6 shrink-0 accent-brand" />
            <span aria-hidden className={cx('font-extrabold', cls)}>Aa</span>
            <span className="font-bold">{l}</span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}

/**
 * Always-visible "Text size" control: opens the picker in place, so riders never lose their spot to change it.
 * Styled as a quiet link (no border or fill) so it stays findable without competing with the page's main action.
 */
export function TextSizeButton({ className, onDark = false }: { className?: string; onDark?: boolean }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className={cx('inline-flex min-h-12 shrink-0 items-center gap-1.5 rounded-xl px-3 text-[1rem] font-bold', onDark ? 'text-white hover:bg-white/15' : 'text-brand-dark hover:bg-tint', className)}
      >
        <ALargeSmall aria-hidden className="size-6" /> Text size
      </button>
      {open && <TextSizeDialog onClose={() => setOpen(false)} />}
    </>
  )
}

function TextSizeDialog({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current
    if (d && !d.open) d.showModal()
  }, [])
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      aria-labelledby="text-size-title"
      className="m-auto max-h-[90dvh] w-[min(92vw,26rem)] overflow-y-auto rounded-3xl border border-line bg-white p-0 text-ink shadow-2xl backdrop:bg-black/50"
    >
      <div className="p-6">
        <h2 id="text-size-title" className="m-0 text-[1.375rem] leading-tight font-bold">Text size</h2>
        <p className="mt-1 mb-4 text-ink-2">Changes apply right away.</p>
        <TextSizePicker />
        <Button block className="mt-5" onClick={() => ref.current?.close()}>Done</Button>
      </div>
    </dialog>
  )
}
