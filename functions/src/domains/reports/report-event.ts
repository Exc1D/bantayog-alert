import type { Firestore, Transaction } from 'firebase-admin/firestore'

/** Something that happened to an incident besides a status change, for its history. */
export function writeReportEvent(
  tx: Transaction,
  db: Firestore,
  event: {
    eventType:
      | 'agency_asked'
      | 'agency_declined'
      | 'agency_answer_handled'
      | 'separated'
      | 'separated_from'
      | 'place_set'
      | 'landmark_set'
      | 'place_put_back'
    reportId: string
    actor: string
    at: number
    agencyId?: string
    reason?: string
    /** How the place was before, so that it can be put back. */
    before?: { location?: { lat: number; lng: number }; landmark: string; doubt: boolean }
    movedKm?: number
  },
): string {
  const ref = db.collection('report_events').doc()
  tx.set(ref, { eventId: ref.id, ...event, schemaVersion: 1 })
  return ref.id
}
