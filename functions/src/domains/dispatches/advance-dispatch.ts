import { onCall, HttpsError } from 'firebase-functions/v2/https'
import { Timestamp } from 'firebase-admin/firestore'
import { z } from 'zod'
import {
  BantayogError,
  BantayogErrorCode,
  advanceDispatchRequestSchema,
  type AdvanceDispatchRequest,
  type DispatchDoc,
  type ReportStatus,
  invalidTransitionError,
  isTerminalReportStatus,
} from '@bantayog/shared-validators'
import { adminDb } from '../../admin-init.js'
import { withIdempotency } from '../../idempotency/guard.js'
import { requireAuth, bantayogErrorToHttps } from '../shared/https-error.js'
import { enforceRateLimit } from '../shared/enforce-rate-limit.js'
import { shouldEnforceAppCheck } from '../shared/app-check-config.js'
import { getResponderCallableCorsOrigins } from '../shared/callable-config.js'
import { isAlreadyThere, moveOn, tellCitizenResolved } from './move-on.js'

export const advanceDispatchCore = async (
  db: FirebaseFirestore.Firestore,
  req: AdvanceDispatchRequest & {
    actor: { uid: string; claims: { role: string; municipalityId?: string } }
    now: Timestamp
  },
) => {
  const { dispatchId, to, resolutionSummary, idempotencyKey, actor, now } = req

  const { now: _now, ...idempotentPayload } = req
  const { result } = await withIdempotency(
    db,
    {
      key: `advanceDispatch:${actor.uid}:${idempotencyKey}`,
      payload: idempotentPayload,
      now: () => now.toMillis(),
    },
    async () => {
      const correlationId = crypto.randomUUID()
      const transition = await db.runTransaction(async (transaction) => {
        // Rate limit: 30 advances per 60s per responder (same as accept/decline)
        await enforceRateLimit(db, {
          key: `advanceDispatch::${actor.uid}`,
          limit: 30,
          windowSeconds: 60,
          now,
        })

        const dispatchRef = db.collection('dispatches').doc(dispatchId)
        const dispatchSnap = await transaction.get(dispatchRef)

        if (!dispatchSnap.exists) {
          throw new BantayogError(BantayogErrorCode.NOT_FOUND, 'Dispatch not found')
        }

        const dispatch = dispatchSnap.data() as DispatchDoc

        // Access control
        if (actor.claims.role !== 'responder' || dispatch.assignedTo.uid !== actor.uid) {
          throw new BantayogError(
            BantayogErrorCode.FORBIDDEN,
            'Only assigned responder can advance',
          )
        }

        if (isAlreadyThere(dispatch.status, to)) return null

        // Guard: do not advance if the report is already terminal
        const reportRef = db.collection('reports').doc(dispatch.reportId)
        const reportSnap = await transaction.get(reportRef)
        if (reportSnap.exists) {
          const report = reportSnap.data() as { status?: ReportStatus }
          if (report.status && isTerminalReportStatus(report.status)) {
            throw new BantayogError(
              BantayogErrorCode.FAILED_PRECONDITION,
              'Report is already in a terminal state',
            )
          }
        }

        const from = dispatch.status

        // Valid transitions
        const validTransitions: Record<string, string[]> = {
          accepted: ['acknowledged'],
          acknowledged: ['en_route'],
          en_route: ['on_scene'],
          on_scene: ['resolved'],
        }

        if (!validTransitions[from]?.includes(to)) {
          throw invalidTransitionError(from, to, {
            code: BantayogErrorCode.INVALID_STATUS_TRANSITION,
          })
        }

        if (to === 'resolved' && !resolutionSummary) {
          throw new BantayogError(BantayogErrorCode.INVALID_ARGUMENT, 'resolutionSummary required')
        }

        await moveOn(transaction, db, {
          ...{ dispatchId, dispatch, to, summary: resolutionSummary, correlationId },
          ...{ actor: { uid: actor.uid, role: actor.claims.role }, at: now.toMillis() },
        })

        return {
          status: to,
          dispatchId,
          reportId: dispatch.reportId,
          correlationId,
        }
      })

      if (!transition) return { status: to }

      if (transition.status !== 'resolved') {
        return { status: transition.status }
      }

      const { reportId, correlationId: id } = transition
      const about = { dispatchId, reportId, at: now.toMillis(), correlationId: id }
      await tellCitizenResolved(db, about, resolutionSummary)

      return { status: transition.status }
    },
  )

  return result
}

export const advanceDispatch = onCall(
  {
    region: 'asia-southeast1',
    enforceAppCheck: shouldEnforceAppCheck(),
    maxInstances: 10,
    consumeAppCheckToken: false,
    cors: getResponderCallableCorsOrigins(),
  },
  async (request) => {
    const actor = requireAuth(request, ['responder'])

    try {
      const data = advanceDispatchRequestSchema.parse(request.data)
      return await advanceDispatchCore(adminDb, {
        ...data,
        actor: {
          uid: actor.uid,
          claims: actor.claims as { role: string; municipalityId?: string },
        },
        now: Timestamp.now(),
      })
    } catch (error: unknown) {
      if (error instanceof BantayogError) {
        throw bantayogErrorToHttps(error)
      }
      if (error instanceof z.ZodError) {
        throw new HttpsError('invalid-argument', error.issues[0]?.message ?? 'Invalid argument')
      }
      throw error
    }
  },
)
