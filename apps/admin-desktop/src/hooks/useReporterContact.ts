import { doc, getDoc } from 'firebase/firestore'
import { db } from '../app/firebase'
import { useRead, type Read } from '../data/useRead'

/**
 * The citizen's callback number for one report, from report_private (readable
 * only by the report's municipal admin). Lets the operator call to verify
 * ("Is the family still on the roof?") before dispatching.
 * Null when no number was given, or it was erased.
 */
export function useReporterContact(reportId: string): Read<string | null> {
  return useRead(`report_private/${reportId}`, async () => {
    const snapshot = await getDoc(doc(db, 'report_private', reportId))
    const phone: unknown = snapshot.data()?.contactPhone
    return typeof phone === 'string' ? phone : null
  })
}
