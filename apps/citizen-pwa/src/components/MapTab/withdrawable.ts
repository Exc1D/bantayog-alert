import type { ReportStatus } from '@bantayog/shared-types'
import type { MyReport } from './types.js'

const NOT_ACTED_ON: ReadonlySet<ReportStatus> = new Set(['new', 'awaiting_verify'])

/**
 * A person can take a report back until staff have acted on it. Without the
 * server's id there is nothing to withdraw: only the copy here would vanish.
 */
export function canWithdraw({ id, status }: MyReport): boolean {
  return id !== undefined && NOT_ACTED_ON.has(status)
}
