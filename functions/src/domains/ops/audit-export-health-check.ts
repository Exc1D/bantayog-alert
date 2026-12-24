import { onSchedule } from 'firebase-functions/v2/scheduler'
import { getFirestore, FieldValue, type Firestore } from 'firebase-admin/firestore'
import { getMessaging, type Messaging } from 'firebase-admin/messaging'
import { AUDIT_BATCH_HEARTBEAT_DOC } from './audit-export-batch.js'
import { DEAD_LETTER_CATEGORY_AUDIT_STREAM } from './audit-stream.js'

// Longer than the 10-minute schedule, so a late run cannot miss a failure.
const STREAM_FAILURE_WINDOW_MS = 15 * 60 * 1000
// The batch export runs every 5 minutes: this is three missed runs.
const MAX_BATCH_GAP_SECONDS = 900

export interface AuditExportHealthCheckResult {
  streamFailures: number
  batchGapSeconds: number
  healthy: boolean
}

/**
 * Looks for failures, not for recent events: a quiet hour with no admin
 * activity is healthy.
 */
export async function auditExportHealthCheckCore(
  db: Firestore,
  messaging: Messaging,
  opts: { now: () => number },
): Promise<AuditExportHealthCheckResult> {
  const now = opts.now()

  // Category is filtered here because filtering it in the query needs a composite index.
  const deadLetters = await db
    .collection('dead_letters')
    .where('createdAt', '>=', now - STREAM_FAILURE_WINDOW_MS)
    .get()
  const streamFailures = deadLetters.docs.filter(
    (d) => d.get('category') === DEAD_LETTER_CATEGORY_AUDIT_STREAM,
  ).length

  // No heartbeat yet reads as 0, so an export that has never worked is unhealthy.
  const heartbeat = await db.doc(AUDIT_BATCH_HEARTBEAT_DOC).get()
  const lastSuccessAt = (heartbeat.get('lastSuccessAt') as number | undefined) ?? 0
  const batchGapSeconds = Math.max(0, Math.floor((now - lastSuccessAt) / 1000))

  const healthy = streamFailures === 0 && batchGapSeconds < MAX_BATCH_GAP_SECONDS
  await db.doc('system_health/latest').set({
    streamFailures,
    batchGapSeconds,
    healthy,
    checkedAt: FieldValue.serverTimestamp(),
  })

  if (!healthy) {
    try {
      await messaging.send({
        topic: 'superadmin-alerts',
        notification: {
          title: 'Audit pipeline health alert',
          body: `Failed audit events: ${String(streamFailures)} · Last batch export: ${String(batchGapSeconds)}s ago`,
        },
      })
    } catch (err: unknown) {
      console.error('[audit-export-health-check] failed to send FCM alert', {
        streamFailures,
        batchGapSeconds,
        message: err instanceof Error ? err.message : String(err),
      })
    }
  }

  return { streamFailures, batchGapSeconds, healthy }
}

export const auditExportHealthCheck = onSchedule(
  { schedule: 'every 10 minutes', region: 'asia-southeast1', timeZone: 'UTC' },
  async () => {
    await auditExportHealthCheckCore(getFirestore(), getMessaging(), { now: () => Date.now() })
  },
)
