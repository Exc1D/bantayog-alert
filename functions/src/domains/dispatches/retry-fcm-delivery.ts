import type { Firestore } from 'firebase-admin/firestore'
import { logDimension, type DispatchDoc } from '@bantayog/shared-validators'
import { adminDb } from '../../admin-init.js'
import { mapFcmResult } from '../ops/fcm-result.js'
import { sendFcmToResponder } from '../ops/fcm-send.js'
import { callAlert } from './dispatch-incident.js'

const log = logDimension('retryFcmDelivery')

/**
 * Someone asleep misses one alert. So it rings again until there is an answer: about
 * 1, 2, 3, 5 and 10 minutes after the call. The job that sends them runs every minute.
 */
const RING_AGAIN_MS = [45_000, 60_000, 60_000, 120_000, 300_000] as const
const BATCH_LIMIT = 50
const STALE_IN_PROGRESS_MS = 5 * 60 * 1000 // 5 minutes

interface RingDoc {
  dispatchId: string
  responderUid: string
  attemptCount: number
}

/** Overwrites the plan of an earlier call for the same job. */
export async function keepRinging(
  db: Firestore,
  call: { dispatchId: string; responderUid: string; at: number },
): Promise<void> {
  const { dispatchId, responderUid, at } = call
  await db
    .collection('fcm_retry_queue')
    .doc(dispatchId)
    .set({
      ...{ dispatchId, responderUid, attemptCount: 0, lastAttemptAt: at },
      ...{ nextAttemptAt: at + RING_AGAIN_MS[0], status: 'pending' },
    })
}

/** Rings once more. Returns false when nobody has to be rung any more. */
async function ringOnce({ dispatchId, responderUid }: RingDoc): Promise<boolean> {
  const ref = adminDb.collection('dispatches').doc(dispatchId)
  const dispatch = (await ref.get()).data() as Partial<DispatchDoc> | undefined
  // Answered, called off or given to someone else since: ringing now would be wrong.
  if (dispatch?.status !== 'pending' || dispatch.assignedTo?.uid !== responderUid) return false
  const { warnings } = await sendFcmToResponder({
    uid: responderUid,
    ...callAlert(dispatch.incident, dispatch.lifeSafety),
    data: { kind: 'call', dispatchId },
  })
  // The office sees whether the phone can be rung as it is now, not as it was.
  await ref.update({ fcmResult: mapFcmResult({ warnings }), fcmWarnings: warnings })
  return true
}

export async function retryFcmDelivery(): Promise<void> {
  const now = Date.now()
  const queue = adminDb.collection('fcm_retry_queue')
  const snap = await queue
    .where('status', '==', 'pending')
    .where('nextAttemptAt', '<=', now)
    .limit(BATCH_LIMIT)
    .get()

  // Stale recovery: reset docs stuck in 'in_progress' for too long
  const staleSnap = await queue
    .where('status', '==', 'in_progress')
    .where('lastAttemptAt', '<', now - STALE_IN_PROGRESS_MS)
    .limit(BATCH_LIMIT)
    .get()

  for (const staleDoc of staleSnap.docs) {
    await staleDoc.ref.update({ status: 'pending' })
  }

  for (const doc of snap.docs) {
    const ring = doc.data() as RingDoc
    await doc.ref.update({ status: 'in_progress', lastAttemptAt: now })
    try {
      const attemptCount = ring.attemptCount + 1
      const gap = RING_AGAIN_MS[attemptCount]
      const isRinging = await ringOnce(ring)
      if (!isRinging || gap === undefined) {
        await doc.ref.delete()
        continue
      }
      await doc.ref.update({ status: 'pending', attemptCount, nextAttemptAt: now + gap })
    } catch (err: unknown) {
      // It stays "in progress", and the stale recovery above tries again.
      log({
        severity: 'ERROR',
        code: 'fcm.ring_failed',
        message: err instanceof Error ? err.message : String(err),
        data: { dispatchId: ring.dispatchId },
      })
    }
  }
}
