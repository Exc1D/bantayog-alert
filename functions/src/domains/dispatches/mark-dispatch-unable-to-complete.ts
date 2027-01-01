import type { Firestore } from 'firebase-admin/firestore'
import { z } from 'zod'
import {
  BantayogError,
  BantayogErrorCode,
  type ReportStatus,
  isTerminalReportStatus,
} from '@bantayog/shared-validators'
import {
  onceForResponder,
  responderCallable,
  whoSaid,
  type HeardByRadio,
  type ResponderDeps,
} from '../shared/responder-callable.js'
import { readActiveAssignedDispatch } from './assigned-dispatch.js'
import { readActiveTeams, reportAfterTeamLeft } from './dispatch-scope.js'
import { writeDispatchStatusEvent } from './dispatch-status-event.js'

const schema = z
  .object({
    dispatchId: z.string().min(1).max(128),
    reason: z.string().trim().min(1).max(500),
    idempotencyKey: z.uuid(),
  })
  .strict()

export function markDispatchUnableToCompleteCore(
  db: Firestore,
  deps: ResponderDeps<z.infer<typeof schema>> & HeardByRadio,
): Promise<{ status: 'unable_to_complete'; dispatchId: string }> {
  const { dispatchId, reason, actor, now } = deps
  const by = whoSaid(deps)
  return onceForResponder(db, 'markDispatchUnableToComplete', deps, () =>
    db.runTransaction(async (tx) => {
      const dispatch = await readActiveAssignedDispatch(db, tx, dispatchId, actor.uid)

      const reportRef = db.collection('reports').doc(dispatch.reportId)
      const reportSnap = await tx.get(reportRef)
      if (!reportSnap.exists) {
        throw new BantayogError(
          BantayogErrorCode.NOT_FOUND,
          `Report "${dispatch.reportId}" not found`,
        )
      }
      const currentReportStatus = (reportSnap.data() as { status?: ReportStatus }).status
      const isReportTerminal = currentReportStatus && isTerminalReportStatus(currentReportStatus)

      const otherTeams = await readActiveTeams(tx, db, dispatch.reportId, dispatchId)
      const currentDispatchId = (reportSnap.data() as { currentDispatchId?: string | null })
        .currentDispatchId
      // A second team giving up must not take the incident from the first.
      const leadsReport =
        !isReportTerminal && (!currentDispatchId || currentDispatchId === dispatchId)
      const next = reportAfterTeamLeft(otherTeams)

      tx.update(db.collection('dispatches').doc(dispatchId), {
        status: 'unable_to_complete',
        unableToCompleteReason: reason,
        statusUpdatedAt: now.toMillis(),
        lastStatusAt: now.toMillis(),
      })

      if (leadsReport) {
        tx.update(reportRef, {
          ...next,
          lastStatusAt: now.toMillis(),
        })
      }

      const nowMs = now.toMillis()
      const correlationId = crypto.randomUUID()

      writeDispatchStatusEvent(tx, db, {
        dispatchId,
        reportId: dispatch.reportId,
        assignedTo: dispatch.assignedTo,
        from: dispatch.status,
        to: 'unable_to_complete',
        actorUid: by.uid,
        actorRole: by.role,
        reason,
        at: nowMs,
        correlationId,
      })

      if (leadsReport) {
        tx.set(db.collection('report_events').doc(), {
          reportId: dispatch.reportId,
          from: currentReportStatus ?? 'assigned',
          to: next.status,
          actor: by.uid,
          actorRole: by.role,
          at: nowMs,
          correlationId,
          schemaVersion: 1,
        })
      }

      return { status: 'unable_to_complete' as const, dispatchId }
    }),
  )
}

export const markDispatchUnableToComplete = responderCallable({
  schema,
  core: markDispatchUnableToCompleteCore,
})
