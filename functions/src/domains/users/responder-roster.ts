import { onCall, type CallableRequest, HttpsError } from 'firebase-functions/v2/https'
// fallow-ignore-next-line code-duplication
import { Firestore, Timestamp, FieldPath } from 'firebase-admin/firestore'
// fallow-ignore-next-line code-duplication
import { z } from 'zod'
// fallow-ignore-next-line code-duplication
import { BantayogError, BantayogErrorCode, logDimension } from '@bantayog/shared-validators'
// fallow-ignore-next-line code-duplication
import { adminAuth, adminDb } from '../../admin-init.js'
// fallow-ignore-next-line code-duplication
import { withIdempotency } from '../../idempotency/guard.js'
// fallow-ignore-next-line code-duplication
import { enforceRateLimit } from '../shared/enforce-rate-limit.js'
// fallow-ignore-next-line code-duplication
import { bantayogErrorToHttps, requireAuth } from '../shared/https-error.js'
// fallow-ignore-next-line code-duplication
import { shouldEnforceAppCheck } from '../shared/app-check-config.js'
import {
  ADMIN_ROLES,
  managesResponder,
  toAdminClaims,
  type AdminClaims,
} from '../dispatches/dispatch-scope.js'

const log = logDimension('responderRoster')

const responderStatusSchema = z
  .object({
    uid: z.string().min(1).max(128),
    idempotencyKey: z.uuid(),
  })
  .strict()

const AVAILABILITY_STATUSES = ['available', 'unavailable', 'off_duty'] as const

const bulkAvailabilityOverrideSchema = z
  .object({
    uids: z.array(z.string().min(1).max(128)).min(1).max(50),
    status: z.enum(AVAILABILITY_STATUSES),
    idempotencyKey: z.uuid(),
  })
  .strict()

type ResponderAccountStatus = 'active' | 'suspended' | 'revoked'

interface AccountStatusDeps {
  uid: string
  idempotencyKey: string
  actor: { uid: string; claims: AdminClaims }
  now: Timestamp
  targetStatus: ResponderAccountStatus
}

interface ResponderStatusDoc {
  agencyId?: string
  municipalityId?: string | null
  mfaEnrolled?: unknown
}

function buildResponderStatusClaims(
  responder: ResponderStatusDoc,
  targetStatus: ResponderAccountStatus,
  nowMillis: number,
) {
  const municipalityId =
    typeof responder.municipalityId === 'string' && responder.municipalityId.length > 0
      ? responder.municipalityId
      : null

  return {
    role: 'responder' as const,
    accountStatus: targetStatus,
    ...(typeof responder.agencyId === 'string' && { agencyId: responder.agencyId }),
    ...(municipalityId && { municipalityId }),
    ...(municipalityId && { permittedMunicipalityIds: [municipalityId] }),
    mfaEnrolled: typeof responder.mfaEnrolled === 'boolean' ? responder.mfaEnrolled : false,
    lastClaimIssuedAt: nowMillis,
  }
}

async function syncResponderAuthStatus(
  db: Firestore,
  uid: string,
  targetStatus: ResponderAccountStatus,
  nowMillis: number,
) {
  const responderSnap = await db.collection('responders').doc(uid).get()
  if (!responderSnap.exists) {
    throw new BantayogError(BantayogErrorCode.NOT_FOUND, `Responder '${uid}' not found`)
  }

  await adminAuth.setCustomUserClaims(
    uid,
    buildResponderStatusClaims(responderSnap.data() as ResponderStatusDoc, targetStatus, nowMillis),
  )
  await adminAuth.revokeRefreshTokens(uid)
}

async function setResponderAccountStatusCore(
  db: Firestore,
  deps: AccountStatusDeps,
): Promise<{ uid: string; status: ResponderAccountStatus }> {
  const { uid, idempotencyKey, actor, now, targetStatus } = deps

  const { now: _now, targetStatus: _targetStatus, ...idempotentPayload } = deps

  const nowMillis = now.toMillis()
  const { result } = await withIdempotency(
    db,
    {
      key: `${targetStatus}Responder:${actor.uid}:${idempotencyKey}`,
      payload: idempotentPayload,
      now: () => nowMillis,
    },
    async () => {
      await enforceRateLimit(db, {
        key: `${targetStatus}Responder:${actor.uid}`,
        limit: 60,
        windowSeconds: 60,
        now,
      })

      return db.runTransaction(async (tx) => {
        const responderRef = db.collection('responders').doc(uid)
        const responderSnap = await tx.get(responderRef)

        if (!responderSnap.exists) {
          throw new BantayogError(BantayogErrorCode.NOT_FOUND, `Responder '${uid}' not found`)
        }

        const responder = responderSnap.data() as {
          agencyId?: string
          municipalityId?: string
          accountStatus?: string
        }

        if (!managesResponder(actor.claims, responder)) {
          throw new BantayogError(BantayogErrorCode.FORBIDDEN, 'Responder is not one of yours')
        }

        if (responder.accountStatus === targetStatus) {
          return { uid, status: targetStatus }
        }
        // A pause can be undone. Removing someone is final.
        if (targetStatus === 'active' && responder.accountStatus !== 'suspended') {
          throw new BantayogError(
            BantayogErrorCode.FAILED_PRECONDITION,
            'Only a paused account can be turned back on',
          )
        }

        tx.update(responderRef, {
          accountStatus: targetStatus,
          availabilityStatus: 'off_duty',
          updatedAt: now.toMillis(),
        })

        log({
          severity: 'INFO',
          code: 'responder.status_changed',
          message: `Responder ${uid} status changed to ${targetStatus}`,
          data: {
            uid,
            fromStatus: responder.accountStatus,
            toStatus: targetStatus,
            actorUid: actor.uid,
          },
        })

        return { uid, status: targetStatus }
      })
    },
  )

  await syncResponderAuthStatus(db, uid, targetStatus, nowMillis)

  return result
}

function createResponderStatusCallable(targetStatus: ResponderAccountStatus) {
  return onCall(
    {
      region: 'asia-southeast1',
      enforceAppCheck: shouldEnforceAppCheck(),
      maxInstances: 10,
      timeoutSeconds: 10,
    },
    async (request: CallableRequest<unknown>) => {
      const actor = requireAuth(request, ADMIN_ROLES)

      const parsed = responderStatusSchema.safeParse(request.data)
      if (!parsed.success) throw new HttpsError('invalid-argument', 'malformed payload')

      try {
        return await setResponderAccountStatusCore(adminDb, {
          uid: parsed.data.uid,
          idempotencyKey: parsed.data.idempotencyKey,
          actor: {
            uid: actor.uid,
            claims: toAdminClaims(actor.claims),
          },
          now: Timestamp.now(),
          targetStatus,
        })
      } catch (err: unknown) {
        if (err instanceof BantayogError) throw bantayogErrorToHttps(err)
        throw err
      }
    },
  )
}

export const suspendResponder = createResponderStatusCallable('suspended')

export const reinstateResponder = createResponderStatusCallable('active')

export const revokeResponder = createResponderStatusCallable('revoked')

interface BulkAvailabilityOverrideDeps {
  uids: string[]
  status: string
  idempotencyKey: string
  actor: { uid: string; claims: AdminClaims }
  now: Timestamp
}

async function bulkAvailabilityOverrideCore(
  db: Firestore,
  deps: BulkAvailabilityOverrideDeps,
): Promise<{ updated: number; skipped: number; skippedUids: string[] }> {
  const { uids, status, idempotencyKey, actor, now } = deps

  const { now: _now, ...idempotentPayload } = deps

  const { result } = await withIdempotency(
    db,
    {
      key: `bulkAvailabilityOverride:${actor.uid}:${idempotencyKey}`,
      payload: idempotentPayload,
      now: () => now.toMillis(),
    },
    async () => {
      // fallow-ignore-next-line code-duplication
      await enforceRateLimit(db, {
        key: `bulkAvailabilityOverride:${actor.uid}`,
        limit: 5,
        windowSeconds: 60,
        now,
      })

      const batch = db.batch()
      let updated = 0
      const skippedUids: string[] = []

      // Firestore 'in' queries support up to 10 values per chunk
      const CHUNK_SIZE = 10
      for (let i = 0; i < uids.length; i += CHUNK_SIZE) {
        const chunk = uids.slice(i, i + CHUNK_SIZE)
        const chunkSnap = await db
          .collection('responders')
          .where(FieldPath.documentId(), 'in', chunk)
          .get()

        const foundUids = new Set(chunkSnap.docs.map((d) => d.id))
        for (const uid of chunk) {
          if (!foundUids.has(uid)) {
            skippedUids.push(uid)
          }
        }

        for (const doc of chunkSnap.docs) {
          const data = doc.data() as { agencyId?: string; municipalityId?: string }
          if (!managesResponder(actor.claims, data)) {
            skippedUids.push(doc.id)
            continue
          }

          batch.update(doc.ref, {
            availabilityStatus: status,
            updatedAt: now.toMillis(),
          })
          updated++
        }
      }

      if (skippedUids.length > 0) {
        throw new BantayogError(
          BantayogErrorCode.FORBIDDEN,
          `${String(skippedUids.length)} responder(s) not found or belong to a different agency`,
          {
            skippedUids,
          },
        )
      }

      await batch.commit()

      log({
        severity: 'INFO',
        code: 'responder.bulk_availability_override',
        message: `Bulk availability override updated ${String(updated)} responders`,
        data: {
          requested: uids.length,
          updated,
          status,
          actorUid: actor.uid,
        },
      })

      return { updated, skipped: skippedUids.length, skippedUids }
    },
  )

  return result
}

// fallow-ignore-next-line code-duplication
export const bulkAvailabilityOverride = onCall(
  {
    region: 'asia-southeast1',
    enforceAppCheck: shouldEnforceAppCheck(),
    maxInstances: 10,
    timeoutSeconds: 10,
  },
  async (request: CallableRequest<unknown>) => {
    const actor = requireAuth(request, ADMIN_ROLES)

    const parsed = bulkAvailabilityOverrideSchema.safeParse(request.data)
    if (!parsed.success) throw new HttpsError('invalid-argument', 'malformed payload')

    try {
      return await bulkAvailabilityOverrideCore(adminDb, {
        uids: parsed.data.uids,
        status: parsed.data.status,
        idempotencyKey: parsed.data.idempotencyKey,
        actor: {
          uid: actor.uid,
          claims: toAdminClaims(actor.claims),
        },
        now: Timestamp.now(),
      })
    } catch (err: unknown) {
      if (err instanceof BantayogError) throw bantayogErrorToHttps(err)
      throw err
    }
  },
)
