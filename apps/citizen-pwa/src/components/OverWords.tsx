import { useState } from 'react'
import type { AlertDoc } from '@bantayog/shared-types'
import { useLanguage } from '../hooks/useLanguage.js'
import { useAlerts } from '../hooks/useAlerts.js'
import { useHomeTown } from '../hooks/useHomeTown.js'
import {
  coversTown,
  isEvacuation,
  stillHolds,
  titleElsewhere,
  townsOf,
  type WayOut,
} from './HomeTab/town-status.js'

/** What is over, without sending anybody home before every danger there is over. */
export function OverWords({ alert }: { alert: AlertDoc }) {
  const { t } = useLanguage()
  const townId = useHomeTown()
  const { alerts } = useAlerts()
  const [now] = useState(() => Date.now())
  if (alert.overNote === undefined) return null
  const holds = stillHolds(alert, { alerts, now, townId })
  if (!holds) {
    return (
      <>
        {t('alerts.over')} {alert.overNote}
      </>
    )
  }
  if (!holds.isCurrent) return <>{t('alerts.overUnsaid')}</>
  const title = coversTown(holds.alert, townId)
    ? holds.alert.title
    : `${titleElsewhere(holds.alert)}, ${townsOf(holds.alert)}`
  return <>{t('alerts.overStill', { title })}</>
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
