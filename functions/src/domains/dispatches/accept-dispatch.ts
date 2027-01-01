import { onCall, type CallableRequest, HttpsError } from 'firebase-functions/v2/https'
import { Firestore, Timestamp } from 'firebase-admin/firestore'
import { z } from 'zod'
import {
  BantayogError,
  BantayogErrorCode,
  type ReportStatus,
  isTerminalReportStatus,
} from '@bantayog/shared-validators'
import { adminDb } from '../../admin-init.js'
import { withIdempotency } from '../../idempotency/guard.js'
import { bantayogErrorToHttps } from '../shared/https-error.js'
import { enforceRateLimit } from '../shared/enforce-rate-limit.js'
import { shouldEnforceAppCheck } from '../shared/app-check-config.js'
import { isAccountActive } from '../ops/admin-auth.js'
import { getResponderCallableCorsOrigins } from '../shared/callable-config.js'
import { isActiveTeamStatus } from './dispatch-scope.js'
import { mirrorDispatchStatusToReportInTransaction } from '../reports/dispatch-report-mirror.js'

export const acceptDispatchRequestSchema = z
  .object({
    dispatchId: z.string().min(1).max(128),
    // eslint-disable-next-line @typescript-eslint/no-deprecated
    idempotencyKey: z.string().uuid(),
  })
  .strict()

export interface AcceptDispatchCoreDeps {
  dispatchId: string
  idempotencyKey: string
  actor: { uid: string }
  /** The admin who heard it on the radio, when they did not tap it themselves. */
  toldBy?: { uid: string; role: string }
  now: Timestamp
}

const isOver = (report?: { status?: ReportStatus }) =>
  report?.status !== undefined && isTerminalReportStatus(report.status)
const isAcceptedAlready = (status: string) => status !== 'pending' && isActiveTeamStatus(status)

export async function acceptDispatchCore(
  db: Firestore,
  deps: AcceptDispatchCoreDeps,
): Promise<{ status: 'accepted'; dispatchId: string; fromCache: boolean }> {
  const correlationId = crypto.randomUUID()
  const by = deps.toldBy ?? { uid: deps.actor.uid, role: 'responder' }

  const { now: _now, ...idempotentPayload } = deps
  const { result, fromCache } = await withIdempotency(
    db,
    {
      key: `acceptDispatch:${deps.actor.uid}:${deps.idempotencyKey}`,
      payload: idempotentPayload,
      now: () => deps.now.toMillis(),
    },
    async () => {
      await enforceRateLimit(db, {
        key: `accept::${deps.actor.uid}`,
        limit: 30,
        windowSeconds: 60,
        now: deps.now,
      })

      return db.runTransaction(async (tx) => {
        const dispatchRef = db.collection('dispatches').doc(deps.dispatchId)
        const snap = await tx.get(dispatchRef)
        if (!snap.exists) {
          throw new BantayogError(BantayogErrorCode.NOT_FOUND, 'Dispatch not found')
        }
        const d = snap.data() as {
          status: string
          reportId?: string
          assignedTo?: { uid: string; agencyId: string; municipalityId: string }
        }
        // eslint-disable-next-line @typescript-eslint/prefer-optional-chain
        if (d.assignedTo === undefined || d.assignedTo.uid !== deps.actor.uid) {
          throw new BantayogError(BantayogErrorCode.FORBIDDEN, 'Not assigned to this responder')
        }
        const assignedTo = d.assignedTo

        // Tapped again, because their screen did not hear that the first one arrived.
        if (isAcceptedAlready(d.status)) {
          return { status: 'accepted' as const, dispatchId: deps.dispatchId }
        }

        // Guard: do not accept if the report is already terminal
        const reportId = d.reportId
        if (!reportId) {
          throw new BantayogError(BantayogErrorCode.INVALID_ARGUMENT, 'Dispatch missing reportId')
        }
        const reportRef = db.collection('reports').doc(reportId)
        const reportSnap = await tx.get(reportRef)
        if (isOver(reportSnap.data())) {
          throw new BantayogError(
            BantayogErrorCode.FAILED_PRECONDITION,
            'Report is already in a terminal state',
          )
        }

        if (d.status !== 'pending') {
          throw new BantayogError(
            BantayogErrorCode.CONFLICT,
            `Dispatch is no longer pending (current status: ${d.status})`,
          )
        }

        const nowMillis = deps.now.toMillis()
        await mirrorDispatchStatusToReportInTransaction({
          db,
          tx,
          dispatchId: deps.dispatchId,
          reportId: d.reportId,
          afterStatus: 'accepted',
          actorUid: by.uid,
          actorRole: by.role,
          nowMillis,
          correlationId,
        })

        tx.update(dispatchRef, {
          status: 'accepted',
          acceptedAt: nowMillis,
          statusUpdatedAt: nowMillis,
          lastStatusAt: nowMillis,
        })

        const agencyId = assignedTo.agencyId
        const municipalityId = assignedTo.municipalityId

        const evRef = db.collection('dispatch_events').doc()
        tx.set(evRef, {
          type: 'status_changed',
          dispatchId: deps.dispatchId,
          reportId,
          from: 'pending',
          to: 'accepted',
          responderUid: deps.actor.uid,
          actorUid: by.uid,
          actorRole: by.role,
          agencyId,
          municipalityId,
          at: nowMillis,
          correlationId,
          schemaVersion: 1,
        })

        // Heard on the radio, so nothing says that the alert reached their phone.
        if (!deps.toldBy) {
          const deliveredRef = db.collection('dispatch_events').doc()
          tx.set(deliveredRef, {
            type: 'notification_delivered',
            dispatchId: deps.dispatchId,
            responderUid: deps.actor.uid,
            agencyId,
            municipalityId,
            action: 'accepted',
            at: nowMillis,
            correlationId,
            schemaVersion: 1,
          })
        }

        return { status: 'accepted' as const, dispatchId: deps.dispatchId }
      })
    },
  )

  return { ...result, fromCache }
}

export const acceptDispatch = onCall(
  {
    region: 'asia-southeast1',
    enforceAppCheck: shouldEnforceAppCheck(),
    maxInstances: 10,
    timeoutSeconds: 10,
    cors: getResponderCallableCorsOrigins(),
  },
  async (request: CallableRequest<unknown>) => {
    if (!request.auth) throw new HttpsError('unauthenticated', 'sign-in required')
    const claims = request.auth.token as Record<string, unknown> | null
    if (!claims) throw new HttpsError('unauthenticated', 'token required')
    if (claims.role !== 'responder') {
      throw new HttpsError('permission-denied', 'responder role required')
    }
    if (!isAccountActive(claims)) throw new HttpsError('permission-denied', 'account is not active')

    const parsed = acceptDispatchRequestSchema.safeParse(request.data)
    if (!parsed.success) throw new HttpsError('invalid-argument', 'malformed payload')

    try {
      const result = await acceptDispatchCore(adminDb, {
        dispatchId: parsed.data.dispatchId,
        idempotencyKey: parsed.data.idempotencyKey,
        actor: { uid: request.auth.uid },
        now: Timestamp.now(),
      })
      return result
    } catch (err: unknown) {
      if (err instanceof BantayogError) throw bantayogErrorToHttps(err)
      throw err
    }
  },
)
