import {
  useEffect,
  useId,
  useRef,
  type ComponentProps,
  type MouseEvent,
  type ReactNode,
} from 'react'
import { X, type LucideIcon } from 'lucide-react'
import type { Words } from '../lib/filipino'
import { t, translated } from '../lib/language'
import styles from './ui.module.css'

const join = (...names: (string | false | undefined)[]) => names.filter(Boolean).join(' ')

type Look = 'plain' | 'go' | 'danger' | 'call' | 'quiet'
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
const STEADY_MS = 800

/**
 * A tap counts only when the finger came down on this button, and the button was
 * there long enough to be read. Lifting a finger that was already on the screen
 * is a tap too, for the browser.
 */
function useSteady() {
  const since = useRef(Infinity)
  const downAt = useRef(0)
  useEffect(() => {
    since.current = Date.now()
  }, [])
  return {
    onPointerDown: () => {
      downAt.current = Date.now()
    },
    // A keyboard or a screen reader has no finger, and then detail is 0.
    isMeant: ({ detail }: MouseEvent) =>
      (detail === 0 ? Date.now() : downAt.current) - since.current >= STEADY_MS,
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
        if (isMeant(event)) onClick?.(event)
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
  ...rest
}: LookProps & ComponentProps<'a'>) {
  const { onPointerDown, isMeant } = useSteady()
  return (
    <a
      href={href}
      className={lookOf({ ...(look && { look }), ...(start && { start }) }, className)}
      onPointerDown={onPointerDown}
      onClick={(event) => {
        if (!isMeant(event)) event.preventDefault()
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
export function Choices({ words, onPick }: { words: string[]; onPick: (word: string) => void }) {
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
