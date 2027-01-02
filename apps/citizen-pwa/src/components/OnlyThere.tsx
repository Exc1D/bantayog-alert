import type { AlertDoc } from '@bantayog/shared-types'
import { useLanguage } from '../hooks/useLanguage.js'

/** More names than this are a list, not a sentence. The warning itself has them all. */
const MOST_NAMED = 3

function useWords({ barangays = [] }: AlertDoc) {
  const { t } = useLanguage()
  if (barangays.length === 0) return null
  if (barangays.length > MOST_NAMED) {
    return { inside: t('alerts.ifYouAreThere'), outside: t('alerts.notThere') }
  }
  const place = barangays.join(', ')
  return { inside: t('alerts.ifYouAreIn', { place }), outside: t('alerts.notIn', { place }) }
}

/** Whom the next lines are for. Nothing when that is the whole town. */
export function IfYouAreThere({ alert }: { alert: AlertDoc }) {
  const words = useWords(alert)
  return words ? <>{words.inside}</> : null
}

/** For everybody else in the town. Never that they are safe: nobody knows that. */
export function IfYouAreNot({ alert }: { alert: AlertDoc }) {
  const words = useWords(alert)
  if (!words) return null
  return <p className="m-0 mt-3 text-base font-semibold leading-snug">{words.outside}</p>
}
