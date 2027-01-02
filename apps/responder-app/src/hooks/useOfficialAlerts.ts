import { collection, limit, orderBy, query, where } from 'firebase/firestore'
import {
  byWarningDanger,
  isEmergencyWarning,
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

/**
 * The most dangerous first: "No classes" must not cover an order to leave whose time is up.
 * Then what still runs, then the newest.
 */
export const byDanger = (now: number) => (a: OfficialAlertItem, b: OfficialAlertItem) =>
  byWarningDanger(a.hazardType, b.hazardType) ||
  Number(isOver(a, now)) - Number(isOver(b, now)) ||
  b.publishedAtMillis - a.publishedAtMillis

const DAY_MS = 86_400_000
/** As long as on the phones of citizens. An office can forget to end one. */
const EMERGENCY_STAYS_MS = 7 * DAY_MS

/** Until the office says that it is over. A clock cannot know that, so its end time is not the end. */
export const mayStillHold = (
  { overNote, endsAtMillis = Infinity, hazardType }: OfficialAlertItem,
  now: number,
) =>
  overNote === undefined &&
  now < endsAtMillis + (isEmergencyWarning(hazardType) ? EMERGENCY_STAYS_MS : DAY_MS)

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

/** Twelve towns send them. By count alone, an order to leave falls off under newer news. */
const LOOK_BACK_MS = 30 * DAY_MS
/** Nothing comes near this in a month. If it does, the page says that older ones are missing. */
export const MOST_WARNINGS = 200

const toQuery = () =>
  query(
    collection(db, 'alerts'),
    where('visibility', '==', 'public'),
    where('publishedAt', '>=', Date.now() - LOOK_BACK_MS),
    orderBy('publishedAt', 'desc'),
    limit(MOST_WARNINGS),
  )

export function useOfficialAlerts() {
  const { items: alerts, ...rest } = useLiveList('warnings', toQuery, mapOfficialAlert)
  return { alerts, ...rest }
}
