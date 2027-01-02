import type { AlertDoc } from '@bantayog/shared-types'
import type { useLanguage } from '../hooks/useLanguage.js'
import { compactTimeKey } from './time-ago.js'

/** "5m ago", or "changed 5m ago": who read it before has to read it again. */
export function sentWhen(
  { publishedAt, changedAt }: AlertDoc,
  t: ReturnType<typeof useLanguage>['t'],
  now?: number,
): string {
  const { key, count } = compactTimeKey(changedAt ?? publishedAt, now)
  const time = t(key, { count })
  return changedAt === undefined ? time : t('alerts.changed', { time })
}

/** What was changed since is new again, also to somebody who read it before. */
export const versionOf = ({ id, changedAt }: AlertDoc): string =>
  changedAt === undefined ? id : `${id}:${String(changedAt)}`
