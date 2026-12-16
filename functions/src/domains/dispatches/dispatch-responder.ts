import { onCall, type CallableRequest, HttpsError } from 'firebase-functions/v2/https'
import { Timestamp } from 'firebase-admin/firestore'
import { z } from 'zod'
import {
  BantayogError,
  BantayogErrorCode,
  canonicalPayloadHash,
  logEvent,
} from '@bantayog/shared-validators'
import { adminDb, rtdb as adminRtdb } from '../../admin-init.js'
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
import type { Database } from 'firebase-admin/database'
import { writeDispatchDocs } from './dispatch-responder-writes.js'
import { readResponderBrief } from './responder-brief.js'

const InputSchema = z
  .object({
    reportId: z.string().min(1).max(128),
    responderUid: z.string().min(1).max(128),
    idempotencyKey: z.uuid(),
  })
  .strict()

const DEADLINE_BY_SEVERITY: Record<'critical' | 'high' | 'low' | 'medium', number> = {
  critical: 5 * 60 * 1_000,
  high: 5 * 60 * 1_000,
  medium: 15 * 60 * 1_000,
  low: 30 * 60 * 1_000,
}

function isValidSeverity(s: unknown): s is keyof typeof DEADLINE_BY_SEVERITY {
  return typeof s === 'string' && Object.hasOwn(DEADLINE_BY_SEVERITY, s)
}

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
  rtdb: Database,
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
      if (!deps.actor.claims.municipalityId) {
        throw new BantayogError(BantayogErrorCode.INVALID_ARGUMENT, 'municipalityId is required')
      }

      const dispatchResult = await db.runTransaction(async (tx) => {
        const reportRef = db.collection('reports').doc(deps.reportId)
        const responderRef = db.collection('responders').doc(deps.responderUid)

        const { report, responder, from } = await validateDispatchTransaction({
          tx,
          rtdb,
          deps,
          reportRef,
          responderRef,
        })

        // Last read of the transaction: every write below must come after it.
        const brief = await readResponderBrief(tx, db, deps.reportId)

        const severity = isValidSeverity(report.severityDerived) ? report.severityDerived : 'medium'
        const deadlineMs = DEADLINE_BY_SEVERITY[severity]

        const dispatchId = deps.reportId + '_' + deps.responderUid
        const dispatchRef = db.collection('dispatches').doc(dispatchId)

        const reportEvRef = db.collection('report_events').doc()
        const dispatchEvRef = db.collection('dispatch_events').doc()

        writeDispatchDocs({
          tx,
          deps,
          dispatchRef,
          reportRef,
          reportEvRef,
          dispatchEvRef,
          responder,
          deadlineMs,
          correlationId,
          idempotencyPayloadHash,
          from,
          to: 'assigned',
          brief,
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
            severity_report: severity,
          },
        })

        return {
          dispatchId,
          status: 'pending' as const,
          reportId: deps.reportId,
          correlationId,
          responder,
        }
      })

      const fcm = await sendFcmToResponder({
        uid: deps.responderUid,
        title: 'New dispatch',
        body: `Report ${deps.reportId.slice(0, 8)} — see app for details`,
        data: {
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
    if (claims.role !== 'municipal_admin' && claims.role !== 'provincial_superadmin') {
      throw new HttpsError('permission-denied', 'municipal_admin or provincial_superadmin required')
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
      const result = await dispatchResponderCore(adminDb, adminRtdb, {
        reportId: parsed.data.reportId,
        responderUid: parsed.data.responderUid,
        idempotencyKey: parsed.data.idempotencyKey,
        actor: {
          uid: req.auth.uid,
          claims: {
            role: claims.role,
            ...(typeof claims.municipalityId === 'string'
              ? { municipalityId: claims.municipalityId }
              : {}),
            ...(Array.isArray(claims.permittedMunicipalityIds) &&
            claims.permittedMunicipalityIds.length > 0
              ? {
                  permittedMunicipalityIds: claims.permittedMunicipalityIds.filter(
                    (id): id is string => typeof id === 'string',
                  ),
                }
              : {}),
          },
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
