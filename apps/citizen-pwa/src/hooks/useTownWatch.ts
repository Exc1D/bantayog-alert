import { useState } from 'react'
import { isEmergencyAlert, leadingAlert, nearbyAlert } from '../components/HomeTab/town-status.js'
import { useAlerts } from './useAlerts.js'

export interface TownWatch {
  level: 'emergency' | 'nearby' | 'calm'
  /** What the alert in a nearby town says. */
  nearbyTitle?: string
}

/** An official emergency for this town, for towns nearby, or neither. */
export function useTownWatch(townId: string | undefined): TownWatch {
  const { alerts } = useAlerts()
  // A minute-old clock is fine here: alerts end on the hour, not the second.
  const [now] = useState(() => Date.now())
  const alert = leadingAlert({ alerts, now, townId })
  if (alert && isEmergencyAlert(alert)) return { level: 'emergency' }
  const nearby = nearbyAlert({ alerts, now, townId })
  return nearby ? { level: 'nearby', nearbyTitle: nearby.title } : { level: 'calm' }
}
