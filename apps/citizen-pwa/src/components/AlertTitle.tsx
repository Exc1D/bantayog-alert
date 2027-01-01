import type { AlertDoc } from '@bantayog/shared-types'
import { coversTown, isEvacuation, titleElsewhere } from './HomeTab/town-status.js'

/** "Leave now" stands on its own line, and only where people have to leave. */
export function AlertTitle({ alert, townId }: { alert: AlertDoc; townId: string | undefined }) {
  if (!coversTown(alert, townId)) return <>{titleElsewhere(alert)}</>
  const cut = isEvacuation(alert) ? alert.title.indexOf('. ') + 1 : 0
  if (cut === 0) return <>{alert.title}</>
  return (
    <>
      {alert.title.slice(0, cut)} <span className="block">{alert.title.slice(cut + 1)}</span>
    </>
  )
}
