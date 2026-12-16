import type { ReportType } from '@bantayog/shared-types'
import type { MessageKey } from '../utils/translations.js'

/**
 * What a citizen can do while help is on the way, by hazard. Shown on the
 * tracking screen until the report is resolved.
 *
 * DRAFT: written from standard public-safety advice (NDRRMC, PAGASA, Red
 * Cross). The MDRRMO must review and sign off this wording before the pilot.
 * Keep every list short (at most 4 lines): it is read by frightened people
 * on small screens. The text lives in utils/translations.ts, in English and
 * Filipino; the Filipino is a draft too and needs the same sign-off.
 */
export const LIFE_THREAT_LINE: MessageKey = 'wait.lifeThreat'

export const WHILE_YOU_WAIT: Record<ReportType, readonly MessageKey[]> = {
  flood: ['wait.flood.1', 'wait.flood.2', 'wait.flood.3', 'wait.flood.4'],
  storm_surge: ['wait.storm_surge.1', 'wait.storm_surge.2', 'wait.storm_surge.3'],
  typhoon: ['wait.typhoon.1', 'wait.typhoon.2', 'wait.typhoon.3'],
  landslide: ['wait.landslide.1', 'wait.landslide.2', 'wait.landslide.3'],
  fire: ['wait.fire.1', 'wait.fire.2', 'wait.fire.3'],
  earthquake: ['wait.earthquake.1', 'wait.earthquake.2', 'wait.earthquake.3'],
  medical: ['wait.medical.1', 'wait.medical.2', 'wait.medical.3'],
  accident: ['wait.accident.1', 'wait.accident.2', 'wait.accident.3'],
  structural: ['wait.structural.1', 'wait.structural.2'],
  security: ['wait.security.1', 'wait.security.2'],
  other: ['wait.other.1', 'wait.other.2'],
}
