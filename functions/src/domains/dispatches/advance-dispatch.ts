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
import { mirrorDispatchStatusToReportInTransaction } from '../reports/dispatch-report-mirror.js'
import { sendFcmToCitizen } from '../ops/fcm-send.js'
import { mapFcmResult, type FcmResult } from '../ops/fcm-result.js'
import { writeDispatchStatusEvent } from './dispatch-status-event.js'

const IN_ORDER = ['accepted', 'acknowledged', 'en_route', 'on_scene', 'resolved']

/**
 * They tap again when their screen did not hear that the first tap arrived. Saying
 * no would tell them that the office does not know, and it does.
 */
const isAlreadyThere = (from: string, to: string) =>
  IN_ORDER.includes(from) && IN_ORDER.indexOf(from) >= IN_ORDER.indexOf(to)

// DRAFT: the Filipino words have not yet been reviewed by a native speaker.
function resolvedWords(summary = '') {
  const done = summary.trim()
  const excerpt = done.length > 120 ? `${done.slice(0, 117)}...` : done
  return {
    en: {
      title: 'Your report was resolved',
      body: excerpt ? `What was done: ${excerpt}` : 'Open the app to see it.',
    },
    fil: {
      title: 'Naresolba na ang report mo',
      body: excerpt ? `Ang ginawa: ${excerpt}` : 'Buksan ang app para makita.',
    },
  }
}

async function writeCitizenFcmTracking(
  db: FirebaseFirestore.Firestore,
  dispatchId: string,
  reportId: string,
  fcmResult: FcmResult,
  fcmWarnings: string[],
  nowMillis: number,
  correlationId: string,
): Promise<void> {
  await db.collection('report_events').add({
    type: 'notification_attempted',
    reportId,
    dispatchId,
    channel: 'push',
    audience: 'citizen',
    fcmResult,
    fcmWarnings,
    at: nowMillis,
    correlationId,
    schemaVersion: 1,
  })
}

export const advanceDispatchCore = async (
  db: FirebaseFirestore.Firestore,
  req: AdvanceDispatchRequest & {
    actor: { uid: string; claims: { role: string; municipalityId?: string } }
    /** The admin who heard it on the radio, when they did not tap it themselves. */
    toldBy?: { uid: string; role: string }
    now: Timestamp
  },
) => {
  const { dispatchId, to, resolutionSummary, idempotencyKey, actor, now } = req
  const by = req.toldBy ?? { uid: actor.uid, role: 'responder' }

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

        const nowMillis = now.toMillis()
        const patch: Record<string, unknown> = {
          status: to,
          statusUpdatedAt: nowMillis,
          lastStatusAt: nowMillis,
        }

        if (to === 'acknowledged') patch.acknowledgedAt = nowMillis
        if (to === 'en_route') patch.enRouteAt = nowMillis
        if (to === 'on_scene') patch.onSceneAt = nowMillis
        if (to === 'resolved') {
          patch.resolvedAt = nowMillis
          patch.resolutionSummary = resolutionSummary
        }

        await mirrorDispatchStatusToReportInTransaction({
          db,
          tx: transaction,
          dispatchId,
          reportId: dispatch.reportId,
          afterStatus: to,
          actorUid: by.uid,
          actorRole: by.role,
          nowMillis,
          correlationId,
        })

        transaction.update(dispatchRef, patch)

        writeDispatchStatusEvent(transaction, db, {
          dispatchId,
          reportId: dispatch.reportId,
          assignedTo: dispatch.assignedTo,
          from,
          to,
          actorUid: by.uid,
          actorRole: by.role,
          at: nowMillis,
          correlationId,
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

      const fcm = await sendFcmToCitizen({
        reportId: transition.reportId,
        words: resolvedWords(resolutionSummary),
        data: {
          reportId: transition.reportId,
        },
      })

      // Tracking writes are best-effort; must not fail the already-committed transaction.
      try {
        await writeCitizenFcmTracking(
          db,
          transition.dispatchId,
          transition.reportId,
          mapFcmResult(fcm),
          fcm.warnings,
          now.toMillis(),
          transition.correlationId,
        )
      } catch (err) {
        console.error('advanceDispatch notification tracking failed:', err)
      }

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
