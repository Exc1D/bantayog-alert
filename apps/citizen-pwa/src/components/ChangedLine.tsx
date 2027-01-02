import type { AlertDoc } from '@bantayog/shared-types'
import { useLanguage } from '../hooks/useLanguage.js'
import { changedWhen } from '../lib/sent-when.js'

/** Above the title, or they take it for the one they know. A span, for inside a button. */
export function ChangedLine({ alert }: { alert: AlertDoc }) {
  const { t } = useLanguage()
  const words = changedWhen(alert, t)
  if (!words) return null
  return <span className="block text-base font-bold leading-snug text-danger-600">{words}</span>
}
