import { type SignalLevel } from '@bantayog/shared-ui/sky'
import { ACTIVE_REPORT_STATUSES, type AlertDoc } from '@bantayog/shared-types'
import { signalOf } from '../../lib/wind-signal.js'
import type { PublicIncident } from '../MapTab/types.js'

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
  | { kind: 'quiet'; alertElsewhere: AlertDoc | null }
  | {
      kind: 'active'
      incidents: PublicIncident[]
      isStale: boolean
      alertElsewhere: AlertDoc | null
    }
  /** `signal`: the PAGASA wind signal this alert names, if it names one. */
  | { kind: 'alert'; alert: AlertDoc; isEmergency: boolean; signal: SignalLevel | null }

/** Alerts are never taken down, so one without an end time stops leading after a day. */
export function isCurrentAlert(alert: AlertDoc, now: number): boolean {
  if (alert.overNote !== undefined) return false
  return now < (alert.endsAt ?? alert.publishedAt + DAY_MS)
}

function coversTown(alert: AlertDoc, townId: string | undefined): boolean {
  return !townId || !alert.municipalityIds || alert.municipalityIds.includes(townId)
}

export function isEmergencyAlert(alert: AlertDoc): boolean {
  return alert.severity === 'critical' || alert.severity === 'high'
}

/** People have to leave their home, early or at once. */
export const isEvacuation = ({ kind }: AlertDoc): boolean =>
  kind === 'evacuation_order' || kind === 'preemptive_evacuation'

/** Most serious first, then newest. */
export function byUrgency(a: AlertDoc, b: AlertDoc): number {
  return SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] || b.publishedAt - a.publishedAt
}

export function leadingAlert({
  alerts,
  now,
  townId,
}: Pick<TownStatusInput, 'alerts' | 'now' | 'townId'>): AlertDoc | undefined {
  return alerts
    .filter((alert) => isCurrentAlert(alert, now) && coversTown(alert, townId))
    .sort(byUrgency)[0]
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
  return { kind: 'quiet', alertElsewhere }
}

/** Something is going on that could hurt people, whether or not an alert is out. */
export function hasSeriousTrouble(status: TownStatus): boolean {
  if (status.kind === 'alert') return true
  return status.kind === 'active' && status.incidents.some(({ severity }) => severity === 'high')
}
