import type { AlertDoc } from '@bantayog/shared-types'
import { useLanguage } from '../hooks/useLanguage.js'
import { useHomeTown } from '../hooks/useHomeTown.js'
import {
  coversTown,
  isEvacuation,
  titleElsewhere,
  townsOf,
  type WayOut,
} from './HomeTab/town-status.js'

/** What is over, without sending anybody home while something else still holds. */
export function OverWords({ alert, out }: { alert: AlertDoc; out: WayOut | null }) {
  const { t } = useLanguage()
  const townId = useHomeTown()
  if (alert.overNote === undefined) return null
  if (out) {
    const isHere = coversTown(out.alert, townId)
    const title = isHere ? out.alert.title : `${titleElsewhere(out.alert)}, ${townsOf(out.alert)}`
    return <>{t('alerts.overStill', { title })}</>
  }
  return (
    <>
      {t('alerts.over')} {alert.overNote}
    </>
  )
}

/** An order to leave names a center, but from the sea only a high place helps. */
export function HighGroundFirst({ alert, out }: { alert: AlertDoc; out: WayOut | null }) {
  const { t } = useLanguage()
  const townId = useHomeTown()
  if (out?.to !== 'high_ground' || !isEvacuation(alert) || !coversTown(alert, townId)) return null
  return (
    <span className="mb-2 block text-[1.0625rem] font-bold leading-snug text-surface-900">
      {t('alerts.highGroundFirst')}
    </span>
  )
}
