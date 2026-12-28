import { onCall, type CallableRequest, HttpsError } from 'firebase-functions/v2/https'
import { Firestore, Timestamp } from 'firebase-admin/firestore'
import { z } from 'zod'
import { BantayogError } from '@bantayog/shared-validators'
import { adminDb } from '../../admin-init.js'
import { withIdempotency } from '../../idempotency/guard.js'
import { bantayogErrorToHttps, requireAuth } from '../shared/https-error.js'
import { enforceRateLimit } from '../shared/enforce-rate-limit.js'
import { shouldEnforceAppCheck } from '../shared/app-check-config.js'
import { writeReopened } from '../reports/reopen-report.js'
import { writeTeamEvent } from '../dispatches/team-event.js'
import { readOwnDispatchTheyWentTo } from '../dispatches/assigned-dispatch.js'

const requestBackupSchema = z
  .object({
    dispatchId: z.string().min(1).max(128),
    reason: z.string().trim().min(1).max(500),
    idempotencyKey: z.uuid(),
  })
  .strict()

export interface RequestBackupCoreDeps {
  dispatchId: string
  reason: string
  idempotencyKey: string
  actor: { uid: string; claims: { role: string; municipalityId?: string } }
  now: Timestamp
}

export async function requestBackupCore(
  db: Firestore,
  deps: RequestBackupCoreDeps,
): Promise<{ status: 'requested'; backupRequestId: string }> {
  const { dispatchId, reason, idempotencyKey, actor, now } = deps

  const { now: _now, ...idempotentPayload } = deps

  const { result } = await withIdempotency(
    db,
    {
      key: `requestBackup:${actor.uid}:${idempotencyKey}`,
      payload: idempotentPayload,
      now: () => now.toMillis(),
    },
    async () => {
      await enforceRateLimit(db, {
        key: `requestBackup:${actor.uid}`,
        limit: 30,
        windowSeconds: 60,
        now,
      })

      return db.runTransaction(async (tx) => {
        const own = { dispatchId, uid: actor.uid, now: now.toMillis() }
        const dispatch = await readOwnDispatchTheyWentTo(tx, db, own)

        // Closed already, but they are still there and need help: it is not over.
        const reportRef = db.collection('reports').doc(dispatch.reportId)
        const [report, ops] = await Promise.all([
          tx.get(reportRef),
          tx.get(db.collection('report_ops').doc(dispatch.reportId)),
        ])
        if (report.data()?.status === 'closed') {
          writeReopened(tx, db, {
            ...{ reportId: dispatch.reportId, from: 'closed', to: 'reopened', hasOps: ops.exists },
            ...{ actorUid: actor.uid, actorRole: 'responder', at: now.toMillis() },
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
          actorUid: actor.uid,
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

        return { status: 'requested' as const, backupRequestId }
      })
    },
  )

  return result
}

export const requestBackup = onCall(
  {
    region: 'asia-southeast1',
    enforceAppCheck: shouldEnforceAppCheck(),
    maxInstances: 10,
    timeoutSeconds: 10,
  },
  async (request: CallableRequest<unknown>) => {
    const actor = requireAuth(request, ['responder'])
    if (actor.claims.accountStatus !== 'active') {
      throw new HttpsError('permission-denied', 'account is not active')
    }

    const parsed = requestBackupSchema.safeParse(request.data)
    if (!parsed.success) throw new HttpsError('invalid-argument', 'malformed payload')

    try {
      return await requestBackupCore(adminDb, {
        dispatchId: parsed.data.dispatchId,
        reason: parsed.data.reason,
        idempotencyKey: parsed.data.idempotencyKey,
        actor: {
          uid: actor.uid,
          claims: actor.claims as { role: string; municipalityId?: string },
        },
        now: Timestamp.now(),
      })
    } catch (err: unknown) {
      if (err instanceof BantayogError) throw bantayogErrorToHttps(err)
      throw err
    }
  },
)
