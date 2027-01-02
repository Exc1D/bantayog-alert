import type { AlertDoc } from '@bantayog/shared-types'
import type { useLanguage } from '../hooks/useLanguage.js'
import { compactTimeKey, relativeTimeKey } from './time-ago.js'

type Translate = ReturnType<typeof useLanguage>['t']

/** "5m ago" */
export function sentWhen({ publishedAt }: AlertDoc, t: Translate, now?: number): string {
  const { key, count } = compactTimeKey(publishedAt, now)
  return t(key, { count })
}

/** Who read it before has to read it again. Nothing when it is as it was sent. */
export function changedWhen({ changedAt }: AlertDoc, t: Translate, now?: number): string | null {
  if (changedAt === undefined) return null
  const { key, count } = relativeTimeKey(changedAt, now)
  return t('alerts.readAgain', { time: t(key, { count }) })
}

/** What was changed since is new again, also to somebody who read it before. */
export const versionOf = ({ id, changedAt }: AlertDoc): string =>
  changedAt === undefined ? id : `${id}:${String(changedAt)}`
