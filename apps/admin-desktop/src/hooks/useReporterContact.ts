import { useEffect, useState } from 'react'
import { doc, getDoc } from 'firebase/firestore'
import { db } from '../app/firebase'

/**
 * The citizen's callback number for one report, from report_private (readable
 * only by the report's municipal admin). Lets the operator call to verify
 * ("Is the family still on the roof?") before dispatching.
 * null: no number was given (or it was erased).
 * undefined: still loading, or this account may not read it; show nothing.
 */
export function useReporterContact(reportId: string | undefined): string | null | undefined {
  const [loaded, setLoaded] = useState<{
    reportId: string
    phone: string | null | undefined
  } | null>(null)

  useEffect(() => {
    if (!reportId) return
    let cancelled = false
    // Inside the chain so a synchronous throw from doc() is caught too:
    // a failed contact lookup must never take down the map.
    Promise.resolve()
      .then(() => getDoc(doc(db, 'report_private', reportId)))
      .then((snap) => {
        const phone: unknown = snap.data()?.contactPhone
        if (!cancelled) setLoaded({ reportId, phone: typeof phone === 'string' ? phone : null })
      })
      .catch((err: unknown) => {
        console.warn('[useReporterContact] report_private read failed', err)
        if (!cancelled) setLoaded({ reportId, phone: undefined })
      })
    return () => {
      cancelled = true
    }
  }, [reportId])

  // Never show the previous report's number while the next one loads.
  return loaded && loaded.reportId === reportId ? loaded.phone : undefined
}
