import { type SignalLevel } from '@bantayog/shared-ui/sky'
import { useState } from 'react'
import {
  isEmergencyAlert,
  leadingAlert,
  nearbyAlert,
  noAllClear,
  titleElsewhere,
  townsOf,
} from '../components/HomeTab/town-status.js'
import { signalOf } from '../lib/wind-signal.js'
import { useAlerts } from './useAlerts.js'

export interface TownWatch {
  /**
   * `signal`: a wind signal is up here, in an alert not marked as an emergency.
   * `unsaid`: an order to leave ran out of time here, and no official has ended it.
   * `unknown`: the alerts are not here yet. Nobody may take that for a quiet day.
   */
  level: 'emergency' | 'signal' | 'nearby' | 'unsaid' | 'unknown' | 'calm'
  /** What the alert says, here or in the nearby town. */
  title?: string
  /** The nearby towns it is for. */
  place?: string
  /** The PAGASA wind signal in effect here. Never the next town's. */
  signal?: SignalLevel
}

/** What officials say about this town, or else about towns nearby. */
export function useTownWatch(townId: string | undefined): TownWatch {
  const { alerts, loading, error, checkedAt } = useAlerts()
  // A minute-old clock is fine here: alerts end on the hour, not the second.
  const [now] = useState(() => Date.now())
  const alert = leadingAlert({ alerts, now, townId })
  const signal = alert ? signalOf(alert) : null
  if (alert && signal) {
    return { level: isEmergencyAlert(alert) ? 'emergency' : 'signal', title: alert.title, signal }
  }
  if (alert && isEmergencyAlert(alert)) return { level: 'emergency', title: alert.title }
  const nearby = nearbyAlert({ alerts, now, townId })
  if (nearby) return { level: 'nearby', title: titleElsewhere(nearby), place: townsOf(nearby) }
  const unsaid = noAllClear({ alerts, now, townId })
  if (unsaid) return { level: 'unsaid', title: titleElsewhere(unsaid) }
  const isUnknown = checkedAt === null && (loading || error !== null)
  return { level: isUnknown ? 'unknown' : 'calm' }
}
