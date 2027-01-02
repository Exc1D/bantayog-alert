import type { Firestore } from 'firebase-admin/firestore'
import { postingStopOf, WHOLE_PROVINCE, type PostingStop } from '@bantayog/shared-validators'

/** Kept with what moderators do, where every town admin and the province can read it. */
export const stopRef = (db: Firestore, where: string, uid: string) =>
  db.collection('moderation_incidents').doc(['posting_stop', where, uid].join(':'))

/** Set by the town or by the province, and not over yet. */
export async function findPostingStop(
  db: Firestore,
  { uid, townId, now }: { uid: string; townId: string; now: number },
): Promise<PostingStop | undefined> {
  const snaps = await db.getAll(stopRef(db, WHOLE_PROVINCE, uid), stopRef(db, townId, uid))
  return snaps
    .map((snap) => postingStopOf(snap.data()))
    .find((stop) => stop && (stop.until === null || stop.until > now))
}
