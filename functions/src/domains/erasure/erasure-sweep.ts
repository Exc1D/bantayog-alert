import { onSchedule } from 'firebase-functions/v2/scheduler'
import { HttpsError } from 'firebase-functions/v2/https'
import { getFirestore, type Firestore } from 'firebase-admin/firestore'
import { getAuth, type Auth } from 'firebase-admin/auth'
import { getStorage, type Storage } from 'firebase-admin/storage'
import { logDimension } from '@bantayog/shared-validators'
import { streamAuditEvent } from '../ops/audit-stream.js'
import { eraseReporterDetails } from '../dispatches/responder-brief.js'
import { reportMediaFolder } from '../media/attach.js'

const log = logDimension('erasureSweep')
const STALE_EXECUTING_MS = 30 * 60 * 1000

export interface ErasureSweepInput {
  db: Firestore
  auth: Auth
  storage: Storage
  now?: () => number
}

export interface ErasureSweepResult {
  processed: number
  skippedHeld: number
  deadLettered: number
}

export async function erasureSweepCore(input: ErasureSweepInput): Promise<ErasureSweepResult> {
  const now = input.now ?? (() => Date.now())
  const result: ErasureSweepResult = { processed: 0, skippedHeld: 0, deadLettered: 0 }

  // Sequential claim: fetch one ready record (or one stale executing record).
  const readySnap = await input.db
    .collection('erasure_requests')
    .where('status', '==', 'approved_pending_anonymization')
    .where('legalHold', '!=', true)
    .limit(1)
    .get()

  const staleSnap = await input.db
    .collection('erasure_requests')
    .where('status', '==', 'executing')
    .where('executionStartedAt', '<', now() - STALE_EXECUTING_MS)
    .limit(1)
    .get()

  // Count held records for system_health observability
  const heldSnap = await input.db
    .collection('erasure_requests')
    .where('status', '==', 'approved_pending_anonymization')
    .where('legalHold', '==', true)
    .get()
  result.skippedHeld = heldSnap.size

  const candidate = readySnap.docs[0] ?? staleSnap.docs[0]
  if (!candidate) return result

  const sweepRunId = crypto.randomUUID()
  const citizenUid = candidate.data().citizenUid as string

  // Claim the record transactionally to prevent double-processing by concurrent sweeps.
  await input.db.runTransaction(async (tx) => {
    const fresh = await tx.get(candidate.ref)
    const status = fresh.data()?.status as string
    const legalHold = fresh.data()?.legalHold as boolean | undefined
    const executionStartedAt = fresh.data()?.executionStartedAt as number | undefined
    const isReady = status === 'approved_pending_anonymization' && legalHold !== true
    const isStale =
      status === 'executing' &&
      executionStartedAt != null &&
      executionStartedAt < now() - STALE_EXECUTING_MS
    if (!isReady && !isStale) {
      throw new Error('claim_lost_race')
    }
    tx.update(candidate.ref, { status: 'executing', sweepRunId, executionStartedAt: now() })
  })

  try {
    await executeErasure(input, citizenUid, candidate.ref.id)
    await candidate.ref.update({ status: 'completed', completedAt: now() })

    // Delete sentinel after Auth is gone
    await input.db.collection('erasure_active').doc(citizenUid).delete()

    void streamAuditEvent({
      eventType: 'erasure_completed',
      actorUid: 'system',
      targetDocumentId: candidate.ref.id,
      metadata: { citizenUid },
      occurredAt: now(),
    })
    result.processed++
  } catch (err: unknown) {
    const reason = err instanceof Error ? err.message : String(err)
    log({
      severity: 'ERROR',
      code: 'ERASURE_SWEEP_FAILURE',
      message: `erasure sweep failed for ${citizenUid}: ${reason}`,
      data: { citizenUid, reason },
    })

    // Re-enable Auth — citizen must not be permanently locked out by a sweep failure
    try {
      await input.auth.updateUser(citizenUid, { disabled: false })
    } catch (reEnableErr: unknown) {
      const reEnableReason =
        reEnableErr instanceof Error ? reEnableErr.message : String(reEnableErr)
      // CRITICAL: citizen is locked out and sweep failed — manual intervention required
      log({
        severity: 'CRITICAL',
        code: 'ERASURE_SWEEP_AUTH_REENABLE_FAILED',
        message: `Auth re-enable failed after erasure sweep failure for ${citizenUid}`,
        data: {
          citizenUid,
          originalError: reason,
          reEnableError: reEnableReason,
        },
      })
      await candidate.ref.update({
        status: 'dead_lettered',
        deadLetterReason: `erasure_failed_and_auth_reenable_failed: ${reason}; re-enable: ${reEnableReason}`,
        deadLetteredAt: now(),
      })
      throw new HttpsError(
        'internal',
        `auth_reenable_failed_after_erasure_failure: ${reEnableReason}`,
      )
    }

    await candidate.ref.update({
      status: 'dead_lettered',
      deadLetterReason: reason,
      deadLetteredAt: now(),
    })

    void streamAuditEvent({
      eventType: 'erasure_request_dead_lettered_with_auth_unblocked',
      actorUid: 'system',
      targetDocumentId: candidate.ref.id,
      metadata: { citizenUid, reason },
      occurredAt: now(),
    })
    result.deadLettered++
  }

  return result
}

async function executeErasure(
  input: ErasureSweepInput,
  citizenUid: string,
  requestId: string,
): Promise<void> {
  const reportCount = await eraseCitizenData(input, citizenUid, requestId)

  // Step 6: Hard-delete Firebase Auth account — LAST, non-reversible
  await input.auth.deleteUser(citizenUid)

  // Sentinel deletion happens in the caller after this function returns
  log({
    severity: 'INFO',
    code: 'ERASURE_EXECUTED',
    message: `erasure executed for ${citizenUid}`,
    data: { citizenUid, requestId, reportCount },
  })
}

/**
 * Steps 1–5: everything but the Auth account. Idempotent and resumable through
 * the reportIds and checkpoint saved on the request. Returns the report count.
 * Also used by scripts/rerun-erasures.ts.
 */
export async function eraseCitizenData(
  input: Pick<ErasureSweepInput, 'db' | 'storage'>,
  citizenUid: string,
  requestId: string,
): Promise<number> {
  const db = input.db
  const erasureRef = db.collection('erasure_requests').doc(requestId)

  const checkpointSnap = await erasureRef.get()
  const checkpointData = checkpointSnap.data()
  const checkpoint = checkpointData?.checkpoint as string | undefined

  // Step 1: Collect report IDs once and save them, so a run resumed after a
  // crash or timeout erases exactly the same reports.
  const savedReportIds = checkpointData?.reportIds as unknown
  let reportIds: string[]
  if (Array.isArray(savedReportIds)) {
    reportIds = savedReportIds.filter((id): id is string => typeof id === 'string')
  } else {
    reportIds = await findReportIdsOf(db, citizenUid)
    await erasureRef.update({ reportIds })
  }

  // Step 2: Anonymize reports (batched, idempotent)

  if (checkpoint !== 'reports_anonymized') {
    const batchSize = 400 // Firestore batch limit is 500; leave headroom
    for (let i = 0; i < reportIds.length; i += batchSize) {
      const batch = db.batch()
      const slice = reportIds.slice(i, i + batchSize)
      for (const reportId of slice) {
        const reportRef = db.collection('reports').doc(reportId)
        batch.update(reportRef, { submittedBy: 'citizen_deleted', mediaRedacted: true })
      }
      await batch.commit()
    }
    await erasureRef.update({ checkpoint: 'reports_anonymized' })
  }

  // Step 3: Null report_private PII fields (batched, idempotent)
  if (checkpoint !== 'private_nulled') {
    const batchSize = 400
    for (let i = 0; i < reportIds.length; i += batchSize) {
      const batch = db.batch()
      const slice = reportIds.slice(i, i + batchSize)
      for (const reportId of slice) {
        batch.update(db.collection('report_private').doc(reportId), {
          citizenName: null,
          rawPhone: null,
          contactPhone: null,
          gpsExact: null,
          addressText: null,
          exactLocation: null,
        })
      }
      await batch.commit()
    }
    for (const reportId of reportIds) {
      await eraseReporterDetails(db, reportId)
    }
    await deleteInboxCopies(db, citizenUid)
    await erasureRef.update({ checkpoint: 'private_nulled' })
  }

  // Step 4: Null report_contacts content (idempotent)
  if (checkpoint !== 'contacts_nulled') {
    for (const reportId of reportIds) {
      const contactSnap = await db.collection('report_contacts').doc(reportId).get()
      if (contactSnap.exists) {
        const nulled: Record<string, null> = {}
        for (const key of Object.keys(contactSnap.data() ?? {})) {
          if (key !== 'reportId') nulled[key] = null
        }
        await db.collection('report_contacts').doc(reportId).update(nulled)
      }
    }
    await erasureRef.update({ checkpoint: 'contacts_nulled' })
  }

  // Step 5: Delete Storage blobs (idempotent — deleted files are skipped)
  if (checkpoint !== 'storage_deleted') {
    const bucket = input.storage.bucket()
    for (const reportId of reportIds) {
      await deleteReportPhotos(db, bucket, reportId)
    }
    // Photos that never reached a report (see media/core.ts and media/attach.ts)
    await deleteFilesUnder(bucket, `pending/${citizenUid}/`)
    await deleteFilesUnder(bucket, `staged/${citizenUid}/`)
    await erasureRef.update({ checkpoint: 'storage_deleted' })
  }
  return reportIds.length
}

/** Only report_private records who filed a citizen report; the report itself does not. */
async function findReportIdsOf(db: Firestore, citizenUid: string): Promise<string[]> {
  const snap = await db.collection('report_private').where('reporterUid', '==', citizenUid).get()
  return snap.docs.map((d) => d.id)
}

/** The raw submission keeps its own copy of the phone number and exact location. */
async function deleteInboxCopies(db: Firestore, citizenUid: string): Promise<void> {
  const snap = await db.collection('report_inbox').where('reporterUid', '==', citizenUid).get()
  for (const doc of snap.docs) {
    await doc.ref.delete()
  }
}

type Bucket = ReturnType<Storage['bucket']>

async function deleteFilesUnder(bucket: Bucket, prefix: string): Promise<void> {
  const [files] = await bucket.getFiles({ prefix })
  for (const file of files) {
    await file.delete()
  }
}

// Each media doc names its photo's path, which stays right even if the report
// later moved municipality; the folder sweep catches any photo without a doc.
async function deleteReportPhotos(db: Firestore, bucket: Bucket, reportId: string): Promise<void> {
  const reportRef = db.collection('reports').doc(reportId)
  const media = await reportRef.collection('media').get()
  for (const doc of media.docs) {
    const storagePath = doc.get('storagePath') as unknown
    if (typeof storagePath === 'string') {
      await bucket.file(storagePath).delete({ ignoreNotFound: true })
    }
    await doc.ref.delete()
  }
  const municipalityId = (await reportRef.get()).get('municipalityId') as unknown
  if (typeof municipalityId === 'string') {
    await deleteFilesUnder(bucket, reportMediaFolder(municipalityId, reportId))
  }
}

export const erasureSweep = onSchedule(
  { schedule: 'every 15 minutes', region: 'asia-southeast1' },
  async () => {
    await erasureSweepCore({ db: getFirestore(), auth: getAuth(), storage: getStorage() })
  },
)
