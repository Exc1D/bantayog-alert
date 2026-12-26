import { useState } from 'react'
import { isEmergencyAlert, leadingAlert } from '../components/HomeTab/town-status.js'
import { useAlerts } from './useAlerts.js'

/** True while an official emergency alert covers this town. Nothing plays then. */
export function useOfficialEmergency(townId: string | undefined): boolean {
  const { alerts } = useAlerts()
  // A minute-old clock is fine here: alerts end on the hour, not the second.
  const [now] = useState(() => Date.now())
  const alert = leadingAlert({ alerts, now, townId })
  return alert !== undefined && isEmergencyAlert(alert)
}
