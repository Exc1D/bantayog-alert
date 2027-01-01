import { onCall, type CallableRequest, HttpsError } from 'firebase-functions/v2/https'
import { Firestore, Timestamp, type Transaction } from 'firebase-admin/firestore'
import { z } from 'zod'
import {
  BantayogError,
  BantayogErrorCode,
  isValidReportTransition,
  logDimension,
  type ReportStatus,
} from '@bantayog/shared-validators'
import { adminDb } from '../../admin-init.js'
import { requireActiveAccount } from '../shared/active-account.js'
import { withIdempotency } from '../../idempotency/guard.js'
import { enforceRateLimit } from '../shared/enforce-rate-limit.js'
import { bantayogErrorToHttps, requireAuth } from '../shared/https-error.js'
import { shouldEnforceAppCheck } from '../shared/app-check-config.js'
import { getAdminCallableCorsOrigins } from '../shared/callable-config.js'

const reopenReportSchema = z
  .object({
    reportId: z.string().min(1).max(128),
    reason: z.string().trim().min(1).max(500),
    idempotencyKey: z.uuid(),
  })
  .strict()

const log = logDimension('reopenReport')

interface ReopenReportCoreDeps {
  reportId: string
  reason: string
  idempotencyKey: string
  actor: {
    uid: string
    claims: { role?: string; municipalityId?: string; permittedMunicipalityIds?: string[] }
  }
  now: Timestamp
}

/** Transaction read: call before the transaction's first write. */
export async function readClosed(tx: Transaction, db: Firestore, reportId: string) {
  const [report, ops] = await Promise.all([
    tx.get(db.collection('reports').doc(reportId)),
    tx.get(db.collection('report_ops').doc(reportId)),
  ])
  return { isClosed: report.data()?.status === 'closed', hasOps: ops.exists }
}

export interface Reopened {
  reportId: string
  from: ReportStatus
  to: 'reopened' | 'new'
  /** Whether the report has its own record for the office. */
  hasOps: boolean
  actorUid: string
  actorRole: string
  reason: string
  at: number
  correlationId: string
}

export function writeReopened(tx: Transaction, db: Firestore, change: Reopened): void {
  const { reportId, from, to, hasOps, actorUid, actorRole, reason, at, correlationId } = change
  const reopened = { status: to, reopenedAt: at, reopenedBy: actorUid, reopenedReason: reason }
  tx.update(db.collection('reports').doc(reportId), {
    ...reopened,
    ...{ lastStatusAt: at, lastStatusBy: actorUid },
  })
  if (hasOps) {
    tx.update(db.collection('report_ops').doc(reportId), { ...reopened, updatedAt: at })
  }
  const eventRef = db.collection('report_events').doc()
  tx.set(eventRef, {
    ...{ eventId: eventRef.id, reportId, from, to },
    ...{ actor: actorUid, actorRole, reason, at, correlationId, schemaVersion: 1 },
  })
}

export async function reopenReportCore(
  db: Firestore,
  deps: ReopenReportCoreDeps,
): Promise<{ reportId: string; status: 'reopened' | 'new' }> {
  const correlationId = crypto.randomUUID()

  const { now: _now, ...idempotentPayload } = deps
  const { result } = await withIdempotency<
    Omit<ReopenReportCoreDeps, 'now'>,
    { reportId: string; status: 'reopened' | 'new' }
  >(
    db,
    {
      key: `reopenReport:${deps.actor.uid}:${deps.idempotencyKey}`,
      payload: idempotentPayload,
      now: () => deps.now.toMillis(),
    },
    async () => {
      await enforceRateLimit(db, {
        key: `reopenReport:${deps.actor.uid}`,
        limit: 30,
        windowSeconds: 60,
        now: deps.now,
      })

      return db.runTransaction(async (tx) => {
        const reportRef = db.collection('reports').doc(deps.reportId)
        const reportOpsRef = db.collection('report_ops').doc(deps.reportId)

        const [reportSnap, reportOpsSnap] = await Promise.all([
          tx.get(reportRef),
          tx.get(reportOpsRef),
        ])

        if (!reportSnap.exists) {
          throw new BantayogError(BantayogErrorCode.NOT_FOUND, 'Report not found')
        }

        const report = reportSnap.data() as Record<string, unknown>

        const actorMuniIds: string[] = []
        if (deps.actor.claims.municipalityId) {
          actorMuniIds.push(deps.actor.claims.municipalityId)
        }
        if (deps.actor.claims.permittedMunicipalityIds?.length) {
          actorMuniIds.push(...deps.actor.claims.permittedMunicipalityIds)
        }
        if (
          actorMuniIds.length > 0 &&
          typeof report.municipalityId === 'string' &&
          !actorMuniIds.includes(report.municipalityId)
        ) {
          throw new BantayogError(BantayogErrorCode.FORBIDDEN, 'Report not in your municipality')
        }

        const from = report.status as ReportStatus
        // A report wrongly marked "not real" was never checked, so it starts over.
        const to = from === 'cancelled_false_report' ? ('new' as const) : ('reopened' as const)

        if (from !== 'closed' && from !== 'cancelled_false_report') {
          throw new BantayogError(
            BantayogErrorCode.FAILED_PRECONDITION,
            `reopenReport requires status closed or cancelled_false_report (got: ${from})`,
          )
        }

        if (!isValidReportTransition(from, to)) {
          throw new BantayogError(
            BantayogErrorCode.INVALID_STATUS_TRANSITION,
            'invalid transition',
            { from, to },
          )
        }

        const nowMs = deps.now.toMillis()
        writeReopened(tx, db, {
          ...{ reportId: deps.reportId, from, to, hasOps: reportOpsSnap.exists },
          ...{ actorUid: deps.actor.uid, reason: deps.reason, at: nowMs, correlationId },
          actorRole: deps.actor.claims.role ?? 'municipal_admin',
        })

        log({
          severity: 'INFO',
          code: 'report.reopened',
          message: `Report ${deps.reportId} reopened`,
          data: {
            reportId: deps.reportId,
            from,
            to,
            actorUid: deps.actor.uid,
            correlationId,
          },
        })

        return { reportId: deps.reportId, status: to }
      })
    },
  )

  return result
}

export const reopenReport = onCall(
  {
    region: 'asia-southeast1',
    enforceAppCheck: shouldEnforceAppCheck(),
    maxInstances: 10,
    timeoutSeconds: 10,
    cors: getAdminCallableCorsOrigins(),
  },
  async (request: CallableRequest<unknown>) => {
    const actor = requireAuth(request, ['municipal_admin', 'provincial_superadmin'])
    if (actor.claims.accountStatus !== 'active') {
      throw new HttpsError('permission-denied', 'account is not active')
    }

    await requireActiveAccount(adminDb, actor.uid)
    const parsed = reopenReportSchema.safeParse(request.data)
    if (!parsed.success) throw new HttpsError('invalid-argument', 'malformed payload')

    try {
      return await reopenReportCore(adminDb, {
        reportId: parsed.data.reportId,
        reason: parsed.data.reason,
        idempotencyKey: parsed.data.idempotencyKey,
        actor: {
          uid: actor.uid,
          claims: {
            ...(typeof actor.claims.role === 'string' && { role: actor.claims.role }),
            ...(typeof actor.claims.municipalityId === 'string' && {
              municipalityId: actor.claims.municipalityId,
            }),
            ...(Array.isArray(actor.claims.permittedMunicipalityIds) && {
              permittedMunicipalityIds: (actor.claims.permittedMunicipalityIds as unknown[]).filter(
                (id): id is string => typeof id === 'string',
              ),
            }),
          },
        },
        now: Timestamp.now(),
      })
    } catch (err: unknown) {
      if (err instanceof BantayogError) throw bantayogErrorToHttps(err)
      throw err
    }
  },
)
