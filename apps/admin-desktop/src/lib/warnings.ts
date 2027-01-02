import {
  warningDetails,
  warningHeadline,
  warningLines,
  warningName,
  type WarningDetails,
} from '@bantayog/shared-validators'
import { toMillis } from './incidents'
import { TOWNS, townName } from './scope'

/** A warning as an office sent it. */
export interface Warning {
  id: string
  hazard: string
  message: string
  townIds: string[]
  /** Besides the message: barangays, road, start, end, for whom. */
  details: WarningDetails
  sentAt: number
  endsAt: number
  /** Changes with every change, so that nobody writes over somebody else's. */
  version: number
  /** Somebody said that it is over. */
  wasEnded: boolean
  shown: boolean
}

const words = (value: unknown) => (typeof value === 'string' ? value : '')

export function toWarning(id: string, data: Record<string, unknown>): Warning {
  const towns = data.affectedMunicipalityIds
  const sentAt = toMillis(data.publishedAt ?? data.declaredAt)
  return {
    id,
    hazard: words(data.hazardType),
    message: words(data.message),
    townIds: Array.isArray(towns) ? towns.map(words) : [],
    details: warningDetails(data),
    sentAt,
    endsAt: toMillis(data.effectiveUntil),
    version: toMillis(data.updatedAt ?? sentAt),
    wasEnded: typeof data.endedAt === 'number',
    shown: data.visibility === 'public',
  }
}

/** Word for word the title on every phone. */
export const headlineOf = (hazard: string, details: WarningDetails) =>
  warningHeadline(warningName(hazard, 'en'), details, 'en')

/** Word for word what stands under the title on every phone. */
export function factsOf(details: WarningDetails): string[] {
  const { where, when, who } = warningLines(details, 'en')
  return [where, when, who].filter((one) => one !== undefined)
}

export const townsLine = (townIds: string[]) =>
  townIds.length === TOWNS.length ? 'Whole province' : townIds.map(townName).join(', ')
