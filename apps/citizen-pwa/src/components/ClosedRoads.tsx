import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { Ban, ChevronRight, Truck, type LucideIcon } from 'lucide-react'
import {
  closedRoadsOf,
  isOldRoadWord,
  type ClosedRoad,
  type RoadState,
} from '@bantayog/shared-validators'
import { useLanguage } from '../hooks/useLanguage.js'
import { useNow } from '../hooks/useNow.js'
import { useTownRecord } from '../hooks/useTownRecord.js'
import { whenSaid } from '../lib/when-said.js'
import { MUNICIPALITY_LABELS } from './SubmitReportForm/location-constants.js'

/** The same sign on the map, on its card and in every list. */
export const ROAD_LOOK: Record<RoadState, { icon: LucideIcon; colorToken: string }> = {
  closed: { icon: Ban, colorToken: '#B3261E' },
  trucks: { icon: Truck, colorToken: '#8A4B00' },
}

/** Kept on the phone too, for when the internet is gone. */
export function useClosedRoads(townId: string | undefined): ClosedRoad[] {
  const town = useTownRecord(townId === '' ? undefined : townId)
  const now = useNow()
  // What may be open again comes last.
  return useMemo(() => {
    const isOld = (road: ClosedRoad) => Number(isOldRoadWord(road, now))
    return closedRoadsOf(town).sort((a, b) => isOld(a) - isOld(b))
  }, [town, now])
}

/** No day to laugh: somebody may drive into the water. An old mark may be over. */
export function useIsRoadShut(townId: string | undefined): boolean {
  const roads = useClosedRoads(townId)
  const now = useNow()
  return roads.some((road) => !isOldRoadWord(road, now))
}

/** What we know, and no more: after half a day it only was closed. */
export function useRoadWords(): (road: ClosedRoad) => string {
  const { t } = useLanguage()
  const now = useNow()
  return (road) =>
    isOldRoadWord(road, now)
      ? t('roads.was', { when: whenSaid(road.updatedAt) })
      : t(road.state === 'trucks' ? 'roads.trucks' : 'roads.closed')
}

const TITLE_ID = 'roads-title'

/** Under "Go there": the way may lead over a closed bridge, and the list is further down. */
export function LookAtRoads({ townId }: { townId: string | undefined }) {
  const { t } = useLanguage()
  const count = useClosedRoads(townId).length
  if (count === 0) return null
  return (
    <a
      href={`#${TITLE_ID}`}
      onClick={(event) => {
        // The address bar belongs to the router.
        event.preventDefault()
        document.getElementById(TITLE_ID)?.scrollIntoView({ block: 'start' })
      }}
      className="mt-2 flex min-h-11 items-center gap-2 text-base font-bold leading-snug text-surface-900"
    >
      <Ban size={20} aria-hidden="true" className="shrink-0 text-danger-600" />
      <span>
        {t(count === 1 ? 'roads.countOne' : 'roads.countMany', { count })}. {t('roads.look')}
      </span>
    </a>
  )
}

/** Not there at all when none is marked: that does not mean that every road is open. */
export function ClosedRoads({ townId }: { townId: string | undefined }) {
  const { t } = useLanguage()
  const roads = useClosedRoads(townId)
  const words = useRoadWords()
  const now = useNow()
  const town = MUNICIPALITY_LABELS[townId ?? ''] ?? ''
  if (roads.length === 0) return null
  return (
    <section aria-labelledby={TITLE_ID}>
      <h2
        id={TITLE_ID}
        className="m-0 scroll-mt-4 font-display text-[1.375rem] font-extrabold leading-tight text-surface-900 text-balance"
      >
        {t('roads.title', { town })}
      </h2>
      <ul className="m-0 mt-1 list-none divide-y divide-surface-200 p-0">
        {roads.map((road) => {
          const { icon: Icon, colorToken } = ROAD_LOOK[road.state]
          return (
            <li key={road.id}>
              <Link
                to={`/map?municipality=${encodeURIComponent(town)}&pin=${encodeURIComponent(road.id)}`}
                className="flex min-h-16 items-center gap-3 py-2 text-surface-900 no-underline"
              >
                <span
                  className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full large:hidden ${isOldRoadWord(road, now) ? 'border-[3px] border-dashed bg-white' : 'text-white'}`}
                  style={
                    isOldRoadWord(road, now)
                      ? { borderColor: colorToken, color: colorToken }
                      : { backgroundColor: colorToken }
                  }
                >
                  <Icon size={26} aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-base font-bold leading-tight">{road.name}</span>
                  <span className="block text-[0.9375rem] font-semibold leading-snug">
                    {words(road)}
                  </span>
                  {road.note ? (
                    <span className="block text-sm leading-snug text-surface-700">{road.note}</span>
                  ) : null}
                </span>
                <ChevronRight size={18} aria-hidden="true" className="shrink-0 text-surface-500" />
              </Link>
            </li>
          )
        })}
      </ul>
      <p className="m-0 mt-1 text-sm leading-snug text-surface-700">{t('roads.others')}</p>
    </section>
  )
}
