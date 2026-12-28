import type { DocumentReference, Firestore, Transaction } from 'firebase-admin/firestore'
import { BantayogError, BantayogErrorCode } from '@bantayog/shared-validators'
import type { AdminClaims } from './dispatch-scope.js'
import { needsMoreFromAgency } from './moved-on.js'

interface Asked {
  requestId: string | undefined
  reportId: string
  claims: AdminClaims
  nowMs: number
}

/**
 * The town already took this agency's people, whoever sent them. While one of
 * them could not go, or is asking for help, the agency may send another.
 */
async function assertOwnTeamNeedsHelp(
  tx: Transaction,
  db: Firestore,
  { reportId, claims, nowMs }: Asked,
): Promise<void> {
  const teams = await tx.get(db.collection('dispatches').where('reportId', '==', reportId))
  const own = teams.docs
    .map((d) => d.data())
    .filter((team) => {
      const { agencyId } = (team.assignedTo ?? {}) as { agencyId?: string }
      return Boolean(claims.agencyId) && agencyId === claims.agencyId
    })
  if (own.some((team) => needsMoreFromAgency(team, nowMs))) return
  throw new BantayogError(BantayogErrorCode.FORBIDDEN, 'An agency needs a request for help')
}

/**
 * An agency works only on incidents a town asked it to help with, or gave to
 * one of its people. Checked in the same transaction as the dispatch, so an
 * expired or withdrawn request cannot still send people. Null when no request
 * is involved. Call before the transaction's first write.
 */
export async function readAgencyRequest(
  tx: Transaction,
  db: Firestore,
  args: Asked,
): Promise<{ ref: DocumentReference; dispatchIds: string[] } | null> {
  if (!args.requestId) {
    await assertOwnTeamNeedsHelp(tx, db, args)
    return null
  }
  const ref = db.collection('agency_assistance_requests').doc(args.requestId)
  const request = (await tx.get(ref)).data()
  if (
    !request ||
    !args.claims.agencyId ||
    request.targetAgencyId !== args.claims.agencyId ||
    request.reportId !== args.reportId
  ) {
    throw new BantayogError(BantayogErrorCode.FORBIDDEN, 'This request is not for your agency')
  }
  const expired = request.status === 'pending' && (request.expiresAt as number) <= args.nowMs
  if (expired || (request.status !== 'pending' && request.status !== 'accepted')) {
    throw new BantayogError(
      BantayogErrorCode.FAILED_PRECONDITION,
      `This request is ${expired ? 'expired' : String(request.status)}`,
    )
  }
  return { ref, dispatchIds: (request.fulfilledByDispatchIds as string[] | undefined) ?? [] }
}
