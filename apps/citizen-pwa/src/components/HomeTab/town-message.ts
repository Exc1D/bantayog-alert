import { relativeTimeKey } from '../../lib/time-ago.js'
import type { useLanguage } from '../../hooks/useLanguage.js'
import { getHazardTypePresentation } from '../../utils/status-registry.js'
import type { BantayMood } from '@bantayog/shared-ui/bantay'
import type { TownStatus } from './town-status.js'

/** Nothing known to be wrong anywhere: only then may Bantay play. */
export function isCalmStatus(status: TownStatus): boolean {
  return (
    status.kind === 'choose' ||
    (status.kind === 'quiet' && !status.alertElsewhere && !status.noAllClear)
  )
}

function moodFor(status: TownStatus): BantayMood {
  if (status.kind === 'alert' && status.isEmergency) return 'alarm'
  if (status.kind === 'unknown') return 'lost'
  return isCalmStatus(status) ? 'happy' : 'alert'
}

/** He does not laugh above a closed bridge. */
export function moodWith(isRoadShut: boolean, status: TownStatus): BantayMood {
  const mood = moodFor(status)
  return isRoadShut && mood === 'happy' ? 'alert' : mood
}

interface Message {
  title: string
  body?: string
  /** An empty list only says that nobody has reported. */
  warning?: string
}

type Translate = ReturnType<typeof useLanguage>['t']

type Active = Extract<TownStatus, { kind: 'active' }>

/** "Flood and Landslide in Daet": the news itself, not how many reports there are. */
function activeTitle({ incidents }: Active, place: string, t: Translate): string {
  const types = [...new Set(incidents.map(({ reportType }) => reportType))].filter(
    (type) => type !== 'other',
  )
  const count = incidents.length
  if (types.length === 0) {
    return t(count === 1 ? 'home.now.activeOne' : 'home.now.activeMany', { count, place })
  }
  const named = types
    .slice(0, 2)
    .map((type) => t(getHazardTypePresentation(type).labelKey))
    .join(', ')
  const others = types.length - 2
  const hazards = others > 0 ? t('home.now.andMore', { hazards: named, count: others }) : named
  return t('home.now.named', { hazards, place })
}

function activeMessage(status: Active, place: string, now: number, t: Translate): Message {
  const { incidents, isStale } = status
  const title = activeTitle(status, place, t)
  const newest = incidents[0]
  if (!newest) return { title }
  if (isStale) return { title, body: t('home.now.stale') }
  const ago = relativeTimeKey(newest.submittedAt, now)
  const count = incidents.length
  return {
    title,
    body: t(count === 1 ? 'home.now.latestOne' : 'home.now.latestMany', {
      count,
      time: t(ago.key, { count: ago.count }),
    }),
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
        warning: t('home.now.noDanger'),
      }
    case 'active':
      return activeMessage(status, place, now, t)
  }
}
