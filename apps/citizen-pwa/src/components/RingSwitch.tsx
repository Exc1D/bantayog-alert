import { useState } from 'react'
import { useLanguage } from '../hooks/useLanguage.js'
import { useTurnOnRinging } from '../hooks/useTurnOnRinging.js'
import { turnOffRinging } from '../lib/ringing.js'
import { CannotRing, HearIt } from './RingOffer.js'
import { Toggle } from './Toggle.js'

/** The same as the offer, for whoever looks for it in Settings. Here it can also be turned off. */
export function RingSwitch() {
  const { t } = useLanguage()
  const { ringing, isBusy, whyNot, busyWords, turnOn } = useTurnOnRinging()
  const [stopping, setStopping] = useState<'no' | 'busy' | 'failed'>('no')
  const turnOff = async () => {
    setStopping('busy')
    try {
      await turnOffRinging()
      setStopping('no')
    } catch (err: unknown) {
      console.error('[settings] the phone still rings', err)
      setStopping('failed')
    }
  }

  if (ringing === 'blocked' || ringing === 'homeScreen') return <CannotRing why={ringing} />
  const isOn = ringing === 'on'
  const wrong = isOn ? stopping === 'failed' && 'settings.pushStillOn' : whyNot
  const doing = isBusy ? busyWords : stopping === 'busy' && 'ring.stopping'
  return (
    <>
      <div className="flex min-h-12 items-center justify-between gap-3">
        <p className="m-0 min-w-0 text-base font-bold leading-snug text-surface-900">
          {t('settings.push')}
          {doing ? (
            <span role="status" className="block font-normal">
              {t(doing)}
            </span>
          ) : null}
        </p>
        <Toggle
          checked={isOn}
          disabled={doing !== false}
          label={t('settings.push')}
          onChange={(next) => void (next ? turnOn() : turnOff())}
        />
      </div>
      {wrong && !doing ? (
        <p role="alert" className="m-0 mt-1 text-base font-bold leading-snug text-danger-600">
          {t(wrong)}
        </p>
      ) : null}
      {isOn ? <HearIt /> : null}
    </>
  )
}
