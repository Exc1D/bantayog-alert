import { onDocumentCreated } from 'firebase-functions/v2/firestore'
import type { Firestore } from 'firebase-admin/firestore'
import { adminDb } from '../../admin-init.js'
import { FLAG_REASONS, logDimension } from '@bantayog/shared-validators'

const log = logDimension('situationFlagCounter')

/** Far more than one post ever gets. After this the office has known for long. */
const MOST_FLAGS = 500

/**
 * Counts people, not flags: one angry neighbor who flags five times must not look like a
 * crowd to the office. Counted anew each time, so an event that comes twice changes nothing.
 */
export async function situationFlagCounterCore(
  db: Firestore,
  updateId: string,
  reporterUid: unknown,
): Promise<void> {
  const ref = db.collection('situation_updates').doc(updateId)
  await db.runTransaction(async (tx) => {
    const [snap, told] = await Promise.all([
      tx.get(ref),
      tx.get(ref.collection('reports').orderBy('createdAt').limit(MOST_FLAGS)),
    ])
    if (!snap.exists) return
    // The last reason somebody gave is the one that counts.
    const whyOf = new Map(
      told.docs.map((one): [unknown, unknown] => [one.get('reporterUid'), one.get('reason')]),
    )
    const before: unknown = snap.get('reportedCount')
    const isNew = whyOf.size > (typeof before === 'number' ? before : 0)
    const hasFlaggedBefore =
      told.docs.filter((one) => one.get('reporterUid') === reporterUid).length > 1
    const all = [...whyOf.values()]
    const flags = Object.fromEntries(
      FLAG_REASONS.map((why) => [why, all.filter((one) => one === why).length] as const).filter(
        ([, many]) => many > 0,
      ),
    )
    tx.update(ref, {
      ...{ reportedCount: whyOf.size, flags },
      // Waits for the office again. What it let stay is not asked again by the same person.
      ...((isNew || !hasFlaggedBefore) && { isFlagged: true }),
    })
  })
}

export const situationFlagCounter = onDocumentCreated(
  { document: 'situation_updates/{updateId}/reports/{reportId}', region: 'asia-southeast1' },
  async (event) => {
    try {
      await situationFlagCounterCore(adminDb, event.params.updateId, event.data?.get('reporterUid'))
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err)
      log({
        severity: 'ERROR',
        code: 'situation.flag_counter_failed',
        message: `Flag counter failed for ${event.params.updateId}: ${message}`,
        data: { updateId: event.params.updateId, error: message },
      })
      throw err
    }
  },
)
