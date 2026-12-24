import type { Transaction, DocumentReference } from 'firebase-admin/firestore'
import type { DispatchResponderCoreDeps } from './dispatch-responder-validation.js'
import { writeDispatchContact, type ResponderBrief } from './responder-brief.js'
import { writeDispatchStatusEvent } from './dispatch-status-event.js'

interface WriteDispatchDocsArgs {
  tx: Transaction
  deps: DispatchResponderCoreDeps
  dispatchRef: DocumentReference
  reportRef: DocumentReference
  reportEvRef: DocumentReference
  db: FirebaseFirestore.Firestore
  responder: { agencyId: string; municipalityId: string } & Record<string, unknown>
  deadlineMs: number
  correlationId: string
  idempotencyPayloadHash: string
  from: 'verified'
  to: 'assigned'
  brief: ResponderBrief
}

export function writeDispatchDocs(args: WriteDispatchDocsArgs): void {
  const {
    tx,
    deps,
    dispatchRef,
    reportRef,
    reportEvRef,
    db,
    responder,
    deadlineMs,
    correlationId,
    idempotencyPayloadHash,
    from,
    to,
    brief,
  } = args
  const dispatchId = dispatchRef.id
  const nowMillis = deps.now.toMillis()
  const actorRole = deps.actor.claims.role === 'agency_admin' ? 'agency_admin' : 'municipal_admin'

  tx.set(dispatchRef, {
    dispatchId,
    reportId: deps.reportId,
    status: 'pending',
    municipalityId: responder.municipalityId,
    assignedTo: {
      uid: deps.responderUid,
      agencyId: responder.agencyId,
      municipalityId: responder.municipalityId,
    },
    dispatchedAt: nowMillis,
    dispatchedBy: deps.actor.uid,
    dispatchedByRole: actorRole,
    statusUpdatedAt: nowMillis,
    lastStatusAt: nowMillis,
    acknowledgementDeadlineAt: nowMillis + deadlineMs,
    // The deadline monitor skips documents without this field; 0 means never checked.
    monitorLeaseAt: 0,
    correlationId,
    idempotencyKey: deps.idempotencyKey,
    idempotencyPayloadHash,
    schemaVersion: 1,
    ...(brief.lifeSafety && { lifeSafety: brief.lifeSafety }),
  })
  writeDispatchContact(tx, db, {
    dispatchRef,
    reportId: deps.reportId,
    responderUid: deps.responderUid,
    reporterPhone: brief.reporterPhone,
  })

  tx.update(reportRef, {
    status: to,
    lastStatusAt: nowMillis,
    lastStatusBy: deps.actor.uid,
    currentDispatchId: dispatchId,
  })

  tx.set(reportEvRef, {
    eventId: reportEvRef.id,
    reportId: deps.reportId,
    from,
    to,
    actor: deps.actor.uid,
    actorRole,
    at: nowMillis,
    correlationId,
    schemaVersion: 1,
  })

  writeDispatchStatusEvent(tx, db, {
    dispatchId,
    reportId: deps.reportId,
    assignedTo: responder,
    from: null,
    to: 'pending',
    actorUid: deps.actor.uid,
    actorRole,
    at: nowMillis,
    correlationId,
  })
}
