import type { DocumentData, Firestore, Transaction } from 'firebase-admin/firestore'
import { BantayogError, BantayogErrorCode } from '@bantayog/shared-validators'

const ACTIVE_STATES = ['accepted', 'acknowledged', 'en_route', 'on_scene']

export interface AssignedDispatch {
  status: string
  assignedTo: { uid: string; agencyId: string; municipalityId: string }
  reportId: string
}

/** Long enough to get home from the longest job. */
const RECENT_MS = 12 * 60 * 60 * 1000

/** Reads a dispatch inside `tx`, for the person it was given to and nobody else. */
async function readOwnDispatch(
  tx: Transaction,
  db: Firestore,
  dispatchId: string,
  uid: string,
): Promise<DocumentData & AssignedDispatch> {
  const dispatch = (await tx.get(db.collection('dispatches').doc(dispatchId))).data()
  if (!dispatch) throw new BantayogError(BantayogErrorCode.NOT_FOUND, 'Dispatch not found')
  if ((dispatch.assignedTo as { uid?: string } | undefined)?.uid !== uid) {
    throw new BantayogError(BantayogErrorCode.FORBIDDEN, 'Not assigned to this dispatch')
  }
  return dispatch as DocumentData & AssignedDispatch
}

/**
 * For an SOS, and for what a team saw. Both count although the job is over: the
 * office can call a job off while its team stands in the water without signal.
 */
export async function readRecentOwnDispatch(
  tx: Transaction,
  db: Firestore,
  { dispatchId, uid, now }: { dispatchId: string; uid: string; now: number },
): Promise<DocumentData & AssignedDispatch> {
  const dispatch = await readOwnDispatch(tx, db, dispatchId, uid)
  const times = [dispatch.dispatchedAt, dispatch.statusUpdatedAt, dispatch.lastStatusAt]
  const last = Math.max(...times.map((at) => (typeof at === 'number' ? at : 0)))
  if (now - last > RECENT_MS) {
    throw new BantayogError(BantayogErrorCode.FAILED_PRECONDITION, 'This job is long over')
  }
  return dispatch
}

// Reads a dispatch inside `tx` and asserts the caller is its assigned
// responder and the dispatch is still active (accepted through on_scene).
export async function readActiveAssignedDispatch(
  db: Firestore,
  tx: Transaction,
  dispatchId: string,
  uid: string,
): Promise<AssignedDispatch> {
  const dispatch = await readOwnDispatch(tx, db, dispatchId, uid)
  if (!ACTIVE_STATES.includes(dispatch.status)) {
    throw new BantayogError(
      BantayogErrorCode.FAILED_PRECONDITION,
      `Dispatch must be active (current: ${dispatch.status})`,
    )
  }
  return dispatch
}
