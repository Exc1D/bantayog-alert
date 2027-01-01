import { onCall, type CallableRequest, HttpsError } from 'firebase-functions/v2/https'
import { Timestamp } from 'firebase-admin/firestore'
import { z } from 'zod'
import {
  BantayogError,
  BantayogErrorCode,
  type DispatchDoc,
  invalidTransitionError,
} from '@bantayog/shared-validators'
import { adminDb } from '../../admin-init.js'
import { IdempotencyMismatchError, withIdempotency } from '../../idempotency/guard.js'
import { bantayogErrorToHttps, requireAuth } from '../shared/https-error.js'
import { enforceRateLimit } from '../shared/enforce-rate-limit.js'
import { shouldEnforceAppCheck } from '../shared/app-check-config.js'
import { getResponderCallableCorsOrigins } from '../shared/callable-config.js'

const declineDispatchRequestSchema = z
  .object({
    dispatchId: z.string().min(1).max(128),
    declineReason: z.string().trim().min(1).max(200),
    idempotencyKey: z.uuid(),
  })
  .strict()

export interface DeclineDispatchCoreDeps {
  dispatchId: string
  declineReason: string
  idempotencyKey: string
  actor: { uid: string; claims: { role: string; municipalityId?: string } }
  /** The admin who heard it on the radio, when they did not tap it themselves. */
  toldBy?: { uid: string; role: string }
  now: Timestamp
}

function hasValidAssignedResponder(
  assignedTo: unknown,
): assignedTo is { uid: string; agencyId: string; municipalityId: string } {
  if (!assignedTo || typeof assignedTo !== 'object') {
    return false
  }

  const candidate = assignedTo as {
    uid?: unknown
    agencyId?: unknown
    municipalityId?: unknown
  }

  return (
    typeof candidate.uid === 'string' &&
    candidate.uid.length > 0 &&
    typeof candidate.agencyId === 'string' &&
    candidate.agencyId.length > 0 &&
    typeof candidate.municipalityId === 'string' &&
    candidate.municipalityId.length > 0
  )
}

export async function declineDispatchCore(
  db: FirebaseFirestore.Firestore,
  deps: DeclineDispatchCoreDeps,
): Promise<{ status: 'declined' }> {
  const { dispatchId, declineReason, idempotencyKey, actor, now } = deps
  const by = deps.toldBy ?? { uid: actor.uid, role: actor.claims.role }
  const normalizedDeclineReason = declineReason.trim()
  if (!normalizedDeclineReason) {
    throw new BantayogError(BantayogErrorCode.INVALID_ARGUMENT, 'declineReason required')
  }
  const correlationId = crypto.randomUUID()

  const { now: _now, ...idempotentPayload } = {
    ...deps,
    declineReason: normalizedDeclineReason,
  }

  const { result } = await withIdempotency(
    db,
    {
      key: `declineDispatch:${actor.uid}:${idempotencyKey}`,
      payload: idempotentPayload,
      now: () => now.toMillis(),
    },
    async () => {
      await enforceRateLimit(db, {
        key: `decline::${actor.uid}`,
        limit: 30,
        windowSeconds: 60,
        now,
        updatedAt: now.toMillis(),
      })

      return db.runTransaction(async (transaction) => {
        const dispatchRef = db.collection('dispatches').doc(dispatchId)
        const dispatchSnap = await transaction.get(dispatchRef)

        if (!dispatchSnap.exists) {
          throw new BantayogError(BantayogErrorCode.NOT_FOUND, 'Dispatch not found')
        }

        const dispatch = dispatchSnap.data() as DispatchDoc
        const assignedTo = hasValidAssignedResponder(
          (dispatch as { assignedTo?: unknown }).assignedTo,
        )
          ? (dispatch as { assignedTo: { uid: string; agencyId: string; municipalityId: string } })
              .assignedTo
          : null

        if (actor.claims.role !== 'responder' || assignedTo?.uid !== actor.uid) {
          throw new BantayogError(
            BantayogErrorCode.FORBIDDEN,
            'Only assigned responder can decline',
          )
        }

        if (dispatch.status !== 'pending') {
          throw invalidTransitionError(dispatch.status, 'declined', {
            code: BantayogErrorCode.INVALID_STATUS_TRANSITION,
          })
        }

        transaction.update(dispatchRef, {
          status: 'declined',
          declineReason: normalizedDeclineReason,
          statusUpdatedAt: now.toMillis(),
          lastStatusAt: now.toMillis(),
        })

        transaction.set(db.collection('dispatch_events').doc(), {
          type: 'status_changed',
          dispatchId,
          reportId: dispatch.reportId,
          from: dispatch.status,
          to: 'declined',
          responderUid: actor.uid,
          actorUid: by.uid,
          actorRole: by.role,
          agencyId: assignedTo.agencyId,
          municipalityId: assignedTo.municipalityId,
          reason: normalizedDeclineReason,
          at: now.toMillis(),
          correlationId,
          schemaVersion: 1,
        })

        // Heard on the radio, so nothing says that the alert reached their phone.
        if (!deps.toldBy) {
          transaction.set(db.collection('dispatch_events').doc(), {
            type: 'notification_delivered',
            dispatchId,
            responderUid: actor.uid,
            agencyId: assignedTo.agencyId,
            municipalityId: assignedTo.municipalityId,
            action: 'declined',
            at: now.toMillis(),
            correlationId,
            schemaVersion: 1,
          })
        }

        return { status: 'declined' as const }
      })
    },
  )

  return result
}

async function declineDispatchHandler(request: CallableRequest<unknown>) {
  const actor = requireAuth(request, ['responder'])
  if (actor.claims.accountStatus !== 'active') {
    throw new HttpsError('permission-denied', 'account is not active')
  }
  const parsed = declineDispatchRequestSchema.safeParse(request.data)
  if (!parsed.success) throw new HttpsError('invalid-argument', 'malformed payload')

  try {
    return await declineDispatchCore(adminDb, {
      dispatchId: parsed.data.dispatchId,
      declineReason: parsed.data.declineReason,
      idempotencyKey: parsed.data.idempotencyKey,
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
    if (error instanceof IdempotencyMismatchError) {
      throw new HttpsError('already-exists', 'duplicate request with different payload')
    }
    throw error
  }
}

export const declineDispatch = onCall(
  {
    region: 'asia-southeast1',
    enforceAppCheck: shouldEnforceAppCheck(),
    maxInstances: 10,
    cors: getResponderCallableCorsOrigins(),
    timeoutSeconds: 10,
  },
  declineDispatchHandler,
)
