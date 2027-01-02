import { onCall, HttpsError } from 'firebase-functions/v2/https'
import { getAuth, type Auth } from 'firebase-admin/auth'
import { getFirestore, type Firestore } from 'firebase-admin/firestore'
import { logDimension } from '@bantayog/shared-validators'
import { shouldEnforceAppCheck } from '../shared/app-check-config.js'
import { getCitizenCallableCorsOrigins } from '../shared/callable-config.js'
import { forgetPhones } from '../alerts/phones.js'
import { requestDataErasureCore } from '../erasure/request-data-erasure.js'
import { streamAuditEvent } from '../ops/audit-stream.js'

const log = logDimension('deleteOwnAnonymousAccount')

/** Without an account they can still have sent a report with their number, or posted. */
async function hasLeftSomething(db: Firestore, uid: string): Promise<boolean> {
  const found = await Promise.all([
    db.collection('report_private').where('reporterUid', '==', uid).limit(1).get(),
    db.collection('report_inbox').where('reporterUid', '==', uid).limit(1).get(),
    db.collection('situation_updates').where('authorUid', '==', uid).limit(1).get(),
    // A stop of their posting keeps their last words.
    db.collection('moderation_incidents').where('uid', '==', uid).limit(1).get(),
  ])
  return found.some(({ empty }) => !empty)
}

/**
 * Once the sign-in is gone, nobody can find what belonged to it. So whoever left something
 * goes the same way as somebody with an account: the office looks first, because a team may
 * be on the way to them, and then all of it is deleted.
 */
export async function deleteOwnAnonymousAccountCore(
  db: Firestore,
  auth: Auth,
  uid: string,
): Promise<{ deleted: boolean }> {
  let userRecord
  try {
    userRecord = await auth.getUser(uid)
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err)
    log({
      severity: 'WARNING',
      code: 'ANONYMOUS_DELETE_USER_NOT_FOUND',
      message: `uid ${uid} not found in Auth: ${msg}`,
    })
    throw new HttpsError('not-found', 'User not found.')
  }

  if (userRecord.providerData.length > 0 || userRecord.email || userRecord.phoneNumber) {
    throw new HttpsError('permission-denied', 'Only anonymous accounts can be deleted this way.')
  }

  if (await hasLeftSomething(db, uid)) {
    try {
      await requestDataErasureCore(db, auth, { uid })
    } catch (err: unknown) {
      // Asked again because the first answer got lost: the office has it already.
      if (!(err instanceof HttpsError && err.code === 'already-exists')) throw err
    }
    return { deleted: false }
  }

  await Promise.all([db.collection('users').doc(uid).delete(), forgetPhones(db, uid)])
  await auth.deleteUser(uid)

  void streamAuditEvent({
    eventType: 'account_deleted',
    actorUid: uid,
    metadata: { reason: 'anonymous_self_delete' },
    occurredAt: Date.now(),
  })

  return { deleted: true }
}

export const deleteOwnAnonymousAccount = onCall(
  {
    region: 'asia-southeast1',
    cors: getCitizenCallableCorsOrigins(),
    enforceAppCheck: shouldEnforceAppCheck(),
    maxInstances: 10,
  },
  async (request) => {
    const uid = request.auth?.uid
    if (!uid) {
      throw new HttpsError('unauthenticated', 'Authentication required.')
    }

    return deleteOwnAnonymousAccountCore(getFirestore(), getAuth(), uid)
  },
)
