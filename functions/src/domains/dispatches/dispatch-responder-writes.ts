import type { Transaction, DocumentReference } from 'firebase-admin/firestore'
import type { ReportStatus } from '@bantayog/shared-validators'
import { sentByProvince, type ActiveTeam } from './dispatch-scope.js'
import type { DispatchResponderCoreDeps } from './dispatch-responder-validation.js'
import { dispatchIncident } from './dispatch-incident.js'
import { writeDispatchContact, type ResponderBrief, type SentPerson } from './responder-brief.js'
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
  from: ReportStatus
  to: 'assigned'
  brief: ResponderBrief
  person: SentPerson
  report: Record<string, unknown>
  otherTeams: ActiveTeam[]
  openSos: Record<string, unknown>
  request: { ref: DocumentReference; dispatchIds: string[] } | null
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
    person,
    report,
    otherTeams,
    openSos,
    request,
  } = args
  const dispatchId = dispatchRef.id
  const nowMillis = deps.now.toMillis()
  const actorRole = deps.actor.claims.role === 'agency_admin' ? 'agency_admin' : 'municipal_admin'

  tx.set(dispatchRef, {
    dispatchId,
    reportId: deps.reportId,
    status: 'pending',
    // The incident's town, which may have borrowed this responder from another.
    municipalityId: report.municipalityId,
    assignedTo: {
      uid: deps.responderUid,
      agencyId: responder.agencyId,
      municipalityId: responder.municipalityId,
    },
    person,
    dispatchedAt: nowMillis,
    dispatchedBy: deps.actor.uid,
    dispatchedByRole: actorRole,
    ...sentByProvince(deps.actor.claims),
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
    incident: dispatchIncident(report, brief.place),
    ...openSos,
  })
  writeDispatchContact(tx, db, {
    dispatchRef,
    reportId: deps.reportId,
    responderUid: deps.responderUid,
    reporterPhone: brief.reporterPhone,
    callerWords: brief.callerWords,
  })

  if (request) {
    tx.update(request.ref, {
      status: 'accepted',
      respondedAt: nowMillis,
      respondedBy: deps.actor.uid,
      fulfilledByDispatchIds: [...new Set([...request.dispatchIds, dispatchId])],
    })
  }

  // An extra team joins the one already there; the incident keeps following
  // the first, so a team already on scene is not shown as 'assigned' again.
  if (otherTeams.length === 0) {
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
  }

  writeDispatchStatusEvent(tx, db, {
    dispatchId,
    reportId: deps.reportId,
    assignedTo: { ...responder, uid: deps.responderUid },
    from: null,
    to: 'pending',
    actorUid: deps.actor.uid,
    actorRole,
    at: nowMillis,
    correlationId,
  })
}
