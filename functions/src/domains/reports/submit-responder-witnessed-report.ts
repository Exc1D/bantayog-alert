import { onCall, type CallableRequest, HttpsError } from 'firebase-functions/v2/https'
import { type Firestore, Timestamp, type Transaction } from 'firebase-admin/firestore'
import { z } from 'zod'
import { BantayogError, BantayogErrorCode } from '@bantayog/shared-validators'
import { adminDb } from '../../admin-init.js'
import { withIdempotency } from '../../idempotency/guard.js'
import { bantayogErrorToHttps, requireAuth } from '../shared/https-error.js'
import { enforceRateLimit } from '../shared/enforce-rate-limit.js'
import { randomBytes, createHash, randomInt } from 'node:crypto'
import { shouldEnforceAppCheck } from '../shared/app-check-config.js'
import { readActiveAssignedDispatch } from '../dispatches/assigned-dispatch.js'
import { canClaimPendingMedia } from '../media/attach.js'

const submitResponderWitnessedReportSchema = z
  .object({
    /** Older app builds only. What someone saw does not depend on having a job. */
    dispatchId: z.string().min(1).max(128).optional(),
    reportType: z.enum([
      'flood',
      'fire',
      'earthquake',
      'typhoon',
      'landslide',
      'storm_surge',
      'medical',
      'accident',
      'structural',
      'security',
      'other',
    ]),
    description: z.string().min(1).max(5000),
    severity: z.enum(['low', 'medium', 'high']),
    publicLocation: z
      .object({
        lat: z.number().min(-90).max(90),
        lng: z.number().min(-180).max(180),
      })
      .strict(),
    /** Older app builds only; the URL pointed at a private object nobody could open. */
    photoUrl: z.url().optional(),
    /** The responder's photo upload (requestUploadUrl); attached once it is stripped. */
    photoUploadId: z.uuid().optional(),
    idempotencyKey: z.uuid(),
  })
  .strict()

export interface SubmitResponderWitnessedReportCoreDeps {
  dispatchId?: string
  reportType: string
  description: string
  severity: 'low' | 'medium' | 'high'
  publicLocation: { lat: number; lng: number }
  photoUrl?: string
  photoUploadId?: string
  idempotencyKey: string
  actor: { uid: string; claims: { role: string; municipalityId?: string; agencyId?: string } }
  now: Timestamp
}

export function generatePublicRef(): string {
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789'
  return Array.from({ length: 8 }, () => chars[randomInt(chars.length)]).join('')
}

/** The town and agency of the job they are on, or of the account when they have none. */
async function sentFor(
  db: Firestore,
  tx: Transaction,
  { dispatchId, actor }: Pick<SubmitResponderWitnessedReportCoreDeps, 'dispatchId' | 'actor'>,
): Promise<{ municipalityId: string; agencyId: string }> {
  const { municipalityId, agencyId } = dispatchId
    ? (await readActiveAssignedDispatch(db, tx, dispatchId, actor.uid)).assignedTo
    : actor.claims
  if (!municipalityId || !agencyId) {
    throw new BantayogError(
      BantayogErrorCode.FAILED_PRECONDITION,
      'This account has no town or agency',
    )
  }
  return { municipalityId, agencyId }
}

export async function submitResponderWitnessedReportCore(
  db: Firestore,
  deps: SubmitResponderWitnessedReportCoreDeps,
): Promise<{ reportId: string; publicTrackingRef: string }> {
  const {
    reportType,
    description,
    severity,
    publicLocation,
    photoUrl,
    idempotencyKey,
    actor,
    now,
  } = deps

  const { now: _now, ...idempotentPayload } = deps

  const { result } = await withIdempotency(
    db,
    {
      key: `submitResponderWitnessedReport:${actor.uid}:${idempotencyKey}`,
      payload: idempotentPayload,
      now: () => now.toMillis(),
    },
    async () => {
      await enforceRateLimit(db, {
        key: `submitResponderWitnessedReport:${actor.uid}`,
        limit: 30,
        windowSeconds: 60,
        now,
      })

      return db.runTransaction(async (tx) => {
        const { municipalityId, agencyId } = await sentFor(db, tx, deps)
        const { photoUploadId } = deps
        const photoRef = photoUploadId ? db.collection('pending_media').doc(photoUploadId) : null
        const photoSnap = photoRef ? await tx.get(photoRef) : null
        const claimPhoto = photoRef !== null && canClaimPendingMedia(photoSnap?.data(), actor.uid)

        const reportId = db.collection('reports').doc().id
        const publicRef = generatePublicRef()
        const nowMs = now.toMillis()
        const correlationId = crypto.randomUUID()
        const mediaRef = photoUploadId ?? photoUrl

        tx.set(db.collection('reports').doc(reportId), {
          reportId,
          municipalityId,
          barangayId: 'unknown',
          reporterRole: 'responder',
          reportType,
          severity,
          status: 'new',
          publicLocation,
          mediaRefs: mediaRef ? [mediaRef] : [],
          description,
          submittedAt: nowMs,
          retentionExempt: false,
          visibilityClass: 'internal',
          visibility: { scope: 'municipality', sharedWith: [] },
          source: 'responder_witness',
          hasPhotoAndGPS: !!mediaRef,
          witnessPriorityFlag: true,
          schemaVersion: 1,
          municipalityLabel: municipalityId,
          correlationId,
        })

        tx.set(db.collection('report_private').doc(reportId), {
          municipalityId,
          reporterUid: actor.uid,
          isPseudonymous: false,
          publicTrackingRef: publicRef,
          createdAt: nowMs,
          schemaVersion: 1,
        })

        tx.set(db.collection('report_ops').doc(reportId), {
          municipalityId,
          status: 'new',
          severity,
          createdAt: nowMs,
          agencyIds: [agencyId],
          activeResponderCount: 0,
          requiresLocationFollowUp: false,
          witnessPriorityFlag: true,
          visibility: { scope: 'municipality', sharedWith: [] },
          updatedAt: nowMs,
          schemaVersion: 1,
        })

        tx.set(db.collection('report_lookup').doc(publicRef), {
          publicTrackingRef: publicRef,
          reportId,
          tokenHash: createHash('sha256').update(randomBytes(32)).digest('hex'),
          expiresAt: nowMs + 365 * 24 * 60 * 60 * 1000,
          createdAt: nowMs,
          schemaVersion: 1,
        })

        tx.set(db.collection('report_events').doc(), {
          reportId,
          from: null,
          to: 'new',
          actor: actor.uid,
          actorRole: 'responder',
          at: nowMs,
          correlationId,
          schemaVersion: 1,
        })

        tx.set(db.collection('admin_notifications').doc(), {
          type: 'responder_witness_report',
          reportId,
          responderUid: actor.uid,
          agencyId,
          municipalityId,
          createdAt: nowMs,
          read: false,
          schemaVersion: 1,
        })

        if (photoRef && claimPhoto) {
          // The report's half of pending_media; see domains/media/attach.ts.
          tx.set(
            photoRef,
            { reportId, municipalityId, reporterUid: actor.uid, claimedAt: nowMs },
            { merge: true },
          )
        }

        return { reportId, publicTrackingRef: publicRef }
      })
    },
  )

  return result
}

export const submitResponderWitnessedReport = onCall(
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

    const parsed = submitResponderWitnessedReportSchema.safeParse(request.data)
    if (!parsed.success) throw new HttpsError('invalid-argument', 'malformed payload')

    try {
      return await submitResponderWitnessedReportCore(adminDb, {
        ...(parsed.data.dispatchId !== undefined ? { dispatchId: parsed.data.dispatchId } : {}),
        reportType: parsed.data.reportType,
        description: parsed.data.description,
        severity: parsed.data.severity,
        publicLocation: parsed.data.publicLocation,
        ...(parsed.data.photoUrl !== undefined ? { photoUrl: parsed.data.photoUrl } : {}),
        ...(parsed.data.photoUploadId !== undefined
          ? { photoUploadId: parsed.data.photoUploadId }
          : {}),
        idempotencyKey: parsed.data.idempotencyKey,
        actor: {
          uid: actor.uid,
          claims: actor.claims as { role: string; municipalityId?: string; agencyId?: string },
        },
        now: Timestamp.now(),
      })
    } catch (err: unknown) {
      if (err instanceof BantayogError) throw bantayogErrorToHttps(err)
      throw err
    }
  },
)
