import { adminDb } from '../../admin-init.js'
import { sendFcmToResponder } from '../ops/fcm-send.js'
import { logDimension, type DispatchIncident } from '@bantayog/shared-validators'
import { callAlert } from './dispatch-incident.js'

const log = logDimension('retryFcmDelivery')

const MAX_RETRY_ATTEMPTS = 3
const BACKOFF_SCHEDULE_MS = [30_000, 60_000, 120_000] as const
const DEFAULT_BACKOFF_MS = 120_000
const BATCH_LIMIT = 50
const STALE_IN_PROGRESS_MS = 5 * 60 * 1000 // 5 minutes

interface RetryQueueDoc {
  dispatchId: string
  responderUid: string
  attemptCount: number
  originalError: string
  lastAttemptAt?: number
}

export async function retryFcmDelivery(): Promise<void> {
  const now = Date.now()
  const snap = await adminDb
    .collection('fcm_retry_queue')
    .where('status', '==', 'pending')
    .where('nextAttemptAt', '<=', now)
    .limit(BATCH_LIMIT)
    .get()

  // Stale recovery: reset docs stuck in 'in_progress' for too long
  const staleSnap = await adminDb
    .collection('fcm_retry_queue')
    .where('status', '==', 'in_progress')
    .where('lastAttemptAt', '<', now - STALE_IN_PROGRESS_MS)
    .limit(BATCH_LIMIT)
    .get()

  for (const staleDoc of staleSnap.docs) {
    await staleDoc.ref.update({ status: 'pending' })
  }

  for (const doc of snap.docs) {
    const data = doc.data() as RetryQueueDoc

    if (data.attemptCount >= MAX_RETRY_ATTEMPTS) {
      await doc.ref.update({ status: 'permanent_failure' })
      log({
        severity: 'ERROR',
        code: 'fcm.permanent_failure',
        message: `FCM permanent failure for dispatch ${data.dispatchId}`,
      })
      continue
    }

    await doc.ref.update({ status: 'in_progress', lastAttemptAt: now })

    try {
      const dispatch = (await adminDb.collection('dispatches').doc(data.dispatchId).get()).data()
      const assignedTo = dispatch?.assignedTo as { uid?: string } | undefined
      // Answered, called off or given to someone else since: ringing now would be wrong.
      if (dispatch?.status !== 'pending' || assignedTo?.uid !== data.responderUid) {
        await doc.ref.update({ status: 'not_needed' })
        continue
      }
      const result = await sendFcmToResponder({
        uid: data.responderUid,
        ...callAlert(
          dispatch.incident as DispatchIncident | undefined,
          dispatch.lifeSafety as Parameters<typeof callAlert>[1],
        ),
        data: { kind: 'call', dispatchId: data.dispatchId },
      })

      if (result.warnings.includes('fcm_network_error')) {
        const backoffMs = BACKOFF_SCHEDULE_MS[data.attemptCount] ?? DEFAULT_BACKOFF_MS
        await doc.ref.update({
          status: 'pending',
          attemptCount: data.attemptCount + 1,
          lastAttemptAt: now,
          nextAttemptAt: now + backoffMs,
        })
      } else {
        await doc.ref.update({ status: 'success' })
      }
    } catch {
      await doc.ref.update({ status: 'permanent_failure' })
    }
  }
}
