import { type SignalLevel } from '@bantayog/shared-ui/sky'
import { ACTIVE_REPORT_STATUSES, type AlertDoc } from '@bantayog/shared-types'
import { signalOf } from '../../lib/wind-signal.js'
import type { PublicIncident } from '../MapTab/types.js'
import { MUNICIPALITY_LABELS } from '../SubmitReportForm/location-constants.js'

const DAY_MS = 24 * 60 * 60 * 1000
const EARLIER_ALERT_MS = 7 * DAY_MS

const ACTIVE_STATUSES: ReadonlySet<string> = new Set([...ACTIVE_REPORT_STATUSES, 'reopened'])

const SEVERITY_ORDER: Record<AlertDoc['severity'], number> = {
  critical: 0,
  high: 1,
  medium: 2,
  low: 3,
  info: 4,
}

export function isActiveIncident(incident: PublicIncident): boolean {
  return ACTIVE_STATUSES.has(incident.status)
}

export interface TownStatusInput {
  alerts: AlertDoc[]
  alertsError: unknown
  alertsLoading: boolean
  incidents: PublicIncident[]
  /** False when the list was cut short, so "none in this town" proves nothing. */
  incidentsComplete: boolean
  incidentsError: unknown
  incidentsLoading: boolean
  now: number
  townId: string | undefined
  /** The whole province at once, as the Map can show. */
  isEveryTown?: boolean
}

export type TownStatus =
  | { kind: 'choose' }
  | { kind: 'checking' }
  | { kind: 'unknown' }
  /** `alertElsewhere`: calm here, but another town has an official emergency. */
  | {
      kind: 'quiet'
      alertElsewhere: AlertDoc | null
      /** People may still be away from home, so this is no carefree day. */
      noAllClear: AlertDoc | null
    }
  | {
      kind: 'active'
      incidents: PublicIncident[]
      isStale: boolean
      alertElsewhere: AlertDoc | null
    }
  /**
   * `signal`: the PAGASA wind signal this alert names, if it names one. `others` hold here
   * too: the one that leads may be for another barangay than theirs.
   */
  | {
      kind: 'alert'
      alert: AlertDoc
      others: AlertDoc[]
      isEmergency: boolean
      signal: SignalLevel | null
    }

/** Alerts are never taken down, so one without an end time stops leading after a day. */
export function isCurrentAlert(alert: AlertDoc, now: number): boolean {
  if (alert.overNote !== undefined) return false
  return now < (alert.endsAt ?? alert.publishedAt + DAY_MS)
}

export function coversTown(alert: AlertDoc, townId: string | undefined): boolean {
  return !townId || !alert.municipalityIds || alert.municipalityIds.includes(townId)
}

export function isEmergencyAlert(alert: AlertDoc): boolean {
  return alert.severity === 'critical' || alert.severity === 'high'
}

/** "No classes" is not a danger, and must not look like one. */
export const isOnlyNews = ({ severity }: AlertDoc): boolean =>
  severity === 'info' || severity === 'low'

/** People have to leave their home, early or at once. */
export const isEvacuation = ({ kind }: AlertDoc): boolean =>
  kind === 'evacuation_order' || kind === 'preemptive_evacuation'

/** The alerts people have to run from, not only hide from. */
const HIGH_GROUND = ['tsunami', 'tsunami_warning', 'storm_surge', 'storm_surge_warning']

/** What people have to do now, if anything: the sea comes faster than any other danger. */
export interface WayOut {
  to: 'high_ground' | 'open_place'
  alert: AlertDoc
}

export function wayOut({
  alerts,
  now,
  townId,
}: Pick<TownStatusInput, 'alerts' | 'now' | 'townId'>): WayOut | null {
  const urgent = alerts
    .filter((one) => isEmergencyAlert(one) && isCurrentAlert(one, now) && coversTown(one, townId))
    .sort(byUrgency)
  const sea = urgent.find(({ kind = '' }) => HIGH_GROUND.includes(kind))
  if (sea) return { to: 'high_ground', alert: sea }
  const order = urgent.find(isEvacuation)
  return order ? { to: 'open_place', alert: order } : null
}

const endOf = ({ endsAt, publishedAt }: AlertDoc): number => endsAt ?? publishedAt + DAY_MS

/**
 * An order to leave whose time ran out, while no official said that it is over. A clock is no
 * all-clear: the newest one of the past week, unless a later order was ended by an official.
 */
export function noAllClear({
  alerts,
  now,
  townId,
}: Pick<TownStatusInput, 'alerts' | 'now' | 'townId'>): AlertDoc | null {
  const orders = alerts.filter(
    (one) => (isEvacuation(one) || HIGH_GROUND.includes(one.kind ?? '')) && coversTown(one, townId),
  )
  const clearedAt = Math.max(
    0,
    ...orders.filter(({ overNote }) => overNote !== undefined).map(endOf),
  )
  const ranOut = (one: AlertDoc) => one.overNote === undefined && !isCurrentAlert(one, now)
  return (
    orders
      .filter((one) => ranOut(one) && endOf(one) > clearedAt && now - endOf(one) < EARLIER_ALERT_MS)
      .sort((a, b) => b.publishedAt - a.publishedAt)[0] ?? null
  )
}

/**
 * Why nobody may read "You can go home" in `alert`, looking at every town that it was for: people
 * from there may be staying with family here. `isCurrent`: in effect, not only never ended.
 */
export function stillHolds(
  alert: AlertDoc,
  { alerts, now, townId }: Pick<TownStatusInput, 'alerts' | 'now' | 'townId'>,
): { alert: AlertDoc; isCurrent: boolean } | null {
  const towns = alert.municipalityIds ?? Object.keys(MUNICIPALITY_LABELS)
  const homeFirst = townId && towns.includes(townId) ? [townId, ...towns] : towns
  for (const town of homeFirst) {
    const out = wayOut({ alerts, now, townId: town })
    if (out) return { alert: out.alert, isCurrent: true }
  }
  for (const town of homeFirst) {
    const unsaid = noAllClear({ alerts, now, townId: town })
    if (unsaid) return { alert: unsaid, isCurrent: false }
  }
  return null
}

/** "Basud", or "Basud, Labo". Nothing when it is for everybody. */
export const townsOf = ({ municipalityIds = [] }: AlertDoc): string =>
  municipalityIds.map((id) => MUNICIPALITY_LABELS[id] ?? id).join(', ')

/** An order to leave is for the people it was given to. Everybody else only reads about it. */
export const titleElsewhere = (alert: AlertDoc): string =>
  isEvacuation(alert) ? (alert.title.split('. ')[0] ?? alert.title) : alert.title

/** Most serious first, then newest. */
export function byUrgency(a: AlertDoc, b: AlertDoc): number {
  return SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] || b.publishedAt - a.publishedAt
}

export function leadingAlert({
  alerts,
  now,
  townId,
}: Pick<TownStatusInput, 'alerts' | 'now' | 'townId'>): AlertDoc | undefined {
  // An order to leave comes before anything that is only said about the storm.
  const out = wayOut({ alerts, now, townId })
  if (out) return out.alert
  return alerts
    .filter((alert) => isCurrentAlert(alert, now) && coversTown(alert, townId))
    .sort(byUrgency)[0]
}

/**
 * What may cover the screen: an emergency here that they have not read, an order to leave
 * before anything else. Once it is closed the next one comes. The bell has the rest.
 */
export function interruptingAlert(
  input: Pick<TownStatusInput, 'alerts' | 'now' | 'townId'>,
  isUnread: (alert: AlertDoc) => boolean,
): AlertDoc | undefined {
  const alerts = input.alerts.filter((one) => isEmergencyAlert(one) && isUnread(one))
  return leadingAlert({ ...input, alerts })
}

/** An official emergency for other towns only. Storms do not stop at the town line. */
export function nearbyAlert({
  alerts,
  now,
  townId,
}: Pick<TownStatusInput, 'alerts' | 'now' | 'townId'>): AlertDoc | null {
  return (
    alerts
      .filter(
        (alert) =>
          isEmergencyAlert(alert) && isCurrentAlert(alert, now) && !coversTown(alert, townId),
      )
      .sort(byUrgency)[0] ?? null
  )
}

/** The newest alert for this town from the past week that no longer leads Home. */
export function earlierAlert(
  alerts: AlertDoc[],
  townId: string | undefined,
  now: number,
): AlertDoc | null {
  return (
    alerts
      .filter(
        (alert) =>
          !isCurrentAlert(alert, now) &&
          coversTown(alert, townId) &&
          now - alert.publishedAt < EARLIER_ALERT_MS,
      )
      .sort((a, b) => b.publishedAt - a.publishedAt)[0] ?? null
  )
}

/**
 * What Home may say about the town right now.
 *
 * Order matters. Danger we know about always shows, even if something else
 * failed to load. "Quiet" comes last: only when every source has answered.
 */
export function getTownStatus(input: TownStatusInput): TownStatus {
  const alert = leadingAlert(input)
  if (alert) {
    return {
      kind: 'alert',
      alert,
      others: input.alerts
        .filter(
          (one) =>
            one.id !== alert.id && isCurrentAlert(one, input.now) && coversTown(one, input.townId),
        )
        .sort(byUrgency),
      isEmergency: isEmergencyAlert(alert),
      signal: signalOf(alert),
    }
  }
  if (!input.townId && !input.isEveryTown) return { kind: 'choose' }

  const alertElsewhere = nearbyAlert(input)
  const active = input.incidents
    .filter(isActiveIncident)
    .sort((a, b) => b.submittedAt - a.submittedAt)
  if (active.length > 0) {
    return {
      kind: 'active',
      incidents: active,
      isStale: Boolean(input.incidentsError),
      alertElsewhere,
    }
  }

  if (input.alertsLoading || input.incidentsLoading) return { kind: 'checking' }
  if (input.alertsError || input.incidentsError || !input.incidentsComplete) {
    return { kind: 'unknown' }
  }
  return { kind: 'quiet', alertElsewhere, noAllClear: noAllClear(input) }
}

/** Something is going on that could hurt people, whether or not an alert is out. */
export function hasSeriousTrouble(status: TownStatus): boolean {
  if (status.kind === 'alert') return true
  return status.kind === 'active' && status.incidents.some(({ severity }) => severity === 'high')
}
