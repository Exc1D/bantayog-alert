import { relativeTimeKey } from '../../lib/time-ago.js'
import type { useLanguage } from '../../hooks/useLanguage.js'
import { getHazardTypePresentation } from '../../utils/status-registry.js'
import type { BantayMood } from './Bantay.js'
import type { TownStatus } from './town-status.js'

/** Nothing known to be wrong anywhere: only then may Bantay play. */
export function isCalmStatus(status: TownStatus): boolean {
  return status.kind === 'choose' || (status.kind === 'quiet' && !status.alertElsewhere)
}

export function moodFor(status: TownStatus): BantayMood {
  if (status.kind === 'alert' && status.isEmergency) return 'alarm'
  if (status.kind === 'unknown') return 'lost'
  return isCalmStatus(status) ? 'happy' : 'alert'
}

interface Message {
  title: string
  body?: string
}

type Translate = ReturnType<typeof useLanguage>['t']

function activeMessage(
  { incidents, isStale }: Extract<TownStatus, { kind: 'active' }>,
  place: string,
  now: number,
  t: Translate,
): Message {
  const count = incidents.length
  const title = t(count === 1 ? 'home.now.activeOne' : 'home.now.activeMany', { count, place })
  const newest = incidents[0]
  if (!newest) return { title }
  if (isStale) return { title, body: t('home.now.stale') }
  const hazard = t(getHazardTypePresentation(newest.reportType).labelKey)
  const ago = relativeTimeKey(newest.submittedAt, now)
  return {
    title,
    body: t('home.now.latest', { hazard, time: t(ago.key, { count: ago.count }) }),
  }
}

const CLOCK = new Intl.DateTimeFormat('en-PH', { hour: 'numeric', minute: '2-digit' })

/** What Bantay says about a town, the same on Home and on the Map. */
export function statusMessage(
  status: TownStatus,
  { place, now, checkedAt }: { place: string; now: number; checkedAt: number | null },
  t: Translate,
): Message {
  switch (status.kind) {
    case 'alert':
      return { title: status.alert.title, body: status.alert.body }
    case 'choose':
      return { title: t('home.now.chooseTitle'), body: t('home.now.chooseBody') }
    case 'checking':
      return { title: t('home.now.checking', { place }) }
    case 'unknown':
      return { title: t('home.now.unknownTitle', { place }), body: t('home.now.unknownBody') }
    case 'quiet':
      return {
        title: t('home.now.quietTitle', { place }),
        body: t('home.now.quietBody', { time: CLOCK.format(checkedAt ?? now) }),
      }
    case 'active':
      return activeMessage(status, place, now, t)
  }
}
