import {
  closedRoadsOf,
  isOldRoadWord,
  roadsNearWay,
  type ClosedRoad,
} from '@bantayog/shared-validators'
import { PRACTICE_JOB, type Job } from '../data/job'
import { t } from '../lib/language'
import { ago } from '../lib/words'
import { useMyPlace } from './useMyPlace'
import { useTownRecord } from './useTownRecord'

const read = ({ roads = null }: Record<string, unknown>) => ({ roads })

/** The roads that the office of this town has closed. */
export const useClosedRoads = (townId: string | undefined): ClosedRoad[] =>
  closedRoadsOf(useTownRecord('roads', townId, read) ?? undefined)

/** "Bagasbas bridge is closed". After half a day it only was. */
export function roadWords(road: ClosedRoad, now: number): string {
  const { name, state, updatedAt } = road
  if (isOldRoadWord(road, now)) {
    return t('{name} was closed {ago}. Ask the office.', { name, ago: ago(updatedAt, now) })
  }
  return t(state === 'trucks' ? '{name}: only trucks get through' : '{name} is closed', { name })
}

/** Near the straight way from here to the job, or near the job while this phone does not know where it is. */
export function useRoadsOnTheWay({ townId, location, stage, id }: Job): ClosedRoad[] {
  const roads = useClosedRoads(id === PRACTICE_JOB ? undefined : townId)
  const here = useMyPlace()
  if (!location || stage === 'at_scene') return []
  return roadsNearWay(roads, here ?? location, location)
}
