import { onCall, type CallableRequest, HttpsError } from 'firebase-functions/v2/https'
import { Firestore, Timestamp } from 'firebase-admin/firestore'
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
import { bantayogErrorToHttps } from '../shared/https-error.js'
import { isAccountActive } from '../ops/admin-auth.js'
import { getAdminCallableCorsOrigins } from '../shared/callable-config.js'
import { shouldEnforceAppCheck } from '../shared/app-check-config.js'
import { readActiveTeams } from '../dispatches/dispatch-scope.js'
import { tellStoodDown } from '../dispatches/tell-stood-down.js'
import { writeDispatchStatusEvent } from '../dispatches/dispatch-status-event.js'
import { readTeamsInTrouble, writeMovedOn } from '../dispatches/moved-on.js'

export const closeReportRequestSchema = z.object({
  reportId: z.string().min(1).max(128),
  // eslint-disable-next-line @typescript-eslint/no-deprecated
  idempotencyKey: z.string().uuid(),
  closureSummary: z.string().trim().min(1).max(2000).optional(),
})

export interface CloseReportResult {
  status: ReportStatus
  reportId: string
}

export interface CloseReportActor {
  uid: string
  claims: {
    role?: string
    municipalityId?: string
    active?: boolean
  }
}

export interface CloseReportCoreDeps {
  reportId: string
  idempotencyKey: string
  closureSummary?: string | undefined
  actor: CloseReportActor
  now: Timestamp
}

export async function closeReportCore(
  db: Firestore,
  deps: CloseReportCoreDeps,
): Promise<CloseReportResult> {
  const correlationId = crypto.randomUUID()

  const { now: _now, ...idempotentPayload } = deps
  const { result } = await withIdempotency<Omit<CloseReportCoreDeps, 'now'>, CloseReportResult>(
    db,
    {
      key: `closeReport:${deps.actor.uid}:${deps.idempotencyKey}`,
      payload: idempotentPayload,
      now: () => deps.now.toMillis(),
    },
    async () => {
      const { teams, ...done } = await db.runTransaction(async (tx) => {
        const reportRef = db.collection('reports').doc(deps.reportId)
        const reportSnap = await tx.get(reportRef)
        if (!reportSnap.exists) {
          throw new BantayogError(BantayogErrorCode.NOT_FOUND, 'Report not found', {
            reportId: deps.reportId,
          })
        }
        const reportData = reportSnap.data()
        if (!reportData) {
          throw new BantayogError(BantayogErrorCode.NOT_FOUND, 'Report data missing', {
            reportId: deps.reportId,
          })
        }
        const actorRole = deps.actor.claims.role ?? 'municipal_admin'
        if (
          actorRole !== 'provincial_superadmin' &&
          reportData.municipalityId !== deps.actor.claims.municipalityId
        ) {
          throw new BantayogError(BantayogErrorCode.FORBIDDEN, 'Report is not in your municipality')
        }

        const from = reportData.status as ReportStatus
        const to = 'closed' as const

        if (!isValidReportTransition(from, to)) {
          throw new BantayogError(
            BantayogErrorCode.FAILED_PRECONDITION,
            `closeReport is only valid on a confirmed, open report (got: ${from})`,
            { reportId: deps.reportId, from },
          )
        }
        // The admin overrules the field here (a dead phone, a false alarm found
        // late), so the record has to say why.
        if (from !== 'resolved' && deps.closureSummary === undefined) {
          throw new BantayogError(
            BantayogErrorCode.INVALID_ARGUMENT,
            'closureSummary is required to close before a team finished',
          )
        }

        // All reads before the first write: Firestore rejects a transaction that
        // reads after writing, which failed every close.
        const reportOpsRef = db.collection('report_ops').doc(deps.reportId)
        const [reportOpsSnap, activeTeams, requests, inTrouble] = await Promise.all([
          tx.get(reportOpsRef),
          readActiveTeams(tx, db, deps.reportId),
          tx.get(
            db.collection('agency_assistance_requests').where('reportId', '==', deps.reportId),
          ),
          readTeamsInTrouble(tx, db, deps.reportId, deps.now.toMillis()),
        ])

        // Nobody has to answer for an incident that is over.
        for (const request of requests.docs) {
          if (['pending', 'accepted'].includes(String(request.data().status))) {
            tx.update(request.ref, { status: 'fulfilled' })
          }
        }

        writeMovedOn(tx, inTrouble, deps.now.toMillis())

        // Stand down every team so nobody can advance after closure.
        for (const team of activeTeams) {
          tx.update(db.collection('dispatches').doc(team.dispatchId), {
            status: 'cancelled',
            lastStatusAt: deps.now.toMillis(),
            cancelledBy: deps.actor.uid,
            cancelReason: 'report_closed',
          })
          writeDispatchStatusEvent(tx, db, {
            dispatchId: team.dispatchId,
            reportId: deps.reportId,
            assignedTo: team.assignedTo,
            from: team.status,
            to: 'cancelled',
            actorUid: deps.actor.uid,
            actorRole,
            reason: 'report_closed',
            at: deps.now.toMillis(),
            correlationId,
          })
        }

        const updates: Record<string, unknown> = {
          status: to,
          lastStatusAt: deps.now.toMillis(),
          lastStatusBy: deps.actor.uid,
          currentDispatchId: null,
        }
        if (deps.closureSummary !== undefined) {
          updates.closureSummary = deps.closureSummary
        }
        tx.update(reportRef, updates)

        // Sync report_ops so downstream queries do not drift.
        if (reportOpsSnap.exists) {
          tx.update(reportOpsRef, {
            status: to,
            updatedAt: deps.now.toMillis(),
          })
        }

        const eventRef = db.collection('report_events').doc()
        tx.set(eventRef, {
          eventId: eventRef.id,
          reportId: deps.reportId,
          from,
          to,
          actor: deps.actor.uid,
          actorRole,
          at: deps.now.toMillis(),
          correlationId,
          schemaVersion: 1,
          ...(deps.closureSummary !== undefined && { reason: deps.closureSummary }),
        })

        const log = logDimension('closeReport')
        log({
          severity: 'INFO',
          code: 'report.closed',
          message: `Report ${deps.reportId} transitioned ${from} → ${to}`,
          data: {
            reportId: deps.reportId,
            from,
            to,
            actorUid: deps.actor.uid,
            correlationId,
            hasClosureSummary: deps.closureSummary !== undefined,
          },
        })

        return { status: to, reportId: deps.reportId, teams: activeTeams }
      })
      await Promise.all(
        teams.map(({ dispatchId, data }) => tellStoodDown({ dispatchId, dispatch: data })),
      )
      return done
    },
  )
  return result
}

export const closeReport = onCall(
  {
    region: 'asia-southeast1',
    enforceAppCheck: shouldEnforceAppCheck(),
    maxInstances: 100,
    cors: getAdminCallableCorsOrigins(),
  },
  async (req: CallableRequest<unknown>) => {
    if (!req.auth) throw new HttpsError('unauthenticated', 'sign-in required')
    const claims = req.auth.token as Record<string, unknown> | null
    if (!claims) throw new HttpsError('unauthenticated', 'token required')
    if (claims.role !== 'municipal_admin' && claims.role !== 'provincial_superadmin') {
      throw new HttpsError('permission-denied', 'municipal_admin or provincial_superadmin required')
    }
    if (!isAccountActive(claims)) {
      throw new HttpsError('permission-denied', 'account is not active')
    }
    // municipal_admin requires a municipalityId; provincial_superadmin does not
    if (claims.role === 'municipal_admin' && claims.municipalityId === undefined) {
      throw new HttpsError('permission-denied', 'municipalityId missing from token claims')
    }

    await requireActiveAccount(adminDb, req.auth.uid)
    const parsed = closeReportRequestSchema.safeParse(req.data)
    if (!parsed.success) throw new HttpsError('invalid-argument', 'malformed payload')

    await enforceRateLimit(adminDb, {
      key: `closeReport:${req.auth.uid}`,
      limit: 60,
      windowSeconds: 60,
      now: Timestamp.now(),
    })

    try {
      return await closeReportCore(adminDb, {
        reportId: parsed.data.reportId,
        idempotencyKey: parsed.data.idempotencyKey,
        closureSummary: parsed.data.closureSummary,
        actor: {
          uid: req.auth.uid,
          claims: {
            role: claims.role,
            municipalityId: claims.municipalityId as string,
            active: claims.active === true,
          },
        },
        now: Timestamp.now(),
      })
    } catch (err: unknown) {
      if (err instanceof BantayogError) {
        throw bantayogErrorToHttps(err)
      }
      throw err
    }
  },
)
