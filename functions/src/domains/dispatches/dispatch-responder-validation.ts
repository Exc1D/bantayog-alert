import type { Firestore, Transaction, Timestamp } from 'firebase-admin/firestore'
import {
  BantayogError,
  BantayogErrorCode,
  isValidReportTransition,
  type ReportStatus,
} from '@bantayog/shared-validators'
import { readOpenRequestForAgency } from './assistance-request.js'
import {
  coversTown,
  isActiveTeamStatus,
  managesResponder,
  readActiveTeams,
  type ActiveTeam,
  type AdminClaims,
} from './dispatch-scope.js'

export interface DispatchResponderCoreDeps {
  reportId: string
  responderUid: string
  /** The town's request this answers. Required for an agency admin. */
  requestId?: string
  idempotencyKey: string
  actor: { uid: string; claims: AdminClaims }
  now: Timestamp
}

// A report that already has a team can take another: fire truck and ambulance.
const SENDABLE_STATUSES: readonly string[] = [
  'verified',
  'reopened',
  'assigned',
  'acknowledged',
  'en_route',
  'on_scene',
]

// The responder sets this in their own app. Read inside the transaction, so
// someone who just went off duty is not dispatched from a stale admin screen.
function assertResponderAvailable(responder: Record<string, unknown>, responderUid: string): void {
  if (responder.availabilityStatus === 'available') return
  throw new BantayogError(
    BantayogErrorCode.INVALID_STATUS_TRANSITION,
    'Responder is not available',
    { responderUid },
  )
}

/** The report's status, if a team may be sent to it now. */
function sendableStatus(status: unknown, hasOtherTeams: boolean): ReportStatus {
  const from = status as ReportStatus
  // Without another team the report must still be able to become 'assigned'.
  const canSend = hasOtherTeams || from === 'assigned' || isValidReportTransition(from, 'assigned')
  if (typeof status === 'string' && SENDABLE_STATUSES.includes(status) && canSend) return from
  throw new BantayogError(
    BantayogErrorCode.INVALID_STATUS_TRANSITION,
    `Cannot dispatch from status ${String(status)}`,
  )
}

interface ValidateDispatchTransactionArgs {
  tx: Transaction
  db: Firestore
  deps: DispatchResponderCoreDeps
  reportRef: FirebaseFirestore.DocumentReference
  responderRef: FirebaseFirestore.DocumentReference
  dispatchRef: FirebaseFirestore.DocumentReference
}

export async function validateDispatchTransaction({
  tx,
  db,
  deps,
  reportRef,
  responderRef,
  dispatchRef,
}: ValidateDispatchTransactionArgs): Promise<{
  report: Record<string, unknown>
  responder: { agencyId: string; municipalityId: string } & Record<string, unknown>
  from: ReportStatus
  otherTeams: ActiveTeam[]
  openSos: Record<string, unknown>
  request: Awaited<ReturnType<typeof readOpenRequestForAgency>> | null
}> {
  const [reportSnap, responderSnap, dispatchSnap, otherTeams] = await Promise.all([
    tx.get(reportRef),
    tx.get(responderRef),
    tx.get(dispatchRef),
    readActiveTeams(tx, db, deps.reportId, dispatchRef.id),
  ])
  const { claims } = deps.actor
  const isAgency = claims.role === 'agency_admin'

  if (!reportSnap.exists) {
    throw new BantayogError(BantayogErrorCode.NOT_FOUND, 'Report not found')
  }
  if (!responderSnap.exists) {
    throw new BantayogError(BantayogErrorCode.NOT_FOUND, 'Responder not found')
  }
  const report = reportSnap.data() as Record<string, unknown>
  const responder = responderSnap.data() as Record<string, unknown>

  if (typeof report.municipalityId !== 'string' || !report.municipalityId) {
    throw new BantayogError(BantayogErrorCode.INVALID_ARGUMENT, 'Report missing municipalityId')
  }
  if (typeof responder.municipalityId !== 'string' || !responder.municipalityId) {
    throw new BantayogError(BantayogErrorCode.INVALID_ARGUMENT, 'Responder missing municipalityId')
  }
  if (!isAgency && !coversTown(claims, report.municipalityId)) {
    throw new BantayogError(BantayogErrorCode.FORBIDDEN, 'Report not in your municipality')
  }
  if (!managesResponder(claims, responder)) {
    throw new BantayogError(BantayogErrorCode.FORBIDDEN, 'Responder is not one of yours')
  }
  const request = isAgency
    ? await readOpenRequestForAgency(tx, db, {
        requestId: deps.requestId,
        reportId: deps.reportId,
        claims,
        nowMs: deps.now.toMillis(),
      })
    : null
  if (responder.isActive !== true) {
    throw new BantayogError(BantayogErrorCode.INVALID_STATUS_TRANSITION, 'Responder is not active')
  }
  if (typeof responder.agencyId !== 'string' || !responder.agencyId) {
    throw new BantayogError(BantayogErrorCode.INVALID_ARGUMENT, 'Responder missing agencyId')
  }

  assertResponderAvailable(responder, deps.responderUid)

  const from = sendableStatus(report.status, otherTeams.length > 0)
  if (isActiveTeamStatus(dispatchSnap.data()?.status)) {
    throw new BantayogError(
      BantayogErrorCode.INVALID_STATUS_TRANSITION,
      'This responder is already on this incident',
    )
  }

  // After validation, we know these fields exist and have correct types.
  // Spread first so validated fields always win if keys overlap.
  const validatedResponder = {
    ...responder,
    agencyId: responder.agencyId,
    municipalityId: responder.municipalityId,
  }

  // Sending the same person again writes a new dispatch over the old one. An SOS
  // nobody has answered must survive that.
  const earlier = dispatchSnap.data()
  const openSos =
    earlier?.sosOpen === true
      ? { sosOpen: true, sosTriggeredAt: earlier.sosTriggeredAt, sosByUid: earlier.sosByUid }
      : {}

  return { report, responder: validatedResponder, from, otherTeams, request, openSos }
}
