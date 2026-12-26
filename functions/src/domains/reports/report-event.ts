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
    reportId: string
    actor: string
    at: number
    agencyId?: string
    reason?: string
  },
): void {
  const ref = db.collection('report_events').doc()
  tx.set(ref, { eventId: ref.id, ...event, schemaVersion: 1 })
}
