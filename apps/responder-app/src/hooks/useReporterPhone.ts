import { useEffect, useState } from 'react'
import { doc, onSnapshot } from 'firebase/firestore'
import { db } from '../app/firebase'

/**
 * The reporter's callback number for one dispatch, which only its assigned
 * responder may read. null: no number, or not loaded yet; show nothing.
 *
 * A listener rather than one read, so the number still arrives when the signal
 * comes back, and disappears if the reporter's data is erased.
 */
export function useReporterPhone(dispatchId: string | undefined): string | null {
  const [loaded, setLoaded] = useState<{ dispatchId: string; phone: string | null } | null>(null)

  useEffect(() => {
    if (!dispatchId) return
    return onSnapshot(
      doc(db, 'dispatch_contacts', dispatchId),
      (snap) => {
        const phone: unknown = snap.data()?.phone
        setLoaded({ dispatchId, phone: typeof phone === 'string' ? phone : null })
      },
      (err) => {
        console.error('[useReporterPhone] listener error:', err)
        setLoaded(null)
      },
    )
  }, [dispatchId])

  // Never show the previous dispatch's number while the next one loads.
  return loaded && loaded.dispatchId === dispatchId ? loaded.phone : null
}
