import type { Firestore, Transaction } from 'firebase-admin/firestore'

interface DispatchStatusEvent {
  dispatchId: string
  reportId: string
  /** The responder on this dispatch. Admins only see events for their own municipality or agency. */
  assignedTo: { uid: string; agencyId: string; municipalityId: string }
  from: string | null
  to: string
  actorUid: string
  actorRole: string
  reason?: string
  at: number
  correlationId: string
  byRadio?: true
}

/**
 * Records a dispatch status change for the admin history. That screen filters
 * on municipalityId, agencyId and at, so an event missing one never appears.
 */
export function writeDispatchStatusEvent(
  tx: Transaction,
  db: Firestore,
  { assignedTo, ...event }: DispatchStatusEvent,
): void {
  tx.set(db.collection('dispatch_events').doc(), {
    type: 'status_changed',
    ...event,
    responderUid: assignedTo.uid,
    agencyId: assignedTo.agencyId,
    municipalityId: assignedTo.municipalityId,
    schemaVersion: 1,
  })
}
