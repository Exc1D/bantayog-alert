import { useState } from 'react'
import { BellRing } from 'lucide-react'
import { useLanguage } from '../hooks/useLanguage.js'
import { turnOnRinging, useRinging } from '../lib/ringing.js'
import type { MessageKey } from '../utils/translations.js'

const UNBLOCK_STEPS = ['settings.pushStep1', 'settings.pushStep2', 'settings.pushStep3'] as const
const IPHONE_STEPS = ['ring.iphone1', 'ring.iphone2', 'ring.iphone3'] as const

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
  return (
    <div className="text-surface-900">
      <p className="m-0 text-base font-bold leading-snug">{t('settings.push')}</p>
      <p className="m-0 text-[0.9375rem] leading-snug">
        {t(isBlocked ? 'settings.pushBlocked' : 'ring.iphone')}
      </p>
      <HowTo steps={isBlocked ? UNBLOCK_STEPS : IPHONE_STEPS} />
    </div>
  )
}

const TITLE = { report: 'ring.forReport', warnings: 'ring.forWarnings' } as const

/** A warning or an answer that nobody hears comes too late. Gone once the phone rings. */
export function RingOffer({ about }: { about: keyof typeof TITLE }) {
  const { t } = useLanguage()
  const ringing = useRinging()
  const [state, setState] = useState<'idle' | 'asking' | 'failed' | 'done'>('idle')
  const ask = async () => {
    setState('asking')
    setState((await turnOnRinging()) ? 'done' : 'failed')
  }

  if (state === 'done') {
    return (
      <p
        role="status"
        className="m-0 flex items-center gap-2 text-base font-bold leading-snug text-surface-900"
      >
        <BellRing size={22} aria-hidden="true" className="shrink-0 text-brand-600" />
        {t('ring.done')}
      </p>
    )
  }
  if (ringing !== 'off') {
    // An iPhone keeps what was sent from Safari apart, so right after a report it would only confuse.
    const isWorthSaying =
      ringing === 'blocked' || (ringing === 'homeScreen' && about === 'warnings')
    return isWorthSaying ? (
      <section className="rounded-3xl bg-surface-100 p-4">
        <CannotRing why={ringing} />
      </section>
    ) : null
  }
  return (
    <section className="rounded-3xl bg-brand-100 p-4 text-surface-900 [&_p]:m-0">
      <h2 className="m-0 flex items-start gap-2.5 font-display text-xl font-extrabold leading-tight">
        <BellRing size={24} aria-hidden="true" className="shrink-0 text-brand-600" />
        {t(TITLE[about])}
      </h2>
      <p className="mt-1 text-base leading-snug">{t('ring.body')}</p>
      {state === 'failed' ? (
        <p role="alert" className="mt-2 text-base font-bold text-danger-600">
          {t('ring.failed')}
        </p>
      ) : null}
      <button
        type="button"
        onClick={() => void ask()}
        disabled={state === 'asking'}
        className="btn btn--secondary btn--full mt-3"
      >
        {t(
          state === 'asking' ? 'ring.asking' : state === 'failed' ? 'common.tryAgain' : 'ring.yes',
        )}
      </button>
    </section>
  )
}
