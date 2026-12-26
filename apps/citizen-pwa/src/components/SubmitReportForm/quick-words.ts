import type { MessageKey } from '../../utils/translations.js'
import type { ReportType } from '../HazardTile.js'

/** What people most often need to say, so a report can be sent without typing. */
export const QUICK_WORDS: Record<ReportType, readonly MessageKey[]> = {
  flood: ['say.flood.knee', 'say.flood.waist', 'say.flood.roof', 'say.flood.rising'],
  fire: ['say.fire.house', 'say.fire.grass', 'say.fire.spreading', 'say.fire.smoke'],
  accident: ['say.accident.crash', 'say.accident.pedestrian', 'say.accident.blocked'],
  typhoon: ['say.typhoon.roof', 'say.typhoon.tree', 'say.typhoon.wires'],
  landslide: ['say.landslide.road', 'say.landslide.house', 'say.landslide.moving'],
  structural: ['say.structural.cracks', 'say.structural.leaning', 'say.structural.collapsed'],
  public_disturbance: ['say.disturbance.fight', 'say.disturbance.crowd', 'say.disturbance.threat'],
  other: ['say.other.power', 'say.other.water', 'say.other.road'],
}

/** "Knee-deep water. Water is rising fast. Near the bridge." */
export function joinWords(phrases: readonly string[], typed: string): string {
  return [...phrases.map((phrase) => `${phrase}.`), typed.trim()].filter(Boolean).join(' ')
}
