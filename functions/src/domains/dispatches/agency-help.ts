import type { Firestore } from 'firebase-admin/firestore'
import { z } from 'zod'
import {
  agencyAssistanceRequestDocSchema,
  BantayogError,
  BantayogErrorCode,
  type ReportStatus,
} from '@bantayog/shared-validators'
import { writeReportEvent } from '../reports/report-event.js'
import { reportedAt } from '../reports/report-time.js'
import { adminCallable, onceForAdmin, type AdminDeps } from '../shared/admin-callable.js'
import { coversTown, isActiveTeamStatus } from './dispatch-scope.js'
import { readTeamsInTrouble, writeMovedOn } from './moved-on.js'
import { readResponderBrief, type ResponderBrief } from './responder-brief.js'

/** After this the town is told nobody answered, and can ask someone else. */
const REQUEST_LIFETIME_MS = 30 * 60 * 1000
/** People trapped or hurt cannot wait half an hour to hear that nobody is coming. */
export const URGENT_LIFETIME_MS = 5 * 60 * 1000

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

const withdrawSchema = z
  .object({ requestId: z.string().min(1).max(128), idempotencyKey: z.uuid() })
  .strict()

// Checked by the town, and not finished.
const CAN_ASK: ReportStatus[] = [
  'verified',
  'reopened',
  'assigned',
  'acknowledged',
  'en_route',
  'on_scene',
]

function assertCanAskForHelp(status: ReportStatus): void {
  if (CAN_ASK.includes(status)) return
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
  { lifeSafety, place }: ResponderBrief,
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
    submittedAt: reportedAt(report) || nowMs,
    ...(typeof lat === 'number' && typeof lng === 'number' && { location: { lat, lng } }),
    ...place,
    ...(lifeSafety && { lifeSafety }),
  }
}

export async function requestAgencyHelpCore(
  db: Firestore,
  deps: AdminDeps<z.infer<typeof requestSchema>>,
): Promise<{ requestId: string; status: 'pending' }> {
  const nowMs = deps.now.toMillis()
  return onceForAdmin(db, 'requestAgencyHelp', deps, () =>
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
      const inTrouble = await readTeamsInTrouble(tx, db, deps.reportId, nowMs)
      const brief = await readResponderBrief(tx, db, deps.reportId)
      const atRisk = brief.lifeSafety?.trapped === true || brief.lifeSafety?.injured === true
      const shortCode: unknown = agencySnap.data()?.shortCode
      writeMovedOn(tx, inTrouble, nowMs)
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
          expiresAt: nowMs + (atRisk ? URGENT_LIFETIME_MS : REQUEST_LIFETIME_MS),
          schemaVersion: 1,
          incident: incidentCopy(report, brief, nowMs),
        }),
      )
      writeReportEvent(tx, db, {
        eventType: 'agency_asked',
        reportId: deps.reportId,
        agencyId: deps.agencyId,
        actor: deps.actor.uid,
        at: nowMs,
      })
      return { requestId: ref.id, status: 'pending' as const }
    }),
  )
}

export async function declineAgencyHelpCore(
  db: Firestore,
  deps: AdminDeps<z.infer<typeof declineSchema>>,
): Promise<{ requestId: string; status: 'declined' }> {
  const nowMs = deps.now.toMillis()
  return onceForAdmin(db, 'declineAgencyHelp', deps, () =>
    db.runTransaction(async (tx) => {
      const ref = db.collection('agency_assistance_requests').doc(deps.requestId)
      const request = (await tx.get(ref)).data()
      if (
        !request ||
        !deps.actor.claims.agencyId ||
        request.targetAgencyId !== deps.actor.claims.agencyId
      ) {
        throw new BantayogError(BantayogErrorCode.FORBIDDEN, 'This request is not for your agency')
      }
      // An agency whose team could not go may still have to say no after all.
      const teamIds = (request.fulfilledByDispatchIds ?? []) as string[]
      const teams = await Promise.all(
        teamIds.map((id) => tx.get(db.collection('dispatches').doc(id))),
      )
      const nobodyGoing =
        request.status === 'accepted' && !teams.some((t) => isActiveTeamStatus(t.data()?.status))
      if (request.status !== 'pending' && !nobodyGoing) {
        throw new BantayogError(
          BantayogErrorCode.FAILED_PRECONDITION,
          `This request is already ${String(request.status)}`,
        )
      }
      tx.update(ref, {
        status: 'declined',
        declinedReason: deps.reason,
        respondedAt: nowMs,
        respondedBy: deps.actor.uid,
      })
      writeReportEvent(tx, db, {
        eventType: 'agency_declined',
        reportId: request.reportId as string,
        agencyId: deps.actor.claims.agencyId,
        actor: deps.actor.uid,
        at: nowMs,
        reason: deps.reason,
      })
      return { requestId: deps.requestId, status: 'declined' as const }
    }),
  )
}

/** Asked by mistake, or not needed any more. Once they sent someone, that team is stopped instead. */
export async function withdrawAgencyHelpCore(
  db: Firestore,
  deps: AdminDeps<z.infer<typeof withdrawSchema>>,
): Promise<{ requestId: string; status: 'withdrawn' }> {
  const nowMs = deps.now.toMillis()
  return onceForAdmin(db, 'withdrawAgencyHelp', deps, () =>
    db.runTransaction(async (tx) => {
      const ref = db.collection('agency_assistance_requests').doc(deps.requestId)
      const request = (await tx.get(ref)).data()
      if (!request || !coversTown(deps.actor.claims, request.requestedByMunicipality)) {
        throw new BantayogError(BantayogErrorCode.FORBIDDEN, 'Request not in your municipality')
      }
      if (request.status !== 'pending') {
        throw new BantayogError(
          BantayogErrorCode.FAILED_PRECONDITION,
          `This request is already ${String(request.status)}`,
        )
      }
      tx.update(ref, { status: 'withdrawn', respondedAt: nowMs, respondedBy: deps.actor.uid })
      writeReportEvent(tx, db, {
        eventType: 'agency_withdrawn',
        reportId: request.reportId as string,
        agencyId: request.targetAgencyId as string,
        actor: deps.actor.uid,
        at: nowMs,
      })
      return { requestId: deps.requestId, status: 'withdrawn' as const }
    }),
  )
}

export const requestAgencyHelp = adminCallable({
  name: 'requestAgencyHelp',
  roles: ['municipal_admin', 'provincial_superadmin'],
  schema: requestSchema,
  core: requestAgencyHelpCore,
})

export const declineAgencyHelp = adminCallable({
  name: 'declineAgencyHelp',
  roles: ['agency_admin'],
  schema: declineSchema,
  core: declineAgencyHelpCore,
})

export const withdrawAgencyHelp = adminCallable({
  name: 'withdrawAgencyHelp',
  roles: ['municipal_admin', 'provincial_superadmin'],
  schema: withdrawSchema,
  core: withdrawAgencyHelpCore,
})
