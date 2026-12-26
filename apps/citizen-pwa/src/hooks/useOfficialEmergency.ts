import { useState } from 'react'
import { isEmergencyAlert, leadingAlert, nearbyAlert } from '../components/HomeTab/town-status.js'
import { useAlerts } from './useAlerts.js'

/** An official emergency for this town, for towns nearby, or neither. */
export function useTownWatch(townId: string | undefined): 'emergency' | 'nearby' | 'calm' {
  const { alerts } = useAlerts()
  // A minute-old clock is fine here: alerts end on the hour, not the second.
  const [now] = useState(() => Date.now())
  const alert = leadingAlert({ alerts, now, townId })
  if (alert && isEmergencyAlert(alert)) return 'emergency'
  return nearbyAlert({ alerts, now, townId }) ? 'nearby' : 'calm'
}

/** True while an official emergency alert covers this town. Nothing plays then. */
export function useOfficialEmergency(townId: string | undefined): boolean {
  return useTownWatch(townId) === 'emergency'
}
