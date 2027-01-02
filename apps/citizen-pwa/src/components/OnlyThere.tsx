import { useState } from 'react'
import type { AlertDoc } from '@bantayog/shared-types'
import { useHomeBarangay } from '../hooks/useHomeBarangay.js'
import { useLanguage } from '../hooks/useLanguage.js'
import { BarangaySelect } from './BarangaySelect.js'

/** More names than this are a list, not a sentence. The warning itself has them all. */
const MOST_NAMED = 3

function useWords({ barangays = [] }: AlertDoc) {
  const { t } = useLanguage()
  if (barangays.length === 0) return null
  if (barangays.length > MOST_NAMED) {
    return { inside: t('alerts.ifYouAreThere'), outside: t('alerts.notThere') }
  }
  const last = barangays.at(-1) ?? ''
  const before = barangays.slice(0, -1).join(', ')
  const place = before ? t('alerts.orPlace', { before, last }) : last
  return { inside: t('alerts.ifYouAreIn', { place }), outside: t('alerts.notIn', { place }) }
}

/**
 * Whom the next lines are for, in an alert for this town. Nothing when that is everybody,
 * or when the title says already that it is for them.
 */
export function IfYouAreThere({ alert }: { alert: AlertDoc }) {
  const { t } = useLanguage()
  const words = useWords(alert)
  const mine = useHomeBarangay()
  if (!words || (mine && alert.barangays?.includes(mine))) return null
  if (!mine) return <>{words.inside}</>
  return (
    <>
      <span className="mb-3 block">{t('alerts.youAreElsewhere', { place: mine })}</span>{' '}
      {words.inside}:
    </>
  )
}

/**
 * For everybody else in the town, and the way to say where they are. Never that they are
 * safe: nobody knows that.
 */
export function IfYouAreNot({ alert }: { alert: AlertDoc }) {
  const { t } = useLanguage()
  const words = useWords(alert)
  const mine = useHomeBarangay()
  const [hasChosen, setHasChosen] = useState(false)
  if (!words) return null
  const isForThem = mine !== undefined && alert.barangays?.includes(mine)
  return (
    <>
      {mine ? null : (
        <p className="m-0 mt-3 text-base font-semibold leading-snug">{words.outside}</p>
      )}
      <BarangaySelect
        className="mt-3"
        onChoose={() => {
          setHasChosen(true)
        }}
      />
      {/* The title changes too, but it can be far above what they just pressed. */}
      <p role="status" className="m-0 mt-2 text-base font-bold leading-snug empty:hidden">
        {hasChosen && mine
          ? t(isForThem ? 'alerts.isForYou' : 'alerts.youAreElsewhere', { place: mine })
          : null}
      </p>
    </>
  )
}
