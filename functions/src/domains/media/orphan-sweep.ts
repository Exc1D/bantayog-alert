import { onSchedule } from 'firebase-functions/v2/scheduler'
import { getFirestore, type Firestore } from 'firebase-admin/firestore'
import { getStorage } from 'firebase-admin/storage'
import { logDimension } from '@bantayog/shared-validators'
import { attachPendingMediaCore, type MediaBucket, type PendingMedia } from './attach.js'

const log = logDimension('sweepOrphanedMedia')

const HOUR_MS = 60 * 60 * 1000
const DAY_MS = 24 * HOUR_MS
/** Both halves in this long and still pending: the attach trigger failed. */
const RETRY_ATTACH_AFTER_MS = HOUR_MS
/** Reports are sent before their photos, so a photo this old has no report coming. */
const PHOTO_ORPHANED_AFTER_MS = 7 * DAY_MS
/** The citizen app retries a photo while offline; after this long it is not coming. */
const PHOTO_ABANDONED_AFTER_MS = 30 * DAY_MS
const BATCH_LIMIT = 200

export interface SweepOrphanedMediaInput {
  db: Firestore
  bucketFor(name: string): MediaBucket
  now?: () => number
}

export interface SweepOrphanedMediaResult {
  attached: number
  deleted: number
}

type Action = 'retry_attach' | 'delete' | 'keep'

function decide(p: PendingMedia, now: number): Action {
  if (p.strippedAt === undefined) {
    // Only the report's claim: the photo is still coming, or never will
    const abandoned = p.claimedAt !== undefined && p.claimedAt < now - PHOTO_ABANDONED_AFTER_MS
    return abandoned ? 'delete' : 'keep'
  }
  if (p.reportId !== undefined && p.ownerUid === p.reporterUid) return 'retry_attach'
  // A photo alone, or named in someone else's report (see MEDIA_OWNER_MISMATCH)
  return p.strippedAt < now - PHOTO_ORPHANED_AFTER_MS ? 'delete' : 'keep'
}

/**
 * pending_media docs that attachPendingMedia never finished: retries stuck
 * attaches, and deletes photos and claims that will never pair up.
 */
export async function sweepOrphanedMediaCore(
  input: SweepOrphanedMediaInput,
): Promise<SweepOrphanedMediaResult> {
  const now = (input.now ?? (() => Date.now()))()
  const pending = input.db.collection('pending_media')
  const [oldPhotos, oldClaims] = await Promise.all([
    pending
      .where('strippedAt', '<', now - RETRY_ATTACH_AFTER_MS)
      .limit(BATCH_LIMIT)
      .get(),
    pending
      .where('claimedAt', '<', now - RETRY_ATTACH_AFTER_MS)
      .limit(BATCH_LIMIT)
      .get(),
  ])
  const docs = new Map([...oldPhotos.docs, ...oldClaims.docs].map((d) => [d.id, d]))

  const result: SweepOrphanedMediaResult = { attached: 0, deleted: 0 }
  for (const [uploadId, doc] of docs) {
    const data = doc.data() as PendingMedia
    try {
      const action = decide(data, now)
      if (action === 'retry_attach') {
        const outcome = await attachPendingMediaCore({ ...input, uploadId, now: () => now })
        if (outcome === 'attached') result.attached++
      } else if (action === 'delete') {
        if (data.bucket && data.storagePath) {
          await input.bucketFor(data.bucket).file(data.storagePath).delete({ ignoreNotFound: true })
        }
        await doc.ref.delete()
        result.deleted++
      }
    } catch (err: unknown) {
      log({
        severity: 'ERROR',
        code: 'MEDIA_ORPHAN_SWEEP_FAILED',
        message: `orphan sweep failed for upload ${uploadId}: ${String(err)}`,
        data: { uploadId, error: String(err) },
      })
    }
  }
  return result
}

export const sweepOrphanedMedia = onSchedule(
  { schedule: 'every 24 hours', region: 'asia-southeast1' },
  async () => {
    const result = await sweepOrphanedMediaCore({
      db: getFirestore(),
      bucketFor: (name) => getStorage().bucket(name),
    })
    log({
      severity: 'INFO',
      code: 'MEDIA_ORPHAN_SWEEP_DONE',
      message: `orphan sweep attached ${String(result.attached)}, deleted ${String(result.deleted)}`,
      data: { ...result },
    })
  },
)
