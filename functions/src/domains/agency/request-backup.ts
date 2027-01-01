import type { Firestore } from 'firebase-admin/firestore'
import { z } from 'zod'
import {
  onceForResponder,
  responderCallable,
  whoSaid,
  type HeardByRadio,
  type ResponderDeps,
} from '../shared/responder-callable.js'
import { readClosed, writeReopened } from '../reports/reopen-report.js'
import { writeTeamEvent } from '../dispatches/team-event.js'
import { readOwnDispatchTheyWentTo } from '../dispatches/assigned-dispatch.js'

const schema = z
  .object({
    dispatchId: z.string().min(1).max(128),
    reason: z.string().trim().min(1).max(500),
    idempotencyKey: z.uuid(),
  })
  .strict()

export function requestBackupCore(
  db: Firestore,
  deps: ResponderDeps<z.infer<typeof schema>> & HeardByRadio,
): Promise<{ status: 'requested'; backupRequestId: string; at: number }> {
  const { dispatchId, reason, idempotencyKey, actor, now } = deps
  const by = whoSaid(deps)
  return onceForResponder(db, 'requestBackup', deps, () =>
    db.runTransaction(async (tx) => {
      const own = { dispatchId, uid: actor.uid, now: now.toMillis() }
      const dispatch = await readOwnDispatchTheyWentTo(tx, db, own)

      // Closed already, but they are still there and need help: it is not over.
      const { isClosed, hasOps } = await readClosed(tx, db, dispatch.reportId)
      if (isClosed) {
        writeReopened(tx, db, {
          ...{ reportId: dispatch.reportId, from: 'closed', to: 'reopened', hasOps },
          ...{ actorUid: by.uid, actorRole: by.role, at: now.toMillis() },
          reason: `The team asked for more help: ${reason}`,
          correlationId: idempotencyKey,
        })
      }

      const backupRequestRef = db.collection('backup_requests').doc()
      const backupRequestId = backupRequestRef.id
      const nowMs = now.toMillis()

      tx.set(backupRequestRef, {
        backupRequestId,
        dispatchId,
        reportId: dispatch.reportId,
        requesterUid: actor.uid,
        agencyId: dispatch.assignedTo.agencyId,
        municipalityId: dispatch.assignedTo.municipalityId,
        reason,
        status: 'pending',
        createdAt: nowMs,
        schemaVersion: 1,
      })

      // On the dispatch as well: that is the record every admin screen watches.
      // Without it nobody at the office learns that a team is calling for help.
      tx.update(db.collection('dispatches').doc(dispatchId), {
        backupRequestedAt: nowMs,
        backupReason: reason,
        // Finds it for the office also when the job is over by now.
        helpOpen: true,
      })

      writeTeamEvent(tx, db, {
        type: 'backup_requested',
        dispatchId,
        dispatch,
        actorUid: by.uid,
        at: nowMs,
        reason,
      })

      tx.set(db.collection('admin_notifications').doc(), {
        type: 'backup_requested',
        dispatchId,
        backupRequestId,
        responderUid: actor.uid,
        agencyId: dispatch.assignedTo.agencyId,
        municipalityId: dispatch.assignedTo.municipalityId,
        createdAt: nowMs,
        read: false,
        schemaVersion: 1,
      })

      return { status: 'requested' as const, backupRequestId, at: nowMs }
    }),
  )
}

export const requestBackup = responderCallable({ schema, core: requestBackupCore })
