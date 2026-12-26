import { useState } from 'react'
import { isEmergencyAlert, leadingAlert, nearbyAlert } from '../components/HomeTab/town-status.js'
import { useAlerts } from './useAlerts.js'

export interface TownWatch {
  level: 'emergency' | 'nearby' | 'calm'
  /** What the alert says, here or in the nearby town. */
  title?: string
}

/** An official emergency for this town, for towns nearby, or neither. */
export function useTownWatch(townId: string | undefined): TownWatch {
  const { alerts } = useAlerts()
  // A minute-old clock is fine here: alerts end on the hour, not the second.
  const [now] = useState(() => Date.now())
  const alert = leadingAlert({ alerts, now, townId })
  if (alert && isEmergencyAlert(alert)) return { level: 'emergency', title: alert.title }
  const nearby = nearbyAlert({ alerts, now, townId })
  return nearby ? { level: 'nearby', title: nearby.title } : { level: 'calm' }
}
