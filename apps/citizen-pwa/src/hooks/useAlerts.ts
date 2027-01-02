import { useEffect, useMemo, useState } from 'react'
import { warningHeadline, warningLines, warningName } from '@bantayog/shared-validators'
import { subscribeAlerts, type ReadAlert } from '../services/firebase-web/firestore.js'
import { db, hasFirebaseConfig } from '../services/firebase.js'
import type { AlertDoc } from '@bantayog/shared-types'
import { useHomeBarangay } from './useHomeBarangay.js'
import { useHomeTown } from './useHomeTown.js'
import { useLanguage } from './useLanguage.js'

export function useAlerts(): {
  alerts: AlertDoc[]
  loading: boolean
  error: Error | null
  /** When the server last confirmed this list; null before the first answer. */
  checkedAt: number | null
} {
  const firebaseConfigured = hasFirebaseConfig()
  const { language } = useLanguage()
  const townId = useHomeTown()
  const barangay = useHomeBarangay()
  const [alerts, setAlerts] = useState<ReadAlert[]>([])
  const [loading, setLoading] = useState(firebaseConfigured)
  const [error, setError] = useState<Error | null>(null)
  const [checkedAt, setCheckedAt] = useState<number | null>(null)

  useEffect(() => {
    if (!firebaseConfigured) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setLoading(false)
      return
    }

    const unsubscribe = subscribeAlerts(
      db(),
      (docs) => {
        setAlerts(docs)
        setCheckedAt(Date.now())
        setError(null)
        setLoading(false)
      },
      (err) => {
        // The screen shows a generic, translated message; keep the cause here.
        console.error('[useAlerts] alert subscription failed:', err)
        setError(err)
        setLoading(false)
      },
    )

    return unsubscribe
  }, [firebaseConfigured])

  const named = useMemo(
    () =>
      alerts.map(({ details, ...alert }): AlertDoc => {
        const { where, when, who } = warningLines(details, language)
        // Once it is over, until when it would have been only confuses.
        const facts = [where, alert.overNote === undefined ? when : undefined, who]
        return {
          ...alert,
          title: warningHeadline(
            alert.title || warningName(alert.kind ?? 'other', language),
            details,
            language,
            // Another town can have a barangay of the same name.
            townId && alert.municipalityIds?.includes(townId) ? barangay : undefined,
          ),
          facts: facts.filter((one) => one !== undefined),
          ...(details.barangays.length > 0 && { barangays: details.barangays }),
        }
      }),
    [alerts, language, townId, barangay],
  )
  return { alerts: named, loading, error, checkedAt }
}
