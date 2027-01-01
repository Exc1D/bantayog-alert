import type { Firestore, Query, QuerySnapshot } from 'firebase-admin/firestore'
import { BantayogError, BantayogErrorCode } from '@bantayog/shared-validators'
import { adminAuth } from '../../admin-init.js'
import {
  isActiveTeamStatus,
  managesResponder,
  type AdminClaims,
} from '../dispatches/dispatch-scope.js'
import { buildClaimRevocationDoc } from './custom-claims.js'

export type AccountStatus = 'active' | 'suspended' | 'revoked'

export interface Account {
  role: string
  municipalityId?: string
  agencyId?: string
}

const word = (value: unknown) => (typeof value === 'string' && value ? value : undefined)

/**
 * The one record that every account has, however it was made. The security rules
 * read it too, so it is what decides.
 */
export async function readAccount(db: Firestore, uid: string): Promise<Account> {
  const data = (await db.collection('active_accounts').doc(uid).get()).data()
  const role = word(data?.role)
  if (!role || role === 'citizen') {
    throw new BantayogError(BantayogErrorCode.NOT_FOUND, `No office or responder account '${uid}'`)
  }
  const municipalityId = word(data?.municipalityId)
  const agencyId = word(data?.agencyId)
  return { role, ...(municipalityId && { municipalityId }), ...(agencyId && { agencyId }) }
}

export const notYours = () =>
  new BantayogError(BantayogErrorCode.FORBIDDEN, 'This account is not one of yours')

/**
 * Signing someone out on a job leaves them without the map and the SOS button, and the office
 * without them. In a transaction pass its own `get`, so nobody is sent in the same moment.
 */
export async function refuseOnAJob(
  db: Firestore,
  uid: string,
  get: (query: Query) => Promise<QuerySnapshot> = (query) => query.get(),
): Promise<void> {
  const sent = await get(db.collection('dispatches').where('assignedTo.uid', '==', uid))
  if (sent.docs.some((doc) => isActiveTeamStatus(doc.data().status))) {
    throw new BantayogError(BantayogErrorCode.FAILED_PRECONDITION, 'They are on a job now')
  }
}

/** An agency has people in the towns it covers. It cannot put them anywhere else. */
export function refuseOtherTowns(claims: AdminClaims, municipalityId: string | undefined): void {
  const towns = [claims.municipalityId, ...(claims.permittedMunicipalityIds ?? [])]
  if (claims.role === 'agency_admin' && municipalityId && !towns.includes(municipalityId)) {
    throw new BantayogError(
      BantayogErrorCode.FORBIDDEN,
      'municipalityId outside caller jurisdiction',
    )
  }
}

/** Who may close an account, or take its second step off. */
export function mayControl(claims: AdminClaims, account: Account): boolean {
  if (claims.role === 'provincial_superadmin') return true
  if (account.role === 'responder') return managesResponder(claims, account)
  return (
    claims.role === 'municipal_admin' &&
    account.role !== 'provincial_superadmin' &&
    account.municipalityId !== undefined &&
    account.municipalityId === claims.municipalityId
  )
}

/**
 * Makes a change of status count everywhere at once. The sign-in alone is not
 * enough: a token that was already given out stays good for up to an hour, and
 * the security rules look at active_accounts instead.
 */
export async function applyStatus(
  db: Firestore,
  uid: string,
  status: AccountStatus,
  at: number,
): Promise<void> {
  const batch = db.batch()
  batch.set(
    db.collection('active_accounts').doc(uid),
    { accountStatus: status, updatedAt: at },
    { merge: true },
  )
  batch.set(
    db.collection('claim_revocations').doc(uid),
    buildClaimRevocationDoc(uid, at, status === 'active' ? 'claims_updated' : 'suspended'),
  )
  await batch.commit()
  const { customClaims } = await adminAuth.getUser(uid)
  await adminAuth.setCustomUserClaims(uid, {
    ...customClaims,
    accountStatus: status,
    lastClaimIssuedAt: at,
  })
  await adminAuth.updateUser(uid, { disabled: status !== 'active' })
  await adminAuth.revokeRefreshTokens(uid)
}
