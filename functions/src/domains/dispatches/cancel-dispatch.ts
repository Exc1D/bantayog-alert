import { onCall, type CallableRequest, HttpsError } from 'firebase-functions/v2/https'
import { Firestore, Timestamp } from 'firebase-admin/firestore'
import { z } from 'zod'
import {
  BantayogError,
  BantayogErrorCode,
  CANCELLABLE_DISPATCH_STATUSES,
  logDimension,
  type ReportStatus,
  isTerminalReportStatus,
} from '@bantayog/shared-validators'
import { adminDb } from '../../admin-init.js'
import { requireActiveAccount } from '../shared/active-account.js'
import { withIdempotency } from '../../idempotency/guard.js'
import { enforceRateLimit } from '../shared/enforce-rate-limit.js'
import { bantayogErrorToHttps } from '../shared/https-error.js'
import { isAccountActive } from '../ops/admin-auth.js'
import { getAdminCallableCorsOrigins } from '../shared/callable-config.js'
import { shouldEnforceAppCheck } from '../shared/app-check-config.js'
import { writeDispatchStatusEvent } from './dispatch-status-event.js'
import { tellStoodDown } from './tell-stood-down.js'
import {
  ADMIN_ROLES,
  managesDispatch,
  readActiveTeams,
  reportAfterTeamLeft,
  toAdminClaims,
  type AdminClaims,
} from './dispatch-scope.js'

const CANCEL_REASONS = [
  'responder_unavailable',
  'duplicate_report',
  'admin_error',
  'citizen_withdrew',
] as const
export type CancelReason = (typeof CANCEL_REASONS)[number]

const InputSchema = z
  .object({
    dispatchId: z.string().min(1).max(128),
    reason: z.enum(CANCEL_REASONS),
    idempotencyKey: z.uuid(),
  })
  .strict()

export interface CancelDispatchCoreDeps {
  dispatchId: string
  reason: CancelReason
  idempotencyKey: string
  actor: { uid: string; claims: AdminClaims }
  now: Timestamp
}

export async function cancelDispatchCore(db: Firestore, deps: CancelDispatchCoreDeps) {
  const correlationId = crypto.randomUUID()

  const { now: _now, ...idempotentPayload } = deps
  const { result } = await withIdempotency(
    db,
    {
      key: `cancelDispatch:${deps.actor.uid}:${deps.idempotencyKey}`,
      payload: idempotentPayload,
      now: () => deps.now.toMillis(),
    },
    async () => {
      const { dispatch, ...done } = await db.runTransaction(async (tx) => {
        const dispatchRef = db.collection('dispatches').doc(deps.dispatchId)
        const dispatchSnap = await tx.get(dispatchRef)
        if (!dispatchSnap.exists) {
          throw new BantayogError(BantayogErrorCode.NOT_FOUND, 'Dispatch not found')
        }
        const dispatch = dispatchSnap.data()
        if (!dispatch) {
          throw new BantayogError(BantayogErrorCode.NOT_FOUND, 'Dispatch data unavailable')
        }
        if (!managesDispatch(deps.actor.claims, dispatch)) {
          throw new BantayogError(BantayogErrorCode.FORBIDDEN, 'Dispatch is not one of yours')
        }

        const from = dispatch.status as string
        const to = 'cancelled' as const
        if (
          !CANCELLABLE_DISPATCH_STATUSES.includes(
            from as (typeof CANCELLABLE_DISPATCH_STATUSES)[number],
          )
        ) {
          throw new BantayogError(
            BantayogErrorCode.FAILED_PRECONDITION,
            `Cannot cancel dispatch in status ${from}`,
          )
        }

        // Read report before any writes (Firestore transaction invariant).
        const reportRef = db.collection('reports').doc(dispatch.reportId as string)
        const reportSnap = await tx.get(reportRef)
        const otherTeams = await readActiveTeams(
          tx,
          db,
          dispatch.reportId as string,
          deps.dispatchId,
        )
        const reportCurrentDispatchId = reportSnap.exists
          ? (reportSnap.data()?.currentDispatchId as string | undefined)
          : undefined

        // Guard: do not revert a terminal report back to verified
        const isReportTerminal =
          reportSnap.exists &&
          isTerminalReportStatus(
            (reportSnap.data() as { status?: ReportStatus }).status ?? 'verified',
          )

        tx.update(dispatchRef, {
          status: to,
          statusUpdatedAt: deps.now.toMillis(),
          lastStatusAt: deps.now.toMillis(),
          cancelledBy: deps.actor.uid,
          cancelReason: deps.reason,
        })

        if (!isReportTerminal && reportCurrentDispatchId === deps.dispatchId) {
          const next = reportAfterTeamLeft(otherTeams)
          tx.update(reportRef, {
            ...next,
            lastStatusAt: deps.now.toMillis(),
            lastStatusBy: deps.actor.uid,
          })
          const revertEv = db.collection('report_events').doc()
          tx.set(revertEv, {
            eventId: revertEv.id,
            reportId: dispatch.reportId,
            from: 'assigned',
            to: next.status,
            actor: deps.actor.uid,
            actorRole: deps.actor.claims.role ?? 'municipal_admin',
            at: deps.now.toMillis(),
            correlationId,
            schemaVersion: 1,
          })
        }

        writeDispatchStatusEvent(tx, db, {
          dispatchId: deps.dispatchId,
          reportId: dispatch.reportId as string,
          assignedTo: dispatch.assignedTo as {
            uid: string
            agencyId: string
            municipalityId: string
          },
          from,
          to,
          actorUid: deps.actor.uid,
          actorRole: deps.actor.claims.role ?? 'municipal_admin',
          reason: deps.reason,
          at: deps.now.toMillis(),
          correlationId,
        })

        const log = logDimension('cancelDispatch')
        log({
          severity: 'INFO',
          code: 'dispatch.cancelled',
          message: `Dispatch ${deps.dispatchId} cancelled by ${deps.actor.uid}`,
          data: {
            dispatchId: deps.dispatchId,
            reportId: dispatch.reportId,
            reason: deps.reason,
            actorUid: deps.actor.uid,
            from,
            correlationId,
          },
        })

        return { status: to, dispatchId: deps.dispatchId, dispatch }
      })
      await tellStoodDown({ dispatchId: deps.dispatchId, dispatch })
      return done
    },
  )
  return result
}

export const cancelDispatch = onCall(
  {
    region: 'asia-southeast1',
    enforceAppCheck: shouldEnforceAppCheck(),
    maxInstances: 100,
    cors: getAdminCallableCorsOrigins(),
  },
  async (req: CallableRequest<unknown>) => {
    if (!req.auth) throw new HttpsError('unauthenticated', 'sign-in required')
    const claims = req.auth.token as Record<string, unknown> | null
    if (!claims) throw new HttpsError('unauthenticated', 'token required')
    if (!(ADMIN_ROLES as readonly unknown[]).includes(claims.role)) {
      throw new HttpsError('permission-denied', 'admin required')
    }
    if (!isAccountActive(claims)) throw new HttpsError('permission-denied', 'account is not active')
    await requireActiveAccount(adminDb, req.auth.uid)
    const parsed = InputSchema.safeParse(req.data)
    if (!parsed.success) throw new HttpsError('invalid-argument', 'malformed payload')
    await enforceRateLimit(adminDb, {
      key: `cancelDispatch:${req.auth.uid}`,
      limit: 30,
      windowSeconds: 60,
      now: Timestamp.now(),
    })
    try {
      return await cancelDispatchCore(adminDb, {
        dispatchId: parsed.data.dispatchId,
        reason: parsed.data.reason,
        idempotencyKey: parsed.data.idempotencyKey,
        actor: {
          uid: req.auth.uid,
          claims: toAdminClaims(claims),
        },
        now: Timestamp.now(),
      })
    } catch (err: unknown) {
      if (err instanceof BantayogError) {
        throw bantayogErrorToHttps(err)
      }
      throw err
    }
  },
)
