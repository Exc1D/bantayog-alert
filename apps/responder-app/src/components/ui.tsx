import {
  useEffect,
  useId,
  useRef,
  type ComponentProps,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
} from 'react'
import { X, type LucideIcon } from 'lucide-react'
import type { Words } from '../lib/filipino'
import { tick } from '../lib/alarm'
import { t, translated } from '../lib/language'
import styles from './ui.module.css'

const join = (...names: (string | false | undefined)[]) => names.filter(Boolean).join(' ')

type Look = 'plain' | 'go' | 'danger' | 'sos' | 'call' | 'quiet'
interface LookProps {
  look?: Look
  icon?: LucideIcon
  /** Words at the left, for a list of choices. */
  start?: boolean
}

const lookOf = ({ look = 'plain', start }: LookProps, className?: string) =>
  join(styles.button, look !== 'plain' && styles[look], start && styles.start, className)

export function Button({
  look,
  icon: Icon,
  start,
  className,
  children,
  ...rest
}: LookProps & ComponentProps<'button'>) {
  return (
    <button
      type="button"
      className={lookOf({ ...(look && { look }), ...(start && { start }) }, className)}
      {...rest}
    >
      {Icon && <Icon size={26} strokeWidth={2.4} aria-hidden="true" />}
      <span>{children}</span>
    </button>
  )
}

/** Longer than the second tap of a shaking hand, shorter than reading. */
const STEADY_MS = 500
let sheetClosedAt = -Infinity
let lastDownAt = 0
/**
 * A second tap by a shaking hand goes through a question that is gone, to whatever
 * lies under it. Capture, so that it stops before any button or link hears of it.
 * An SOS is a hold and not a tap: this never stops one.
 */
export function guardTaps(target: Document = document): void {
  target.addEventListener(
    'pointerdown',
    ({ target: on }) => {
      lastDownAt = passed()
      if (on instanceof Element) markEarly(on.closest('a, button'), isSecondTap())
    },
    true,
  )
  target.addEventListener(
    'click',
    (event) => {
      if (event.detail === 0 || lastDownAt - sheetClosedAt >= STEADY_MS) return
      event.preventDefault()
      event.stopPropagation()
    },
    true,
  )
}

/** A tap that will not count must not look as if it did. */
function markEarly(button: Element | null, isEarly: boolean) {
  button?.toggleAttribute('data-early', isEarly)
}

/** Not the time of day: a phone that corrects its clock must not go deaf. */
export const passed = () => performance.now()

/** For a finger that comes down now: it may be meant for the question that is gone. */
export const isSecondTap = () => passed() - sheetClosedAt < STEADY_MS

/**
 * A tap counts only when the finger came down on this button, and the button was
 * there long enough to be read. Lifting a finger that was already on the screen
 * is a tap too, for the browser.
 */
function useSteady() {
  const since = useRef(Infinity)
  const downAt = useRef(0)
  useEffect(() => {
    since.current = passed()
  }, [])
  return {
    onPointerDown: ({ currentTarget }: PointerEvent) => {
      downAt.current = passed()
      if (downAt.current - since.current < STEADY_MS) markEarly(currentTarget, true)
    },
    // A keyboard or a screen reader has no finger, and then detail is 0.
    isMeant: ({ detail }: MouseEvent) =>
      (detail === 0 ? passed() : downAt.current) - since.current >= STEADY_MS,
  }
}

/**
 * For a button that comes up where another one was a moment ago. A tap that was
 * meant for that one must not answer this question.
 */
export function SteadyButton({ onClick, ...rest }: LookProps & ComponentProps<'button'>) {
  const { onPointerDown, isMeant } = useSteady()
  return (
    <Button
      onPointerDown={onPointerDown}
      onClick={(event) => {
        if (!isMeant(event)) return
        onClick?.(event)
        tick()
      }}
      {...rest}
    />
  )
}

/** Looks the same and opens the phone's own dialer or map. A second tap by accident must not. */
export function ButtonLink({
  look,
  icon: Icon,
  start,
  className,
  href,
  children,
  onOpen,
  ...rest
}: LookProps & Omit<ComponentProps<'a'>, 'onClick'> & { onOpen?: () => void }) {
  const { onPointerDown, isMeant } = useSteady()
  return (
    <a
      href={href}
      className={lookOf({ ...(look && { look }), ...(start && { start }) }, className)}
      onPointerDown={onPointerDown}
      onClick={(event) => {
        if (isMeant(event)) onOpen?.()
        else event.preventDefault()
      }}
      {...rest}
    >
      {Icon && <Icon size={26} strokeWidth={2.4} aria-hidden="true" />}
      <span>{children}</span>
    </a>
  )
}

interface NoticeProps extends ComponentProps<'div'> {
  tone?: 'plain' | 'warn' | 'risk' | 'good'
  icon: LucideIcon
}

export function Notice({ tone = 'plain', icon: Icon, children, className, ...rest }: NoticeProps) {
  return (
    <div className={join(styles.notice, tone !== 'plain' && styles[tone], className)} {...rest}>
      <Icon size={24} strokeWidth={2.4} aria-hidden="true" />
      <div>{children}</div>
    </div>
  )
}

/** Questions come from the bottom, where the thumb is. */
export function Sheet({
  title,
  back = 'Go back',
  onClose,
  children,
}: {
  title: string
  /** The way out, in words that answer the title. */
  back?: Words
  onClose: () => void
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  useEffect(() => {
    const dialog = ref.current
    if (dialog && !dialog.open) dialog.showModal()
    return () => {
      sheetClosedAt = passed()
    }
  }, [])
  return (
    <dialog ref={ref} className={styles.sheet} aria-labelledby={titleId} onClose={onClose}>
      <h2 id={titleId}>{title}</h2>
      <div className={styles.choices}>
        {children}
        <SteadyButton icon={X} look="quiet" onClick={onClose}>
          {t(back)}
        </SteadyButton>
      </div>
    </dialog>
  )
}

/** One tap is the whole answer. Anything else can be written. */
export function Choices({
  words,
  onPick,
}: {
  words: readonly string[]
  onPick: (word: string) => void
}) {
  return words.map((word) => (
    <SteadyButton
      key={word}
      start
      onClick={() => {
        onPick(word)
      }}
    >
      {translated(word)}
    </SteadyButton>
  ))
}
