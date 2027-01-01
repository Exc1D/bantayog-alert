import type { Firestore } from 'firebase-admin/firestore'
import { HttpsError } from 'firebase-functions/v2/https'

/**
 * Whether this person still has access now. A sign-in token stays good for up to
 * an hour after an admin was paused or removed. This record changes at once.
 */
export async function requireActiveAccount(db: Firestore, uid: string): Promise<void> {
  const account = (await db.collection('active_accounts').doc(uid).get()).data()
  if (account?.accountStatus !== 'active') {
    throw new HttpsError('permission-denied', 'account not active')
  }
}
