import type { Firestore } from 'firebase-admin/firestore'
import { z } from 'zod'
import { BantayogError, BantayogErrorCode } from '@bantayog/shared-validators'
import { adminAuth } from '../../admin-init.js'
import {
  ADMIN_ROLES,
  isActiveTeamStatus,
  managesResponder,
  type AdminClaims,
} from '../dispatches/dispatch-scope.js'
import { adminCallable, onceForAdmin, type AdminDeps } from '../shared/admin-callable.js'
import { buildClaimRevocationDoc } from './custom-claims.js'
import { notYours, readAccount, refuseOtherTowns, type Account } from './manage-account.js'
import { emailRefusal, personFields, requireAgency, writeAccountAudit } from './open-account.js'

/** Only what changes. */
const schema = z
  .object({
    uid: z.string().min(1).max(128),
    displayName: personFields.displayName.optional(),
    email: personFields.email.optional(),
    phone: personFields.phone.optional(),
    agencyId: z.string().min(1).max(128).optional(),
    municipalityId: z.string().min(1).max(128).optional(),
    idempotencyKey: z.uuid(),
  })
  .strict()

/** A changed email is a way into the account, so an office account is for the province only. */
const mayEdit = (claims: AdminClaims, account: Account) =>
  claims.role === 'provincial_superadmin' ||
  (account.role === 'responder' && managesResponder(claims, account))

async function refuseOnAJob(db: Firestore, uid: string): Promise<void> {
  const sent = await db.collection('dispatches').where('assignedTo.uid', '==', uid).get()
  if (sent.docs.some((doc) => isActiveTeamStatus(doc.data().status))) {
    throw new BantayogError(BantayogErrorCode.FAILED_PRECONDITION, 'They are on a job now')
  }
}

const given = (fields: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined))

export async function updateAccountCore(
  db: Firestore,
  deps: AdminDeps<z.input<typeof schema>>,
): Promise<{ uid: string; isSignedOut: boolean }> {
  return onceForAdmin(db, 'updateAccount', deps, async () => {
    const { uid, displayName, phone, actor } = deps
    const email = deps.email?.toLowerCase()
    const account = await readAccount(db, uid)
    const post = given({ agencyId: deps.agencyId, municipalityId: deps.municipalityId })
    const isMoved = Object.keys(post).length > 0
    // Nobody may hand a person over to an office that is not theirs either.
    if (!mayEdit(actor.claims, account) || !mayEdit(actor.claims, { ...account, ...post })) {
      throw notYours()
    }
    refuseOtherTowns(actor.claims, deps.municipalityId)
    if (account.role === 'provincial_superadmin' && isMoved) {
      throw new BantayogError(BantayogErrorCode.INVALID_ARGUMENT, 'the province has no town')
    }
    if (deps.agencyId) await requireAgency(db, deps.agencyId)

    const before = await adminAuth.getUser(uid)
    const isNewEmail = email !== undefined && email !== before.email
    // Both sign the person out. On a job that would leave them without the map.
    if (isMoved || isNewEmail) await refuseOnAJob(db, uid)

    const signIn = given({
      displayName,
      ...(isNewEmail && { email, emailVerified: false }),
    })
    if (Object.keys(signIn).length > 0) {
      await adminAuth.updateUser(uid, signIn).catch((err: unknown) => {
        throw emailRefusal(err)
      })
    }

    const at = deps.now.toMillis()
    try {
      // eslint-disable-next-line @typescript-eslint/require-await
      await db.runTransaction(async (tx) => {
        const fields = { ...given({ displayName, email, phone }), ...post, updatedAt: at }
        tx.set(
          db.collection('users').doc(uid),
          { uid, role: account.role, ...fields },
          { merge: true },
        )
        if (account.role === 'responder') tx.update(db.collection('responders').doc(uid), fields)
        if (isMoved) {
          tx.update(db.collection('active_accounts').doc(uid), {
            ...post,
            ...(deps.municipalityId && { permittedMunicipalityIds: [deps.municipalityId] }),
            updatedAt: at,
          })
          tx.set(
            db.collection('claim_revocations').doc(uid),
            buildClaimRevocationDoc(uid, at, 'claims_updated'),
          )
        }
        writeAccountAudit(tx, db, {
          ...{ actor, targetUid: uid, targetRole: account.role, action: 'changed', at },
        })
      })
    } catch (err: unknown) {
      await adminAuth
        .updateUser(uid, {
          displayName: before.displayName ?? null,
          ...(isNewEmail &&
            before.email && { email: before.email, emailVerified: before.emailVerified }),
        })
        .catch((undoErr: unknown) => {
          console.error('[updateAccount] could not put the sign-in back:', uid, undoErr)
        })
      throw err
    }

    if (isMoved) {
      await adminAuth.setCustomUserClaims(uid, {
        ...before.customClaims,
        ...post,
        ...(deps.municipalityId && { permittedMunicipalityIds: [deps.municipalityId] }),
        lastClaimIssuedAt: at,
      })
    }
    if (isMoved || isNewEmail) await adminAuth.revokeRefreshTokens(uid)
    return { uid, isSignedOut: isMoved || isNewEmail }
  })
}

export const updateAccount = adminCallable({
  name: 'updateAccount',
  roles: ADMIN_ROLES,
  schema,
  core: updateAccountCore,
})
