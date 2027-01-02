import { useState } from 'react'
import { useLanguage } from '../../hooks/useLanguage.js'
import { useRinging } from '../../lib/ringing.js'
import { readFromPhone, saveToPhone } from '../../lib/phone-store.js'
import { RingOffer } from '../RingOffer.js'

const LATER_KEY = 'bantayog_ring_later'
const WAIT_MS = 30 * 24 * 60 * 60 * 1000

/** The offer on a calm day. Whoever says no is left alone for a month. Alerts still has it. */
export function RingAtHome({ now }: { now: number }) {
  const { t } = useLanguage()
  const ringing = useRinging()
  const [saidLaterAt, setSaidLaterAt] = useState(() => Number(readFromPhone(LATER_KEY)) || 0)
  if (now - saidLaterAt < WAIT_MS) return null
  return (
    <RingOffer about="warnings" isQuiet>
      {ringing === 'ask' || ringing === 'off' ? (
        <button
          type="button"
          className="mt-1 min-h-12 w-full border-0 bg-transparent text-base font-bold text-surface-900"
          onClick={() => {
            saveToPhone(LATER_KEY, now)
            setSaidLaterAt(now)
          }}
        >
          {t('onboarding.install.notNow')}
        </button>
      ) : null}
    </RingOffer>
  )
}
