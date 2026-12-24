import { onSchedule } from 'firebase-functions/v2/scheduler'
import { getFirestore, type Firestore } from 'firebase-admin/firestore'
import { BigQuery } from '@google-cloud/bigquery'

const bq = new BigQuery()

export const AUDIT_BATCH_HEARTBEAT_DOC = 'system_health/audit_export_batch'

export async function auditExportBatchCore(opts: {
  db: Firestore
  bqTable: { insert(rows: unknown[], options: { raw: true }): Promise<unknown> }
  loggingLog: {
    getEntries(options: {
      pageSize: number
      filter?: string
      autoPaginate?: boolean
    }): Promise<[unknown[], ...unknown[]]>
  }
  now?: () => number
}): Promise<{ exported: number }> {
  const now = opts.now ? opts.now() : Date.now()
  const sixMinutesAgo = new Date(now - 6 * 60 * 1000).toISOString()
  const [entries] = await opts.loggingLog.getEntries({
    pageSize: 500,
    autoPaginate: true,
    filter: `timestamp >= "${sixMinutesAgo}"`,
  })
  // Recorded even when there is nothing to export, so the health check can tell
  // a quiet period from a broken export.
  const recordSuccess = () => opts.db.doc(AUDIT_BATCH_HEARTBEAT_DOC).set({ lastSuccessAt: now })
  if (entries.length === 0) {
    await recordSuccess()
    return { exported: 0 }
  }
  interface LogEntry {
    metadata?: {
      insertId?: string
      logName?: unknown
      resource?: unknown
      timestamp?: string
    }
    data?: unknown
  }
  const rows = (entries as LogEntry[]).map((e, i) => ({
    insertId: e.metadata?.insertId ?? `${e.metadata?.timestamp ?? String(Date.now())}-${String(i)}`,
    json: {
      log_name: e.metadata?.logName,
      resource: JSON.stringify(e.metadata?.resource),
      payload: JSON.stringify(e.data),
      timestamp: e.metadata?.timestamp,
    },
  }))
  try {
    // raw: insertId is BigQuery's dedup key, not a column. Without raw it is sent
    // as an unknown field and the whole insert is rejected.
    await opts.bqTable.insert(rows, { raw: true })
  } catch (err: unknown) {
    console.warn('[audit-export-batch] insert failed', err)
    throw err instanceof Error
      ? new Error(`BigQuery insert failed: ${err.message}`)
      : new Error('BigQuery insert failed')
  }
  await recordSuccess()
  return { exported: rows.length }
}

export const auditExportBatch = onSchedule(
  { schedule: 'every 5 minutes', region: 'asia-southeast1', timeZone: 'UTC' },
  async () => {
    const { Logging } = await import('@google-cloud/logging')
    const logging = new Logging()
    const table = bq.dataset('bantayog_audit').table('batch_events')
    const log = logging.log('cloudaudit.googleapis.com%2Factivity')
    await auditExportBatchCore({ db: getFirestore(), bqTable: table, loggingLog: log })
  },
)
