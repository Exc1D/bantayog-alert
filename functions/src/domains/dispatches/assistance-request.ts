import type { DocumentReference, Firestore, Transaction } from 'firebase-admin/firestore'
import { BantayogError, BantayogErrorCode } from '@bantayog/shared-validators'
import type { AdminClaims } from './dispatch-scope.js'

/**
 * An agency works only on incidents a town asked it to help with. Checked in
 * the same transaction as the dispatch, so an expired or withdrawn request
 * cannot still send people. Call before the transaction's first write.
 */
export async function readOpenRequestForAgency(
  tx: Transaction,
  db: Firestore,
  args: { requestId: string | undefined; reportId: string; claims: AdminClaims; nowMs: number },
): Promise<{ ref: DocumentReference; dispatchIds: string[] }> {
  if (!args.requestId) {
    throw new BantayogError(BantayogErrorCode.FORBIDDEN, 'An agency needs a request for help')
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
