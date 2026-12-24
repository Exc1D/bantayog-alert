/**
 * audit-stream.ts
 *
 * Fire-and-forget audit event streaming to BigQuery.
 * All PRE-7 callables call streamAuditEvent() — never throws.
 * Requires infra: bantayog_audit.streaming_events table — see infra/terraform/modules/bigquery/
 */

import { BigQuery } from '@google-cloud/bigquery'
import { adminDb } from '../../admin-init.js'
import { logDimension } from '@bantayog/shared-validators'

const log = logDimension('auditStream')

export interface AuditStreamEvent {
  eventType: string
  actorUid: string
  sessionId?: string
  targetCollection?: string
  targetDocumentId?: string
  metadata?: Record<string, unknown>
  occurredAt: number
}

export const DEAD_LETTER_CATEGORY_AUDIT_STREAM = 'audit_stream'
const DEAD_LETTER_STATUS_FAILED = 'failed_to_stream'

const bq = new BigQuery()
const table = bq.dataset('bantayog_audit').table('streaming_events')

function shouldSkipExternalAuditStream(): boolean {
  return process.env.FUNCTIONS_EMULATOR === 'true'
}

/** Column names must match streaming_events: BigQuery rejects rows with unknown fields. */
function toRow(event: AuditStreamEvent) {
  return {
    event_type: event.eventType,
    actor_uid: event.actorUid,
    session_id: event.sessionId,
    target_collection: event.targetCollection,
    target_document_id: event.targetDocumentId,
    metadata: event.metadata && JSON.stringify(event.metadata), // STRING column
    occurred_at: event.occurredAt,
  }
}

/** Attempts to stream an audit event; throws on BigQuery failure (for callers that need to know). */
async function streamAuditEventOrThrow(event: AuditStreamEvent): Promise<void> {
  if (shouldSkipExternalAuditStream()) return
  await table.insert([toRow(event)])
}

export async function streamAuditEvent(event: AuditStreamEvent): Promise<void> {
  if (shouldSkipExternalAuditStream()) return
  try {
    await streamAuditEventOrThrow(event)
  } catch (err) {
    log({
      severity: 'WARNING',
      code: 'audit_stream.bigquery_failed',
      message: `Failed to stream audit event: ${event.eventType}`,
      data: { eventType: event.eventType, error: err instanceof Error ? err.message : String(err) },
    })
    try {
      await adminDb.collection('dead_letters').add({
        category: DEAD_LETTER_CATEGORY_AUDIT_STREAM,
        status: DEAD_LETTER_STATUS_FAILED,
        payload: event,
        createdAt: Date.now(),
        error: err instanceof Error ? err.message : String(err),
      })
    } catch (dlErr) {
      log({
        severity: 'ERROR',
        code: 'audit_stream.dead_letter_failed',
        message: 'Failed to write dead letter for audit event',
        data: { error: dlErr instanceof Error ? dlErr.message : String(dlErr) },
      })
    }
  }
}
