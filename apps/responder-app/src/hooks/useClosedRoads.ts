import { useMemo } from 'react'
import {
  CAMARINES_NORTE_MUNICIPALITIES,
  closedRoadsOf,
  isOldRoadWord,
  roadsNearWay,
  type ClosedRoad,
} from '@bantayog/shared-validators'
import { PRACTICE_JOB, type Job, type JobNow } from '../data/job'
import { t } from '../lib/language'
import { ago } from '../lib/words'
import { useMyPlace } from './useMyPlace'
import { useTownRecords } from './useTownRecord'

export type RoadInTown = ClosedRoad & { townId: string }

export const EVERY_TOWN = CAMARINES_NORTE_MUNICIPALITIES.map(({ id }) => id).join(',')
const read = ({ roads = null }: Record<string, unknown>) => ({ roads })

/** The roads that the offices of these towns have closed, the newest word first. */
export function useClosedRoads(townIds: string): RoadInTown[] {
  const towns = useTownRecords('roads', townIds, read)
  return useMemo(
    () =>
      towns
        .flatMap(({ townId, record }) => closedRoadsOf(record).map((road) => ({ ...road, townId })))
        .sort((a, b) => b.updatedAt - a.updatedAt),
    [towns],
  )
}

/** "Bagasbas bridge is closed". After half a day it only was. */
export function roadWords(road: ClosedRoad, now: number): string {
  const { name, state, updatedAt } = road
  if (isOldRoadWord(road, now)) {
    return t('{name} was closed {ago}. Ask the office.', { name, ago: ago(updatedAt, now) })
  }
  return t(state === 'trucks' ? '{name}: only trucks get through' : '{name} is closed', { name })
}

/** With why, and until when. */
export function roadWithNote(road: ClosedRoad, now: number): string {
  const words = roadWords(road, now)
  return road.note ? `${words.replace(/\.$/, '')}. ${road.note}` : words
}

/** By their own word, which the office may not have yet. */
const isThere = (job: Job | JobNow) => ('now' in job ? job.now : job.stage) === 'at_scene'

/**
 * Near the straight way from here to the job, or near the job while this phone does not
 * know where it is. In every town: a team from Daet drives through two others to Labo.
 */
export function useRoadsOnTheWay(job: Job | JobNow | undefined): RoadInTown[] {
  const isReal = job !== undefined && job.id !== PRACTICE_JOB && !isThere(job)
  const roads = useClosedRoads(isReal ? EVERY_TOWN : '')
  const here = useMyPlace()
  const to = job?.location
  return useMemo(() => (to ? roadsNearWay(roads, here ?? to, to) : []), [roads, here, to])
}
