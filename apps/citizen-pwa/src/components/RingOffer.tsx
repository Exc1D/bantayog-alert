import { useEffect, useRef, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { BellRing } from 'lucide-react'
import { useHomeTown } from '../hooks/useHomeTown.js'
import { useLanguage } from '../hooks/useLanguage.js'
import { useToast } from '../hooks/useToast.js'
import { useTurnOnRinging, type TurningOn } from '../hooks/useTurnOnRinging.js'
import { ringOnce } from '../lib/ringing.js'
import { MUNICIPALITY_LABELS } from './SubmitReportForm/location-constants.js'
import type { MessageKey } from '../utils/translations.js'

const UNBLOCK_STEPS = ['settings.pushStep1', 'settings.pushStep2', 'settings.pushStep3'] as const
/** The app on the Home Screen has no web address to tap. */
const UNBLOCK_APP_STEPS = ['ring.app1', 'ring.app2', 'ring.app3'] as const
const IPHONE_STEPS = ['ring.iphone1', 'ring.iphone2', 'ring.iphone3'] as const

const isInstalled = () => window.matchMedia('(display-mode: standalone)').matches

function HowTo({ steps }: { steps: readonly MessageKey[] }) {
  const { t } = useLanguage()
  return (
    <details className="group mt-2">
      <summary className="btn btn--secondary btn--full list-none [&::-webkit-details-marker]:hidden">
        {t('settings.pushHow')}
      </summary>
      <ol className="m-0 mt-3 grid list-none grid-cols-1 gap-3 p-0">
        {steps.map((step, index) => (
          <li key={step} className="flex items-center gap-3 text-base leading-snug">
            <span
              aria-hidden="true"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#FFC93C] font-display text-lg font-extrabold"
            >
              {index + 1}
            </span>
            {t(step)}
          </li>
        ))}
      </ol>
    </details>
  )
}

/** The app cannot ask again once the phone says no: only the person can undo it. */
export function CannotRing({ why }: { why: 'blocked' | 'homeScreen' }) {
  const { t } = useLanguage()
  const isBlocked = why === 'blocked'
  const unblock = isInstalled() ? UNBLOCK_APP_STEPS : UNBLOCK_STEPS
  return (
    <div className="text-surface-900">
      <p className="m-0 text-base font-bold leading-snug">{t('ring.cannot')}</p>
      <p className="m-0 mt-1 text-[0.9375rem] leading-snug">
        {t(isBlocked ? 'settings.pushBlocked' : 'ring.iphone')}
      </p>
      <HowTo steps={isBlocked ? unblock : IPHONE_STEPS} />
    </div>
  )
}

/** They hear the sound, learn whether the phone is silent, and can let the family hear it. */
export function HearIt() {
  const { t } = useLanguage()
  const { toast } = useToast()
  return (
    <button
      type="button"
      className="btn btn--secondary btn--full mt-3"
      onClick={() => {
        ringOnce(t('ring.hearTitle'), t('ring.hearBody')).catch((err: unknown) => {
          console.error('[ringing] could not ring', err)
          toast(t('ring.hearFailed'), 'error')
        })
      }}
    >
      {t('ring.hear')}
    </button>
  )
}

function Done({ canHearIt }: { canHearIt: boolean }) {
  const { t } = useLanguage()
  const line = useRef<HTMLParagraphElement>(null)
  // The button they pressed is gone.
  useEffect(() => {
    line.current?.focus({ preventScroll: true })
  }, [])
  return (
    <section className="rounded-3xl bg-brand-100 p-4 text-surface-900">
      <p
        ref={line}
        tabIndex={-1}
        role="status"
        className="m-0 flex items-start gap-2.5 text-base leading-snug outline-none"
      >
        <BellRing size={24} aria-hidden="true" className="shrink-0 text-brand-600" />
        <span>
          <strong>{t('ring.done')}</strong> {t('ring.keepOn')}
        </span>
      </p>
      {canHearIt ? <HearIt /> : null}
    </section>
  )
}

/** Else the card is gone, and they wait for a ring that never comes. */
function JustBlocked() {
  const { t } = useLanguage()
  const line = useRef<HTMLParagraphElement>(null)
  useEffect(() => {
    line.current?.focus({ preventScroll: true })
  }, [])
  return (
    <section className="rounded-3xl bg-surface-100 p-4 text-surface-900">
      <p
        ref={line}
        tabIndex={-1}
        role="status"
        className="m-0 text-base font-bold leading-snug outline-none"
      >
        {t('ring.justBlocked')}
      </p>
      <Link to="/settings" className="btn btn--secondary btn--full mt-3 no-underline">
        {t('ring.toSettings')}
      </Link>
    </section>
  )
}

const TITLE = { report: 'ring.forReport', warnings: 'ring.forWarnings' } as const

interface Offer {
  about: keyof typeof TITLE
  /** Something here matters more, like 911. Then it only offers. */
  isQuiet?: boolean
  /** A real alarm is on. Nobody must take a try for the second one. */
  isEmergency?: boolean
  children?: ReactNode
}

/** As long as nobody says where they live, it rings for every town. */
function useRingPlace(): string {
  const homeTown = useHomeTown()
  return (homeTown && MUNICIPALITY_LABELS[homeTown]) ?? 'Camarines Norte'
}

function Ask({ about, isQuiet = false, children, turning }: Offer & { turning: TurningOn }) {
  const { t } = useLanguage()
  const { ringing, isBusy, whyNot, busyWords, turnOn } = turning
  const words = whyNot ? 'common.tryAgain' : 'ring.yes'
  const place = useRingPlace()
  return (
    <section className="rounded-3xl bg-brand-100 p-4 text-surface-900">
      <h2 className="m-0 flex items-start gap-2.5 font-display text-xl font-extrabold leading-tight large:flex-col">
        <BellRing size={24} aria-hidden="true" className="shrink-0 text-brand-600" />
        {t(TITLE[about])}
      </h2>
      <p className="m-0 mt-2 text-base leading-snug">{t('ring.body', { place })}</p>
      {whyNot ? (
        <p role="alert" className="m-0 mt-2 text-base font-bold leading-snug text-danger-600">
          {t(whyNot)}
        </p>
      ) : null}
      {ringing === 'ask' && !whyNot && !isBusy ? (
        <p className="m-0 mt-2 text-base font-bold leading-snug">{t('ring.willAsk')}</p>
      ) : null}
      {isBusy ? (
        // Not on the button: they would press "Tap Allow" here, and not in the question.
        <p role="status" className="m-0 mt-3 text-base font-bold leading-snug">
          {t(busyWords)}
        </p>
      ) : (
        <>
          <button
            type="button"
            onClick={() => void turnOn()}
            className={`btn btn--full mt-3 ${isQuiet ? 'btn--secondary' : 'btn--primary'}`}
          >
            {t(words)}
          </button>
          {children}
        </>
      )}
    </section>
  )
}

/** A warning or an answer that nobody hears comes too late. Gone once the phone rings. */
export function RingOffer({ isEmergency = false, ...offer }: Offer) {
  const turning = useTurnOnRinging()
  const { ringing, isDone, hasTried } = turning
  const isInTheWay = offer.about === 'report' || offer.isQuiet
  if (isDone) return <Done canHearIt={!isEmergency && !offer.isQuiet} />
  if (ringing === 'ask' || ringing === 'off') return <Ask {...offer} turning={turning} />
  if (ringing === 'on' || ringing === 'never') return null
  // All the steps would only stand in the way here.
  if (isInTheWay) return hasTried ? <JustBlocked /> : null
  return (
    <section className="rounded-3xl bg-surface-100 p-4">
      <CannotRing why={ringing} />
    </section>
  )
}
