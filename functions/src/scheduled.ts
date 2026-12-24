/**
 * Every scheduled job runs from here.
 *
 * Schedules run even when nobody uses the app, and Cloud Scheduler only gives
 * 3 free jobs per billing account. So work is grouped by how soon it must
 * happen: add new work to one of these groups rather than adding a schedule.
 */
import { onSchedule } from 'firebase-functions/v2/scheduler'
import { logDimension } from '@bantayog/shared-validators'
import { monitorDispatchDeadlines } from './domains/dispatches/monitor-dispatch-deadlines.js'
import { retryFcmDelivery } from './domains/dispatches/retry-fcm-delivery.js'
import { erasureSweep } from './domains/erasure/erasure-sweep.js'
import { retentionSweep } from './domains/erasure/retention-sweep.js'
import { sweepOrphanedMedia } from './domains/media/orphan-sweep.js'
import { adminOperationsSweep } from './domains/ops/admin-operations-sweep.js'
import { auditExportBatch } from './domains/ops/audit-export-batch.js'
import { auditExportHealthCheck } from './domains/ops/audit-export-health-check.js'
import { inboxReconciliationSweep } from './domains/reports/inbox-reconciliation-sweep.js'
import { anonymousAuthCleanup } from './domains/users/anonymous-auth-cleanup.js'

const log = logDimension('scheduledJobs')

/**
 * Runs the jobs side by side, so a slow or broken one cannot hold up the rest.
 * Throws at the end if any failed, so the run still shows as an error.
 */
export async function runJobs(jobs: Record<string, () => Promise<void>>): Promise<void> {
  const failed: string[] = []
  await Promise.all(
    Object.entries(jobs).map(async ([name, job]) => {
      try {
        await job()
      } catch (err: unknown) {
        failed.push(name)
        log({
          severity: 'ERROR',
          code: 'SCHEDULED_JOB_FAILED',
          message: `${name} failed: ${err instanceof Error ? err.message : String(err)}`,
          data: { job: name },
        })
      }
    }),
  )
  if (failed.length > 0) throw new Error(`Scheduled jobs failed: ${failed.join(', ')}`)
}

/** Emergency response: a responder may be waiting on these. */
export const everyMinuteJobs = onSchedule(
  {
    schedule: 'every 1 minutes',
    region: 'asia-southeast1',
    maxInstances: 1,
    timeoutSeconds: 120,
  },
  () => runJobs({ monitorDispatchDeadlines, retryFcmDelivery }),
)

/** Safety nets for stuck reports, agency requests and erasure requests, plus the audit log export. */
export const everyFiveMinutesJobs = onSchedule(
  { schedule: 'every 5 minutes', region: 'asia-southeast1', timeoutSeconds: 540 },
  () =>
    runJobs({
      inboxReconciliationSweep,
      adminOperationsSweep,
      erasureSweep,
      auditExportBatch,
      auditExportHealthCheck,
    }),
)

/** Cleanup. */
export const dailyJobs = onSchedule(
  {
    schedule: 'every 24 hours',
    region: 'asia-southeast1',
    timeoutSeconds: 540,
    memory: '512MiB',
  },
  () => runJobs({ retentionSweep, anonymousAuthCleanup, sweepOrphanedMedia }),
)
