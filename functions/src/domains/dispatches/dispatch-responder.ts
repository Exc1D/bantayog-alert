import { onCall, type CallableRequest, HttpsError } from 'firebase-functions/v2/https'
import { Timestamp } from 'firebase-admin/firestore'
import { z } from 'zod'
import { BantayogError, canonicalPayloadHash, logEvent } from '@bantayog/shared-validators'
import { adminDb } from '../../admin-init.js'
import { withIdempotency } from '../../idempotency/guard.js'
import { enforceRateLimit } from '../shared/enforce-rate-limit.js'
import { bantayogErrorToHttps } from '../shared/https-error.js'
import { isAccountActive } from '../ops/admin-auth.js'
import { getAdminCallableCorsOrigins } from '../shared/callable-config.js'
import { shouldEnforceAppCheck } from '../shared/app-check-config.js'
import { sendFcmToCitizen, sendFcmToResponder, type FcmSendResult } from '../ops/fcm-send.js'
import {
  validateDispatchTransaction,
  type DispatchResponderCoreDeps,
} from './dispatch-responder-validation.js'
import { callAlert, dispatchIncident } from './dispatch-incident.js'
import { writeDispatchDocs } from './dispatch-responder-writes.js'
import { readTeamsInTrouble, writeMovedOn } from './moved-on.js'
import { readResponderBrief, readSentPerson } from './responder-brief.js'
import { ADMIN_ROLES, answerDeadlineMs, toAdminClaims } from './dispatch-scope.js'

const InputSchema = z
  .object({
    reportId: z.string().min(1).max(128),
    responderUid: z.string().min(1).max(128),
    requestId: z.string().min(1).max(128).optional(),
    idempotencyKey: z.uuid(),
  })
  .strict()

export type { DispatchResponderCoreDeps } from './dispatch-responder-validation.js'

type FcmResult = 'sent' | 'no_token' | 'network_error' | 'sent_with_invalid_tokens'

function mapFcmResult(fcm: FcmSendResult): FcmResult {
  if (fcm.warnings.includes('fcm_no_token')) return 'no_token'
  if (fcm.warnings.includes('fcm_network_error')) return 'network_error'
  if (fcm.warnings.length > 0) return 'sent_with_invalid_tokens'
  return 'sent'
}

async function writeFcmTracking(
  db: FirebaseFirestore.Firestore,
  dispatchId: string,
  responderUid: string,
  agencyId: string,
  municipalityId: string,
  fcmResult: FcmResult,
  fcmWarnings: string[],
  nowMillis: number,
  correlationId: string,
): Promise<void> {
  await db.collection('dispatch_events').add({
    type: 'notification_attempted',
    dispatchId,
    responderUid,
    agencyId,
    municipalityId,
    fcmResult,
    fcmWarnings,
    at: nowMillis,
    correlationId,
    schemaVersion: 1,
  })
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

async function updateDispatchFcmResult(
  db: FirebaseFirestore.Firestore,
  dispatchId: string,
  fcmResult: FcmResult,
  fcmWarnings: string[],
): Promise<void> {
  await db.collection('dispatches').doc(dispatchId).update({
    fcmResult,
    fcmWarnings,
  })
}

async function queueFcmRetry(
  db: FirebaseFirestore.Firestore,
  dispatchId: string,
  responderUid: string,
  nowMillis: number,
): Promise<void> {
  await db.collection('fcm_retry_queue').add({
    dispatchId,
    responderUid,
    attemptCount: 0,
    lastAttemptAt: nowMillis,
    nextAttemptAt: nowMillis + 30_000,
    originalError: 'fcm_network_error',
    status: 'pending',
  })
}

export async function dispatchResponderCore(
  db: FirebaseFirestore.Firestore,
  deps: DispatchResponderCoreDeps,
) {
  const correlationId = crypto.randomUUID()

  const { now: _now, ...idempotentPayload } = deps
  const idempotencyPayloadHash = await canonicalPayloadHash(
    JSON.parse(JSON.stringify(idempotentPayload)) as unknown,
  )
  const { result } = await withIdempotency(
    db,
    {
      key: `dispatchResponder:${deps.actor.uid}:${deps.idempotencyKey}`,
      payload: idempotentPayload,
      now: () => deps.now.toMillis(),
    },
    async () => {
      const dispatchResult = await db.runTransaction(async (tx) => {
        const reportRef = db.collection('reports').doc(deps.reportId)
        const responderRef = db.collection('responders').doc(deps.responderUid)

        const dispatchId = deps.reportId + '_' + deps.responderUid
        const dispatchRef = db.collection('dispatches').doc(dispatchId)

        const { report, responder, from, otherTeams, openSos, request } =
          await validateDispatchTransaction({
            tx,
            db,
            deps,
            reportRef,
            responderRef,
            dispatchRef,
          })

        const inTrouble = await readTeamsInTrouble(tx, db, deps.reportId, deps.now.toMillis())
        // Last reads of the transaction: every write below must come after them.
        const [brief, person] = await Promise.all([
          readResponderBrief(tx, db, deps.reportId),
          readSentPerson(tx, db, deps.responderUid),
        ])

        const deadlineMs = answerDeadlineMs(report, brief.lifeSafety)

        const reportEvRef = db.collection('report_events').doc()

        writeMovedOn(tx, inTrouble, deps.now.toMillis(), [dispatchId])
        writeDispatchDocs({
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
          to: 'assigned',
          brief,
          person,
          report,
          otherTeams,
          openSos,
          request,
        })

        logEvent({
          severity: 'INFO',
          code: 'dispatch.created',
          message: `Dispatch ${dispatchId} created for report ${deps.reportId}`,
          dimension: 'dispatchResponder',
          data: {
            correlationId,
            reportId: deps.reportId,
            dispatchId,
            actorUid: deps.actor.uid,
            answerMinutes: deadlineMs / 60_000,
          },
        })

        return {
          dispatchId,
          status: 'pending' as const,
          reportId: deps.reportId,
          correlationId,
          responder,
          incident: dispatchIncident(report, brief.place),
          lifeSafety: brief.lifeSafety,
        }
      })

      const fcm = await sendFcmToResponder({
        uid: deps.responderUid,
        ...callAlert(dispatchResult.incident, dispatchResult.lifeSafety),
        data: {
          kind: 'call',
          dispatchId: dispatchResult.dispatchId,
          reportId: deps.reportId,
          correlationId: dispatchResult.correlationId,
        },
      })

      const fcmResult = mapFcmResult(fcm)
      const nowMillis = deps.now.toMillis()

      const citizenFcm = await sendFcmToCitizen({
        reportId: deps.reportId,
        title: 'Help is on the way',
        body: `A response team from ${dispatchResult.responder.agencyId} has been assigned to your report.`,
        data: {
          reportId: deps.reportId,
        },
      })

      // Tracking writes are best-effort; must not fail the already-committed transaction.
      try {
        await writeFcmTracking(
          db,
          dispatchResult.dispatchId,
          deps.responderUid,
          dispatchResult.responder.agencyId,
          dispatchResult.responder.municipalityId,
          fcmResult,
          fcm.warnings,
          nowMillis,
          dispatchResult.correlationId,
        )

        await updateDispatchFcmResult(db, dispatchResult.dispatchId, fcmResult, fcm.warnings)

        if (fcmResult === 'network_error') {
          await queueFcmRetry(db, dispatchResult.dispatchId, deps.responderUid, nowMillis)
        }

        await writeCitizenFcmTracking(
          db,
          dispatchResult.dispatchId,
          deps.reportId,
          mapFcmResult(citizenFcm),
          citizenFcm.warnings,
          nowMillis,
          dispatchResult.correlationId,
        )
      } catch (err) {
        console.error('dispatchResponder notification tracking failed:', err)
      }

      return {
        dispatchId: dispatchResult.dispatchId,
        status: dispatchResult.status,
        reportId: dispatchResult.reportId,
        correlationId: dispatchResult.correlationId,
        fcmResult,
        fcmWarnings: fcm.warnings,
      }
    },
  )

  return result
}

export const dispatchResponder = onCall(
  {
    region: 'asia-southeast1',
    enforceAppCheck: shouldEnforceAppCheck(),
    memory: '512MiB',
    maxInstances: 100,
    cors: getAdminCallableCorsOrigins(),
    secrets: [],
  },
  async (req: CallableRequest<unknown>) => {
    if (!req.auth) throw new HttpsError('unauthenticated', 'sign-in required')
    const claims = req.auth.token as Record<string, unknown> | null
    if (!claims) throw new HttpsError('unauthenticated', 'token required')
    if (!(ADMIN_ROLES as readonly unknown[]).includes(claims.role)) {
      throw new HttpsError('permission-denied', 'admin required')
    }
    if (!isAccountActive(claims)) throw new HttpsError('permission-denied', 'account is not active')
    const parsed = InputSchema.safeParse(req.data)
    if (!parsed.success) throw new HttpsError('invalid-argument', 'malformed payload')
    await enforceRateLimit(adminDb, {
      key: `dispatchResponder:${req.auth.uid}`,
      limit: 30,
      windowSeconds: 60,
      now: Timestamp.now(),
    })
    try {
      const result = await dispatchResponderCore(adminDb, {
        reportId: parsed.data.reportId,
        responderUid: parsed.data.responderUid,
        ...(parsed.data.requestId && { requestId: parsed.data.requestId }),
        idempotencyKey: parsed.data.idempotencyKey,
        actor: {
          uid: req.auth.uid,
          claims: toAdminClaims(claims),
        },
        now: Timestamp.now(),
      })

      return result
    } catch (err: unknown) {
      if (err instanceof BantayogError) {
        throw bantayogErrorToHttps(err)
      }
      throw err
    }
  },
)
