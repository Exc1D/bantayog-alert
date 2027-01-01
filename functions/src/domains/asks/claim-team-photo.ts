import type { Firestore, Transaction } from 'firebase-admin/firestore'
import { z } from 'zod'
import { canClaimPendingMedia, type PendingMedia } from '../media/attach.js'
import type { TeamPhotoClaim } from './team-photo-store.js'

export const photoUploadId = z.uuid()

/**
 * The photo and the words about it travel on their own, in any order. This is the half
 * of the words: see media/attach.ts. Reads now, and gives back what to write later.
 */
export async function claimTeamPhoto(
  tx: Transaction,
  db: Firestore,
  uploadId: string,
  claim: TeamPhotoClaim & {
    reportId: string
    municipalityId: string
    responderUid: string
    now: number
  },
): Promise<() => void> {
  const ref = db.collection('pending_media').doc(uploadId)
  const pending = (await tx.get(ref)).data() as PendingMedia | undefined
  if (!canClaimPendingMedia(pending, claim.responderUid)) return () => undefined
  const { reportId, municipalityId, responderUid: reporterUid, now: claimedAt } = claim
  const team = { holder: claim.holder, agencyId: claim.agencyId }
  return () => {
    tx.set(ref, { reportId, municipalityId, reporterUid, claimedAt, team }, { merge: true })
  }
}
