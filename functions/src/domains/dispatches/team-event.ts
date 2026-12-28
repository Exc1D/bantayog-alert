import type { DocumentData, Firestore, Transaction } from 'firebase-admin/firestore'

/**
 * Something that happened to a team besides a status change. These go in the
 * incident's history, so the office can see afterwards who did what, and when.
 */
export function writeTeamEvent(
  tx: Transaction,
  db: Firestore,
  event: {
    type:
      | 'sos'
      | 'sos_seen'
      | 'sos_answered'
      | 'backup_requested'
      | 'problem_handled'
      | 'agency_has_nobody'
      | 'team_told'
      | 'team_heard'
      | 'team_says'
      | 'team_saw'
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

/** An SOS nobody has answered must survive a new dispatch written over the old one. */
export function openSosOf(earlier: DocumentData | undefined): Record<string, unknown> {
  return earlier?.sosOpen === true
    ? {
        ...{ sosOpen: true, sosTriggeredAt: earlier.sosTriggeredAt, sosByUid: earlier.sosByUid },
        ...(earlier.sosPressedAt !== undefined && { sosPressedAt: earlier.sosPressedAt }),
      }
    : {}
}
