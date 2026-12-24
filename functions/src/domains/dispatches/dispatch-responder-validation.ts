import type { Transaction, Timestamp } from 'firebase-admin/firestore'
import {
  BantayogError,
  BantayogErrorCode,
  isValidReportTransition,
} from '@bantayog/shared-validators'

export interface DispatchResponderCoreDeps {
  reportId: string
  responderUid: string
  idempotencyKey: string
  actor: {
    uid: string
    claims: { role?: string; municipalityId?: string; permittedMunicipalityIds?: string[] }
  }
  now: Timestamp
}

function getActorMunicipalityIds(deps: DispatchResponderCoreDeps): string[] {
  if (deps.actor.claims.municipalityId) {
    return [deps.actor.claims.municipalityId]
  }
  if (deps.actor.claims.permittedMunicipalityIds?.length) {
    return deps.actor.claims.permittedMunicipalityIds
  }
  return []
}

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

interface ValidateDispatchTransactionArgs {
  tx: Transaction
  deps: DispatchResponderCoreDeps
  reportRef: FirebaseFirestore.DocumentReference
  responderRef: FirebaseFirestore.DocumentReference
}

export async function validateDispatchTransaction({
  tx,
  deps,
  reportRef,
  responderRef,
}: ValidateDispatchTransactionArgs): Promise<{
  report: Record<string, unknown>
  responder: { agencyId: string; municipalityId: string } & Record<string, unknown>
  from: 'verified'
}> {
  const [reportSnap, responderSnap] = await Promise.all([tx.get(reportRef), tx.get(responderRef)])

  const actorMuniIds = getActorMunicipalityIds(deps)
  if (actorMuniIds.length === 0) {
    throw new BantayogError(BantayogErrorCode.INVALID_ARGUMENT, 'municipalityId is required')
  }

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
  if (!actorMuniIds.includes(report.municipalityId)) {
    throw new BantayogError(BantayogErrorCode.FORBIDDEN, 'Report not in your municipality')
  }
  if (!actorMuniIds.includes(responder.municipalityId)) {
    throw new BantayogError(BantayogErrorCode.FORBIDDEN, 'Responder not in your municipality')
  }
  if (responder.isActive !== true) {
    throw new BantayogError(BantayogErrorCode.INVALID_STATUS_TRANSITION, 'Responder is not active')
  }
  if (typeof responder.agencyId !== 'string' || !responder.agencyId) {
    throw new BantayogError(BantayogErrorCode.INVALID_ARGUMENT, 'Responder missing agencyId')
  }

  assertResponderAvailable(responder, deps.responderUid)

  const rawStatus = report.status
  if (typeof rawStatus !== 'string') {
    throw new BantayogError(
      BantayogErrorCode.INVALID_STATUS_TRANSITION,
      'Report status is not a string',
    )
  }
  const to = 'assigned' as const
  if (rawStatus !== 'verified' || !isValidReportTransition(rawStatus, to)) {
    throw new BantayogError(
      BantayogErrorCode.INVALID_STATUS_TRANSITION,
      `Cannot dispatch from status ${rawStatus}`,
    )
  }
  const from = 'verified' as const

  // After validation, we know these fields exist and have correct types.
  // Spread first so validated fields always win if keys overlap.
  const validatedResponder = {
    ...responder,
    agencyId: responder.agencyId,
    municipalityId: responder.municipalityId,
  }

  return { report, responder: validatedResponder, from }
}
