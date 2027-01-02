import { collection, limit, orderBy, query, where } from 'firebase/firestore'
import {
  byWarningDanger,
  warningDetails,
  warningHeadline,
  warningLines,
  warningName,
  type WarningDetails,
} from '@bantayog/shared-validators'
import { db } from '../app/firebase'
import { useLiveList } from '../lib/live-list'
import { currentLanguage } from '../lib/language'
import { toMillis } from '../lib/to-millis'

export interface OfficialAlertItem {
  id: string
  message: string
  hazardType: string
  affectedMunicipalityIds: string[]
  declaredAtMillis: number
  publishedAtMillis: number
  declaredBy: string
  /** What to do now that the office said it is over. Empty when it said nothing more. */
  overNote?: string
  /** When it stops by itself. */
  endsAtMillis?: number
  /** Saved on the phone by an older version, it has none. */
  details?: WarningDetails
}

/** For everybody, or for this town. */
export const isFor = (alert: OfficialAlertItem, townId: string | undefined) =>
  alert.affectedMunicipalityIds.length === 0 ||
  (townId !== undefined && alert.affectedMunicipalityIds.includes(townId))

/** The most dangerous first, then the newest, as citizens see them. */
export const byDanger = (a: OfficialAlertItem, b: OfficialAlertItem) =>
  byWarningDanger(a.hazardType, b.hazardType) || b.publishedAtMillis - a.publishedAtMillis

/** What it is, and for which barangays when it is not for the whole town. */
export const headlineOf = ({ hazardType, details }: OfficialAlertItem) =>
  warningHeadline(
    warningName(hazardType, currentLanguage()),
    details ?? { barangays: [] },
    currentLanguage(),
  )

/** For which barangays or road, until when, for whom. */
export function factsOf({ details, overNote }: OfficialAlertItem): string[] {
  if (!details) return []
  const { where, when, who } = warningLines(details, currentLanguage())
  return [where, overNote === undefined ? when : undefined, who].filter((one) => one !== undefined)
}

/** Said by the office, or only by the clock: with `overNote` it was the office. */
export const isOver = ({ overNote, endsAtMillis }: OfficialAlertItem, now: number) =>
  overNote !== undefined || (endsAtMillis !== undefined && endsAtMillis <= now)

function readStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value.filter((item): item is string => typeof item === 'string')
}

function readString(value: unknown, fallback: string): string {
  return typeof value === 'string' ? value : fallback
}

function mapOfficialAlert(id: string, data: Record<string, unknown>): OfficialAlertItem {
  const endsAtMillis = toMillis(data.effectiveUntil)
  const details = warningDetails(data)
  return {
    id,
    message: readString(data.message, ''),
    hazardType: readString(data.hazardType, 'other'),
    affectedMunicipalityIds: readStringArray(data.affectedMunicipalityIds),
    declaredAtMillis: toMillis(data.declaredAt) ?? 0,
    publishedAtMillis: toMillis(data.publishedAt) ?? 0,
    declaredBy: readString(data.declaredBy, ''),
    ...(data.endedAt !== undefined && { overNote: readString(data.endMessage, '') }),
    ...(endsAtMillis !== undefined && { endsAtMillis }),
    details,
  }
}

const toQuery = () =>
  query(
    collection(db, 'alerts'),
    where('visibility', '==', 'public'),
    orderBy('publishedAt', 'desc'),
    limit(20),
  )

export function useOfficialAlerts() {
  const { items: alerts, ...rest } = useLiveList('warnings', toQuery, mapOfficialAlert)
  return { alerts, ...rest }
}
