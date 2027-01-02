import { isOldRoadWord, type ClosedRoad, type RoadState } from '@bantayog/shared-validators'
import { ago } from './words'

export const ROAD_STATE: Record<RoadState, string> = {
  closed: 'Closed',
  trucks: 'Only trucks get through',
}

/** "Bagasbas bridge (only trucks)": a fire truck may get through, and an old mark may be wrong. */
export function roadOnWay(road: ClosedRoad, now: number): string {
  const { name, state, updatedAt } = road
  const said = state === 'trucks' ? 'only trucks' : 'closed'
  return `${name} (${isOldRoadWord(road, now) ? `${said} ${ago(updatedAt, now)}, ask` : said})`
}

/** "Bagasbas bridge: Closed. Fallen tree". Old words are told as old. */
export function roadWords(road: ClosedRoad, now: number): string {
  const { name, state, note, updatedAt } = road
  const said = isOldRoadWord(road, now)
    ? `${ROAD_STATE[state]} ${ago(updatedAt, now)}, nobody said since`
    : ROAD_STATE[state]
  return [`${name}: ${said}`, note].filter(Boolean).join('. ')
}
