import type { DocumentData, Firestore, Transaction } from 'firebase-admin/firestore'

/**
 * Something that happened to a team besides a status change. These go in the
 * incident's history, so the office can see afterwards who did what, and when.
 */
export function writeTeamEvent(
  tx: Transaction,
  db: Firestore,
  event: {
    type: 'sos' | 'sos_answered' | 'backup_requested' | 'problem_handled'
    dispatchId: string
    dispatch: DocumentData
    actorUid: string
    at: number
    reason?: string
  },
): void {
  const { dispatch, ...rest } = event
  const { uid, agencyId, municipalityId } = (dispatch.assignedTo ?? {}) as Record<string, unknown>
  tx.set(db.collection('dispatch_events').doc(), {
    ...rest,
    reportId: dispatch.reportId ?? null,
    responderUid: uid ?? null,
    agencyId: agencyId ?? null,
    municipalityId: municipalityId ?? null,
    schemaVersion: 1,
  })
}
