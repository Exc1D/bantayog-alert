import type { ReactNode } from 'react'
import { CircleCheck, Clock } from 'lucide-react'
import type { AlertDoc } from '@bantayog/shared-types'
import { useLanguage } from '../hooks/useLanguage.js'
import { whenSaid } from '../lib/when-said.js'
import { getSeverityPresentation } from '../utils/status-registry.js'

const SHAPE = 'inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold'

const Past = ({ children }: { children: ReactNode }) => (
  <span className={`${SHAPE} bg-surface-200 text-surface-900`}>{children}</span>
)

/** How dangerous it is. What is past is never called a danger. Spans only, for inside a button. */
export function AlertBadge({ alert, isCurrent }: { alert: AlertDoc; isCurrent: boolean }) {
  const { t } = useLanguage()
  if (alert.overNote !== undefined) {
    return (
      <Past>
        <CircleCheck size={14} aria-hidden="true" />
        {t('alerts.overBadge')}
      </Past>
    )
  }
  if (!isCurrent) {
    return (
      <Past>
        <Clock size={14} aria-hidden="true" />
        {alert.endsAt ? t('alerts.until', { when: whenSaid(alert.endsAt) }) : t('alerts.old')}
      </Past>
    )
  }
  const { bg, fg, icon: Icon, labelKey } = getSeverityPresentation(alert.severity)
  return (
    <span className={SHAPE} style={{ backgroundColor: bg, color: fg }}>
      <Icon size={14} />
      {t(labelKey)}
    </span>
  )
}
