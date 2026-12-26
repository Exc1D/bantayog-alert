import { onCall, HttpsError, type CallableRequest } from 'firebase-functions/v2/https'
import { Timestamp, type Firestore } from 'firebase-admin/firestore'
import { z } from 'zod'
import {
  agencyAssistanceRequestDocSchema,
  BantayogError,
  BantayogErrorCode,
  isTerminalReportStatus,
  type ReportStatus,
} from '@bantayog/shared-validators'
import { adminDb } from '../../admin-init.js'
import { withIdempotency } from '../../idempotency/guard.js'
import { getAdminCallableCorsOrigins } from '../shared/callable-config.js'
import { enforceRateLimit } from '../shared/enforce-rate-limit.js'
import { bantayogErrorToHttps, requireAuth } from '../shared/https-error.js'
import { shouldEnforceAppCheck } from '../shared/app-check-config.js'
import { coversTown, toAdminClaims, type AdminClaims } from './dispatch-scope.js'
import { readResponderBrief } from './responder-brief.js'

/** After this the town is told nobody answered, and can ask someone else. */
const REQUEST_LIFETIME_MS = 30 * 60 * 1000

const REQUEST_TYPES = ['BFP', 'PNP', 'PCG', 'RED_CROSS', 'DPWH'] as const

const requestSchema = z
  .object({
    reportId: z.string().min(1).max(128),
    agencyId: z.string().min(1).max(128),
    message: z.string().trim().max(500).optional(),
    idempotencyKey: z.uuid(),
  })
  .strict()

const declineSchema = z
  .object({
    requestId: z.string().min(1).max(128),
    reason: z.string().trim().min(1).max(500),
    idempotencyKey: z.uuid(),
  })
  .strict()

interface Actor {
  uid: string
  claims: AdminClaims
}

function assertCanAskForHelp(status: ReportStatus): void {
  const checked = !['draft_inbox', 'new', 'awaiting_verify'].includes(status)
  if (checked && status !== 'resolved' && !isTerminalReportStatus(status)) return
  throw new BantayogError(
    BantayogErrorCode.FAILED_PRECONDITION,
    `Cannot ask for help on a ${status} report`,
  )
}

/**
 * The agency cannot read reports, so the request carries what it needs to
 * decide. Never the reporter's name or number.
 */
function incidentCopy(
  report: Record<string, unknown>,
  lifeSafety: Awaited<ReturnType<typeof readResponderBrief>>['lifeSafety'],
  nowMs: number,
) {
  const text = (value: unknown, otherwise: string) =>
    typeof value === 'string' ? value : otherwise
  const { lat, lng } = (report.publicLocation ?? {}) as { lat?: unknown; lng?: unknown }
  return {
    reportType: text(report.reportType, 'other'),
    severity: text(report.severity, 'medium'),
    description: text(report.description, '').slice(0, 5000),
    municipalityLabel: text(report.municipalityLabel, text(report.municipalityId, '')),
    barangayId: text(report.barangayId, ''),
    submittedAt: typeof report.submittedAt === 'number' ? report.submittedAt : nowMs,
    ...(typeof lat === 'number' && typeof lng === 'number' && { location: { lat, lng } }),
    ...(lifeSafety && { lifeSafety }),
  }
}

export async function requestAgencyHelpCore(
  db: Firestore,
  deps: z.infer<typeof requestSchema> & { actor: Actor; now: Timestamp },
): Promise<{ requestId: string; status: 'pending' }> {
  const { now, ...payload } = deps
  const nowMs = now.toMillis()
  const { result } = await withIdempotency(
    db,
    {
      key: `requestAgencyHelp:${deps.actor.uid}:${deps.idempotencyKey}`,
      payload,
      now: () => nowMs,
    },
    () =>
      db.runTransaction(async (tx) => {
        const reportRef = db.collection('reports').doc(deps.reportId)
        const [reportSnap, agencySnap] = await Promise.all([
          tx.get(reportRef),
          tx.get(db.collection('agencies').doc(deps.agencyId)),
        ])
        const report = reportSnap.data()
        if (!report) throw new BantayogError(BantayogErrorCode.NOT_FOUND, 'Report not found')
        if (!agencySnap.exists) {
          throw new BantayogError(BantayogErrorCode.NOT_FOUND, 'Agency not found')
        }
        if (!coversTown(deps.actor.claims, report.municipalityId)) {
          throw new BantayogError(BantayogErrorCode.FORBIDDEN, 'Report not in your municipality')
        }
        assertCanAskForHelp(report.status as ReportStatus)

        // One request per agency per incident, so a double tap cannot ask twice.
        const requestId = deps.reportId + '_' + deps.agencyId
        const ref = db.collection('agency_assistance_requests').doc(requestId)
        const existing = (await tx.get(ref)).data()
        const stillOpen =
          existing?.status === 'accepted' ||
          (existing?.status === 'pending' && (existing.expiresAt as number) > nowMs)
        if (stillOpen) {
          throw new BantayogError(BantayogErrorCode.CONFLICT, 'This agency was already asked')
        }
        const brief = await readResponderBrief(tx, db, deps.reportId)
        const shortCode: unknown = agencySnap.data()?.shortCode
        tx.set(
          ref,
          agencyAssistanceRequestDocSchema.parse({
            reportId: deps.reportId,
            requestedByMunicipalId: deps.actor.uid,
            requestedByMunicipality: report.municipalityId as string,
            targetAgencyId: deps.agencyId,
            requestType: REQUEST_TYPES.find((type) => type === shortCode) ?? 'OTHER',
            message: deps.message ?? '',
            priority: brief.lifeSafety || report.severity === 'high' ? 'urgent' : 'normal',
            status: 'pending',
            fulfilledByDispatchIds: [],
            createdAt: nowMs,
            expiresAt: nowMs + REQUEST_LIFETIME_MS,
            schemaVersion: 1,
            incident: incidentCopy(report, brief.lifeSafety, nowMs),
          }),
        )
        return { requestId: ref.id, status: 'pending' as const }
      }),
  )
  return result
}

export async function declineAgencyHelpCore(
  db: Firestore,
  deps: z.infer<typeof declineSchema> & { actor: Actor; now: Timestamp },
): Promise<{ requestId: string; status: 'declined' }> {
  const { now, ...payload } = deps
  const { result } = await withIdempotency(
    db,
    {
      key: `declineAgencyHelp:${deps.actor.uid}:${deps.idempotencyKey}`,
      payload,
      now: () => now.toMillis(),
    },
    () =>
      db.runTransaction(async (tx) => {
        const ref = db.collection('agency_assistance_requests').doc(deps.requestId)
        const request = (await tx.get(ref)).data()
        if (
          !request ||
          !deps.actor.claims.agencyId ||
          request.targetAgencyId !== deps.actor.claims.agencyId
        ) {
          throw new BantayogError(
            BantayogErrorCode.FORBIDDEN,
            'This request is not for your agency',
          )
        }
        if (request.status !== 'pending') {
          throw new BantayogError(
            BantayogErrorCode.FAILED_PRECONDITION,
            `This request is already ${String(request.status)}`,
          )
        }
        tx.update(ref, {
          status: 'declined',
          declinedReason: deps.reason,
          respondedAt: now.toMillis(),
          respondedBy: deps.actor.uid,
        })
        return { requestId: deps.requestId, status: 'declined' as const }
      }),
  )
  return result
}

function agencyHelpCallable<T, R>(options: {
  name: string
  roles: readonly string[]
  schema: z.ZodType<T>
  core: (db: Firestore, deps: T & { actor: Actor; now: Timestamp }) => Promise<R>
}) {
  return onCall(
    {
      region: 'asia-southeast1',
      enforceAppCheck: shouldEnforceAppCheck(),
      maxInstances: 10,
      cors: getAdminCallableCorsOrigins(),
    },
    async (request: CallableRequest<unknown>) => {
      const { uid, claims } = requireAuth(request, options.roles)
      const parsed = options.schema.safeParse(request.data)
      if (!parsed.success) throw new HttpsError('invalid-argument', 'malformed payload')
      const now = Timestamp.now()
      try {
        await enforceRateLimit(adminDb, {
          key: `${options.name}:${uid}`,
          limit: 30,
          windowSeconds: 60,
          now,
        })
        return await options.core(adminDb, {
          ...parsed.data,
          actor: { uid, claims: toAdminClaims(claims) },
          now,
        })
      } catch (err: unknown) {
        if (err instanceof BantayogError) throw bantayogErrorToHttps(err)
        throw err
      }
    },
  )
}

export const requestAgencyHelp = agencyHelpCallable({
  name: 'requestAgencyHelp',
  roles: ['municipal_admin', 'provincial_superadmin'],
  schema: requestSchema,
  core: requestAgencyHelpCore,
})

export const declineAgencyHelp = agencyHelpCallable({
  name: 'declineAgencyHelp',
  roles: ['agency_admin'],
  schema: declineSchema,
  core: declineAgencyHelpCore,
})
