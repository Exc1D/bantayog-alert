import { Firestore, Timestamp } from 'firebase-admin/firestore'
import { onCall, HttpsError } from 'firebase-functions/v2/https'
import { z } from 'zod'
import { BantayogError, BantayogErrorCode, canonicalPayloadHash } from '@bantayog/shared-validators'
import { adminDb } from '../../admin-init.js'
import { requireActiveAccount } from '../shared/active-account.js'
import { withIdempotency } from '../../idempotency/guard.js'
import { shouldEnforceAppCheck } from '../shared/app-check-config.js'
import { notifyReassignedResponder } from './notify-reassigned-responder.js'
import { bantayogErrorToHttps } from '../shared/https-error.js'
import { readHandOver, tellReplaced, writeHandOver } from './hand-over.js'
import {
  ADMIN_ROLES,
  managesDispatch,
  managesResponder,
  sentByProvince,
  toAdminClaims,
  type AdminClaims,
} from './dispatch-scope.js'

const TERMINAL_ESCALATION_STATUSES = new Set(['resolved', 'cancelled', 'superseded'])

const InputSchema = z
  .object({
    dispatchId: z.string().min(1).max(128),
    newResponderUid: z.string().min(1).max(128),
    idempotencyKey: z.uuid(),
  })
  .strict()

export interface EscalateDispatchCoreDeps {
  dispatchId: string
  newResponderUid: string
  idempotencyKey: string
  actor: {
    uid: string
    claims: AdminClaims
  }
  now: Timestamp
}

export async function escalateDispatchCore(db: Firestore, deps: EscalateDispatchCoreDeps) {
  const correlationId = crypto.randomUUID()
  const parsed = InputSchema.parse({
    dispatchId: deps.dispatchId,
    newResponderUid: deps.newResponderUid,
    idempotencyKey: deps.idempotencyKey,
  })

  const { now: _now, ...idempotentPayload } = deps
  const idempotencyPayloadHash = await canonicalPayloadHash(
    JSON.parse(JSON.stringify(idempotentPayload)) as unknown,
  )
  // fallow-ignore-next-line code-duplication
  const { result } = await withIdempotency(
    db,
    {
      key: `escalateDispatch:${deps.actor.uid}:${deps.idempotencyKey}`,
      payload: idempotentPayload,
      now: () => deps.now.toMillis(),
    },
    // FCM send, notification event, and retry-queue enqueue live inside the
    // idempotent operation so a cached-result retry cannot double-send.
    async () => {
      // fallow-ignore-next-line complexity
      const { handOver, ...txResult } = await db.runTransaction(async (tx) => {
        const dispatchRef = db.collection('dispatches').doc(parsed.dispatchId)
        const dispatchSnap = await tx.get(dispatchRef)
        if (!dispatchSnap.exists) {
          throw new BantayogError(BantayogErrorCode.NOT_FOUND, 'Dispatch not found')
        }

        const dispatch = dispatchSnap.data() as {
          municipalityId?: string
          assignedTo?: { uid: string; agencyId: string; municipalityId: string }
          status?: string
          reportId?: string
        }

        if (dispatch.status !== undefined && TERMINAL_ESCALATION_STATUSES.has(dispatch.status)) {
          throw new BantayogError(
            BantayogErrorCode.FAILED_PRECONDITION,
            `cannot escalate a ${dispatch.status} dispatch`,
          )
        }

        if (!managesDispatch(deps.actor.claims, dispatch)) {
          throw new BantayogError(BantayogErrorCode.FORBIDDEN, 'not one of your dispatches')
        }

        // Verify new responder is active
        const responderRef = db.collection('responders').doc(parsed.newResponderUid)
        const responderSnap = await tx.get(responderRef)
        if (!responderSnap.exists) {
          throw new BantayogError(BantayogErrorCode.NOT_FOUND, 'responder not found')
        }
        const responder = responderSnap.data() as {
          accountStatus?: string
          availabilityStatus?: string
          agencyId?: string
          municipalityId?: string
        }
        if (responder.accountStatus !== 'active') {
          throw new BantayogError(BantayogErrorCode.FAILED_PRECONDITION, 'responder is not active')
        }
        if (responder.availabilityStatus !== 'available') {
          throw new BantayogError(
            BantayogErrorCode.FAILED_PRECONDITION,
            'responder is not available',
          )
        }
        if (!managesResponder(deps.actor.claims, responder)) {
          throw new BantayogError(BantayogErrorCode.FORBIDDEN, 'responder is not one of yours')
        }

        if (dispatch.assignedTo?.uid === parsed.newResponderUid) {
          throw new BantayogError(
            BantayogErrorCode.FAILED_PRECONDITION,
            'responder already notified',
          )
        }

        const handOver = await readHandOver(tx, db, {
          fromRef: dispatchRef,
          from: dispatch,
          toUid: parsed.newResponderUid,
          at: deps.now.toMillis(),
        })
        const to = {
          uid: parsed.newResponderUid,
          agencyId: responder.agencyId ?? '',
          municipalityId: responder.municipalityId ?? '',
        }
        const actorRole = deps.actor.claims.role ?? 'municipal_admin'
        writeHandOver(tx, db, handOver, {
          to,
          at: deps.now.toMillis(),
          reason: 'admin_override',
          correlationId,
          actorUid: deps.actor.uid,
          actorRole,
          sentBy: {
            dispatchedBy: deps.actor.uid,
            dispatchedByRole: actorRole === 'agency_admin' ? 'agency_admin' : 'municipal_admin',
            ...sentByProvince(deps.actor.claims),
            idempotencyKey: deps.idempotencyKey,
            idempotencyPayloadHash,
          },
        })

        return {
          dispatchId: handOver.toRef.id,
          status: 'pending' as const,
          reportId: dispatch.reportId ?? '',
          responder: to,
          correlationId,
          handOver,
        }
      })
      await tellReplaced(handOver)

      // Key off idempotencyKey (stable across retries), not correlationId
      // (regenerated per invocation), so a retry after partial failure
      // overwrites rather than duplicates these records.
      const notification = await notifyReassignedResponder(db, {
        key: parsed.idempotencyKey,
        dispatchId: txResult.dispatchId,
        reportId: txResult.reportId,
        responder: txResult.responder,
        correlationId: txResult.correlationId,
        nowMillis: deps.now.toMillis(),
      })

      return { ...txResult, ...notification }
    },
  )

  return result
}

export const escalateDispatch = onCall(
  {
    region: 'asia-southeast1',
    enforceAppCheck: shouldEnforceAppCheck(),
    maxInstances: 100,
  },
  async (req) => {
    if (!req.auth) throw new HttpsError('unauthenticated', 'sign-in required')
    const claims = req.auth.token as Record<string, unknown> | null
    if (!claims) throw new HttpsError('unauthenticated', 'token required')
    const role = claims.role as string | undefined
    if (!(ADMIN_ROLES as readonly unknown[]).includes(role)) {
      throw new HttpsError('permission-denied', 'admin required')
    }
    if (claims.accountStatus !== 'active') {
      throw new HttpsError('permission-denied', 'account not active')
    }
    await requireActiveAccount(adminDb, req.auth.uid)
    const parsed = InputSchema.safeParse(req.data)
    if (!parsed.success) throw new HttpsError('invalid-argument', 'malformed payload')

    try {
      return await escalateDispatchCore(adminDb, {
        dispatchId: parsed.data.dispatchId,
        newResponderUid: parsed.data.newResponderUid,
        idempotencyKey: parsed.data.idempotencyKey,
        actor: { uid: req.auth.uid, claims: toAdminClaims(claims) },
        now: Timestamp.now(),
      })
    } catch (err: unknown) {
      if (err instanceof BantayogError) throw bantayogErrorToHttps(err)
      throw err
    }
  },
)
