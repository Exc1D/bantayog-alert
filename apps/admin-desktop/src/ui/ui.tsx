import {
  createElement,
  useId,
  type ButtonHTMLAttributes,
  type ComponentProps,
  type ReactNode,
  type TextareaHTMLAttributes,
} from 'react'
import { Check, X } from 'lucide-react'
import { typeIcon } from './type-icons'
import type { Severity } from '../lib/incidents'
import { DANGER } from '../lib/words'
import { useFocusTrap } from '../hooks/useFocusTrap'

const BUTTON = {
  act: 'bg-act text-white hover:bg-[#1d4fd0]',
  stop: 'bg-stop text-white hover:bg-[#a92020]',
  warn: 'bg-warn text-black hover:bg-[#ffc873]',
  plain: 'border border-line bg-raised text-ink hover:bg-[#263043]',
  bare: 'text-soft hover:bg-raised hover:text-ink',
}

export function Button({
  look = 'plain',
  big = false,
  busy = false,
  paused = false,
  children,
  className = '',
  disabled,
  onClick,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  look?: keyof typeof BUTTON
  big?: boolean
  busy?: boolean
  /** Does nothing for a moment, without losing the keyboard's place. */
  paused?: boolean
}) {
  return (
    <button
      type="button"
      {...rest}
      onClick={paused ? undefined : onClick}
      aria-disabled={paused || undefined}
      disabled={Boolean(disabled) || busy}
      aria-busy={busy || undefined}
      className={`inline-flex items-center justify-center gap-2 rounded-lg px-4 font-semibold leading-tight transition-colors disabled:cursor-not-allowed disabled:opacity-50 aria-disabled:cursor-wait aria-disabled:opacity-50 ${big ? 'min-h-14 text-[17px]' : 'min-h-11 text-[15px]'} ${BUTTON[look]} ${className}`}
    >
      {busy && (
        <span
          aria-hidden="true"
          className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white"
        />
      )}
      {children}
    </button>
  )
}

const TONE = {
  alarm: 'bg-alarm/15 text-alarm',
  warn: 'bg-warn/15 text-warn',
  good: 'bg-good/15 text-good',
  info: 'bg-info/15 text-info',
  quiet: 'bg-raised text-soft',
}

export type Tone = keyof typeof TONE

export function Tag({ tone = 'quiet', children }: { tone?: Tone; children: ReactNode }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-2 py-0.5 text-[13px] font-semibold ${TONE[tone]}`}
    >
      {children}
    </span>
  )
}

const SEVERITY = {
  high: { tone: 'text-alarm', shape: 'bg-alarm/15 ring-2 ring-alarm' },
  medium: { tone: 'text-warn', shape: 'bg-warn/10 ring-1 ring-warn/60' },
  low: { tone: 'text-soft', shape: 'bg-raised ring-1 ring-line' },
}

/** The danger level in words, so nobody has to tell red from amber. */
export function DangerWord({ severity, partial }: { severity: Severity; partial?: boolean }) {
  if (partial) return <span className="font-semibold text-soft">Getting the details…</span>
  return <span className={`font-semibold ${SEVERITY[severity].tone}`}>{DANGER[severity]}</span>
}

/** What kind of emergency. The danger level stands next to it, in words. */
export function TypeIcon({
  type,
  severity,
  partial = false,
  size = 40,
}: {
  type: string
  severity: Severity
  partial?: boolean
  size?: number
}) {
  const { tone, shape } = SEVERITY[partial ? 'low' : severity]
  return (
    <span
      aria-hidden="true"
      title={partial ? undefined : DANGER[severity]}
      style={{ width: size, height: size }}
      className={`grid shrink-0 place-items-center rounded-xl ${shape} ${tone}`}
    >
      {createElement(typeIcon(type), { size: size * 0.52, strokeWidth: 2.2, 'aria-hidden': true })}
    </span>
  )
}

const FIELD =
  'w-full rounded-lg border border-line bg-base px-3 text-[15px] text-ink placeholder:text-quiet'

export function Field({
  label,
  hint,
  ...rest
}: { label: string; hint?: string } & ComponentProps<'input'>) {
  const id = useId()
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-[14px] font-semibold text-soft">
        {label}
      </label>
      <input id={id} {...rest} className={`${FIELD} min-h-11`} />
      {hint && <p className="mt-1 text-[13px] text-quiet">{hint}</p>}
    </div>
  )
}

/** Words past the end are not taken, so say it before that happens. */
function LettersLeft({ value, maxLength }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  if (maxLength === undefined || typeof value !== 'string') return null
  const left = maxLength - value.length
  if (left > maxLength / 5) return null
  return (
    <p role="status" className="mt-1 text-[14px] font-semibold text-warn">
      {left > 0 ? `${String(left)} letters left` : 'Full. What you type now is not added.'}
    </p>
  )
}

export function TextArea({
  label,
  hint,
  ...rest
}: { label: string; hint?: string } & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const id = useId()
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-[14px] font-semibold text-soft">
        {label}
      </label>
      <textarea id={id} rows={3} {...rest} className={`${FIELD} py-2`} />
      <LettersLeft {...rest} />
      {hint && <p className="mt-1 text-[13px] text-quiet">{hint}</p>}
    </div>
  )
}

export function Select({
  label,
  value,
  onChange,
  options,
  hideLabel = false,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  options: { value: string; label: string }[]
  hideLabel?: boolean
}) {
  const id = useId()
  return (
    <div>
      <label
        htmlFor={id}
        className={hideLabel ? 'sr-only' : 'mb-1 block text-[14px] font-semibold text-soft'}
      >
        {label}
      </label>
      <select
        id={id}
        value={value}
        onChange={(e) => {
          onChange(e.target.value)
        }}
        className={`${FIELD} min-h-11`}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  )
}

export function Dialog({
  title,
  onClose,
  isKept = false,
  isSteady = false,
  children,
}: {
  title: string
  onClose: () => void
  /** A click beside it does nothing: too much would be lost by a slip of the hand. */
  isKept?: boolean
  /** What is in it can grow while it is open. Its top stays, so nothing moves under a finger. */
  isSteady?: boolean
  children: ReactNode
}) {
  const id = useId()
  const box = useFocusTrap(onClose)
  return (
    <div
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !isKept) onClose()
      }}
      // Opened inside a spaced list, it would get that list's margin.
      className={`!m-0 fixed inset-0 z-[1200] flex items-end justify-center bg-black/70 sm:p-4 ${isSteady ? 'sm:items-start sm:pt-[10dvh]' : 'sm:items-center'}`}
    >
      <div
        ref={box}
        role="dialog"
        aria-modal="true"
        aria-labelledby={id}
        className={`w-full max-w-lg overflow-y-auto rounded-t-2xl border border-line bg-panel p-5 sm:rounded-2xl ${isSteady ? 'h-[92dvh] sm:h-auto sm:max-h-[80dvh]' : 'max-h-[92dvh]'}`}
      >
        <div className="mb-4 flex items-start justify-between gap-3">
          <h2 id={id} className="text-[19px] font-bold">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="-m-2 grid h-11 w-11 place-items-center rounded-lg text-soft hover:bg-raised"
          >
            <X size={20} />
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}

/** The buttons under a dialog: the action on the right, the way out beside it. */
export function DialogButtons({
  missing,
  confirm,
  children,
}: {
  /** Something to tick that the buttons depend on. */
  confirm?: ReactNode
  /** What still has to be filled in, while the action cannot be used. */
  missing?: string | false | undefined
  children: ReactNode
}) {
  return (
    // Always in view, so nobody has to swipe past a map or a long list to find them.
    <div className="sticky -bottom-5 z-10 -mx-5 -mb-5 mt-3 border-t border-line bg-panel px-5 pb-5 pt-2">
      {confirm}
      <p role="status" className="mb-2 text-[14px] font-semibold text-warn sm:text-right">
        {missing}
      </p>
      {/* Side by side where they fit. Where they do not, the action comes first. */}
      <div className="flex flex-wrap-reverse gap-2 [&>*]:grow sm:justify-end sm:[&>*]:grow-0">
        {children}
      </div>
    </div>
  )
}

/** Where something belongs that the server has not told us yet. */
export function Getting({ children }: { children: ReactNode }) {
  return (
    <p role="status" className="flex min-h-11 items-center text-[14px] text-soft">
      {children}
    </p>
  )
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="rounded-xl border border-dashed border-line px-5 py-8 text-center">
      <p className="font-semibold text-ink">{title}</p>
      {children && <div className="mx-auto mt-1 max-w-sm text-[14px] text-quiet">{children}</div>}
    </div>
  )
}

export function Page({
  title,
  hint,
  action,
  children,
}: {
  title: string
  hint: string
  action?: ReactNode
  children: ReactNode
}) {
  return (
    <main id="main-content" className="relative min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-[24px] font-bold leading-tight">{title}</h1>
            <p className="mt-1 text-soft">{hint}</p>
          </div>
          {action}
        </div>
        {children}
      </div>
    </main>
  )
}

/** A tick box or round choice, drawn large enough to see. Put it inside a <label>. */
export function Tick({
  type,
  id,
  name,
  checked,
  disabled = false,
  onChange,
}: {
  type: 'checkbox' | 'radio'
  id?: string
  name?: string
  checked: boolean
  disabled?: boolean
  onChange: () => void
}) {
  return (
    <>
      <input
        type={type}
        disabled={disabled}
        id={id}
        name={name}
        checked={checked}
        onChange={onChange}
        className="peer sr-only"
      />
      <span
        aria-hidden="true"
        className={`grid h-6 w-6 shrink-0 place-items-center border-2 peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-info ${type === 'radio' ? 'rounded-full' : 'rounded-md'} ${checked ? 'border-info bg-info' : 'border-quiet'}`}
      >
        {checked && <Check size={16} strokeWidth={3.5} color="#0a0d13" />}
      </span>
    </>
  )
}

/** One thing to tick, in words. */
export function TickRow({
  label,
  checked,
  onChange,
}: {
  label: string
  checked: boolean
  onChange: () => void
}) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center gap-3 font-semibold">
      <Tick type="checkbox" checked={checked} onChange={onChange} />
      {label}
    </label>
  )
}
