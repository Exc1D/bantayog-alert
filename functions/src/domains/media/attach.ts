import type { Firestore } from 'firebase-admin/firestore'
import { logDimension } from '@bantayog/shared-validators'
import { teamPhotoFolder, writeTeamPhoto, type TeamPhotoClaim } from '../asks/team-photo-store.js'

const log = logDimension('attachPendingMedia')

// A citizen photo and its report reach the server in either order: the report
// is materialized as soon as it is submitted, while the photo is still being
// stripped of EXIF. Each side merges its half into pending_media/{uploadId};
// whichever write completes the pair lets attachPendingMediaCore move the photo
// under the report, where admins can read it.
//
//   storage half (onMediaFinalize): bucket, storagePath, ownerUid, mimeType, strippedAt
//   report half (materializer):     reportId, municipalityId, reporterUid, claimedAt
//
// A photo that a responder takes for the office has `team` in its report half, and goes to
// a folder of its own: see asks/team-photo-store.ts.

/** Upload IDs arrive from clients; anything else could turn a doc ID into a path. */
const SAFE_ID = /^[A-Za-z0-9_-]{1,128}$/

export function isSafeId(id: string): boolean {
  return SAFE_ID.test(id)
}

/** Server-only holding place for a cleaned photo; storage rules deny all client access. */
export function stagedMediaPath(ownerUid: string, uploadId: string): string {
  return `staged/${ownerUid}/${uploadId}`
}

/** Where admins read a report's photos from (see report_media in storage.rules). */
export function reportMediaFolder(municipalityId: string, reportId: string): string {
  return `report_media/${municipalityId}/${reportId}/`
}

function reportMediaPath(municipalityId: string, reportId: string, uploadId: string): string {
  return `${reportMediaFolder(municipalityId, reportId)}${uploadId}`
}

export interface MediaFile {
  copy(destination: string): Promise<unknown>
  exists(): Promise<[boolean]>
  delete(options: { ignoreNotFound: boolean }): Promise<unknown>
}

export interface MediaBucket {
  file(name: string): MediaFile
}

export interface PendingMedia {
  bucket?: string
  storagePath?: string
  ownerUid?: string
  mimeType?: string
  strippedAt?: number
  reportId?: string
  municipalityId?: string
  reporterUid?: string
  claimedAt?: number
  team?: TeamPhotoClaim
}

/**
 * Whether a report filed by `reporterUid` may add its half to this pending_media
 * doc. First claim wins: an upload ID that a second report reuses (leaked or
 * replayed) must not redirect the photo, or the owner's own report never gets it.
 */
export function canClaimPendingMedia(
  existing: PendingMedia | undefined,
  reporterUid: string,
): boolean {
  if (!existing) return true
  if (existing.reportId !== undefined) return false
  return existing.ownerUid === undefined || existing.ownerUid === reporterUid
}

export type AttachOutcome = 'attached' | 'waiting' | 'owner_mismatch' | 'gone'

export interface AttachPendingMediaInput {
  db: Firestore
  bucketFor(name: string): MediaBucket
  uploadId: string
  now?: () => number
}

export async function attachPendingMediaCore(
  input: AttachPendingMediaInput,
): Promise<AttachOutcome> {
  const pendingRef = input.db.collection('pending_media').doc(input.uploadId)
  const snap = await pendingRef.get()
  if (!snap.exists) return 'gone'
  const pending = snap.data() as PendingMedia
  const { bucket, storagePath, ownerUid, mimeType, strippedAt } = pending
  const { reportId, municipalityId, reporterUid, team } = pending
  if (!bucket || !storagePath || !ownerUid || !mimeType || strippedAt === undefined) {
    return 'waiting'
  }
  if (!reportId || !municipalityId || !reporterUid) return 'waiting'
  if (ownerUid !== reporterUid) {
    // Someone named another person's upload in their report. Keep the photo
    // waiting for its owner's report rather than attaching it here.
    log({
      severity: 'WARNING',
      code: 'MEDIA_OWNER_MISMATCH',
      message: `upload ${input.uploadId} belongs to another user than report ${reportId}`,
      data: { uploadId: input.uploadId, reportId },
    })
    return 'owner_mismatch'
  }

  const files = input.bucketFor(bucket)
  const { uploadId } = input
  const destination = team
    ? `${teamPhotoFolder(reportId)}${uploadId}`
    : reportMediaPath(municipalityId, reportId, uploadId)
  try {
    await files.file(storagePath).copy(destination)
  } catch (err: unknown) {
    // A retried event after the staged copy was already moved: carry on if the
    // photo is in place, so the media doc still gets written.
    const [landed] = await files.file(destination).exists()
    if (!landed) throw err
  }

  const now = input.now ?? (() => Date.now())
  const batch = input.db.batch()
  if (team) {
    writeTeamPhoto(batch, input.db, {
      ...{ ...team, uploadId, reportId, municipalityId, responderUid: ownerUid },
      ...{ storagePath: destination, mimeType, at: strippedAt },
    })
  } else {
    batch.set(input.db.collection('reports').doc(reportId).collection('media').doc(uploadId), {
      ...{ uploadId, storagePath: destination, mimeType, strippedAt },
      ...{ addedAt: now(), schemaVersion: 1 },
    })
  }
  batch.delete(pendingRef)
  await batch.commit()

  await files.file(storagePath).delete({ ignoreNotFound: true })
  return 'attached'
}
