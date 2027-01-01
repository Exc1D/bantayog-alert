import type { AlertDoc } from '@bantayog/shared-types'
import { useLanguage } from '../hooks/useLanguage.js'
import type { WayOut } from './HomeTab/town-status.js'

/** What is over, without sending anybody home while something else still holds. */
export function OverWords({ alert, out }: { alert: AlertDoc; out: WayOut | null }) {
  const { t } = useLanguage()
  if (alert.overNote === undefined) return null
  if (out) return <>{t('alerts.overStill', { title: out.alert.title })}</>
  return (
    <>
      {t('alerts.over')} {alert.overNote}
    </>
  )
}
