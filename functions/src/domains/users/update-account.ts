import type { UpdateRequest, UserRecord } from 'firebase-admin/auth'
import type { Firestore } from 'firebase-admin/firestore'
import { z } from 'zod'
import { BantayogError, BantayogErrorCode, SKILLS } from '@bantayog/shared-validators'
import { adminAuth } from '../../admin-init.js'
import { ADMIN_ROLES, managesResponder, type AdminClaims } from '../dispatches/dispatch-scope.js'
import { adminCallable, onceForAdmin, type AdminDeps } from '../shared/admin-callable.js'
import { buildClaimRevocationDoc } from './custom-claims.js'
import {
  notYours,
  readAccount,
  refuseOnAJob,
  refuseOtherTowns,
  type Account,
} from './manage-account.js'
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
    /** Only a responder has any. */
    specializations: z.array(z.enum(SKILLS)).optional(),
    idempotencyKey: z.uuid(),
  })
  .strict()

/** A changed email is a way into the account, so an office account is for the province only. */
const mayEdit = (claims: AdminClaims, account: Account) =>
  claims.role === 'provincial_superadmin' ||
  (account.role === 'responder' && managesResponder(claims, account))

const given = (fields: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined))

const hasAny = (fields: object) => Object.keys(fields).length > 0

type Deps = AdminDeps<z.input<typeof schema>>
type Post = Partial<Record<'agencyId' | 'municipalityId', string>>

/** Who it is, and the office they move to. Empty when they stay where they are. */
async function readAllowed(db: Firestore, deps: Deps): Promise<{ account: Account; post: Post }> {
  const { claims } = deps.actor
  const account = await readAccount(db, deps.uid)
  const post: Post = given({ agencyId: deps.agencyId, municipalityId: deps.municipalityId })
  // Nobody may hand a person over to an office that is not theirs either.
  if (!mayEdit(claims, account) || !mayEdit(claims, { ...account, ...post })) throw notYours()
  refuseOtherTowns(claims, deps.municipalityId)
  if (account.role === 'provincial_superadmin' && hasAny(post)) {
    throw new BantayogError(BantayogErrorCode.INVALID_ARGUMENT, 'the province has no town')
  }
  if (deps.specializations && account.role !== 'responder') {
    throw new BantayogError(BantayogErrorCode.INVALID_ARGUMENT, 'only a responder has skills')
  }
  if (deps.agencyId) await requireAgency(db, deps.agencyId)
  return { account, post }
}

/** What their sign-in says about where they work. */
const scopeOf = (post: Post) => ({
  ...post,
  ...(post.municipalityId && { permittedMunicipalityIds: [post.municipalityId] }),
})

interface Change {
  account: Account
  post: Post
  fields: Record<string, unknown>
  at: number
}

function saveAccount(
  db: Firestore,
  { uid, actor, specializations }: Deps,
  change: Change,
): Promise<void> {
  const { account, post, at } = change
  const fields = { ...change.fields, ...post }
  // eslint-disable-next-line @typescript-eslint/require-await
  return db.runTransaction(async (tx) => {
    const user = { uid, role: account.role, ...fields, updatedAt: at }
    tx.set(db.collection('users').doc(uid), user, { merge: true })
    // Not `updatedAt`: the office takes that for the last time this person was heard from.
    if (account.role === 'responder') {
      const more = given({ specializations })
      tx.update(db.collection('responders').doc(uid), { ...fields, ...more, changedAt: at })
    }
    if (hasAny(post)) {
      tx.update(db.collection('active_accounts').doc(uid), { ...scopeOf(post), updatedAt: at })
      tx.set(
        db.collection('claim_revocations').doc(uid),
        buildClaimRevocationDoc(uid, at, 'claims_updated'),
      )
    }
    writeAccountAudit(tx, db, {
      ...{ actor, targetUid: uid, targetRole: account.role, action: 'changed', at },
    })
  })
}

async function changeSignIn(uid: string, changes: UpdateRequest): Promise<void> {
  if (!hasAny(changes)) return
  await adminAuth.updateUser(uid, changes).catch((err: unknown) => {
    throw emailRefusal(err)
  })
}

/** The record could not be saved, so the sign-in must not say something else. */
async function putSignInBack(before: UserRecord, isNewEmail: boolean): Promise<void> {
  const { uid, displayName, email, emailVerified } = before
  await adminAuth
    .updateUser(uid, {
      displayName: displayName ?? null,
      ...(isNewEmail && email && { email, emailVerified }),
    })
    .catch((err: unknown) => {
      console.error('[updateAccount] could not put the sign-in back:', uid, err)
    })
}

export async function updateAccountCore(
  db: Firestore,
  deps: Deps,
): Promise<{ uid: string; isSignedOut: boolean }> {
  return onceForAdmin(db, 'updateAccount', deps, async () => {
    const { uid, displayName, phone } = deps
    const email = deps.email?.toLowerCase()
    const { account, post } = await readAllowed(db, deps)
    const isMoved = hasAny(post)
    const before = await adminAuth.getUser(uid)
    const isNewEmail = email !== undefined && email !== before.email
    // Both sign the person out.
    const isSignedOut = isMoved || isNewEmail
    if (isSignedOut) await refuseOnAJob(db, uid)

    await changeSignIn(
      uid,
      given({ displayName, ...(isNewEmail && { email, emailVerified: false }) }),
    )
    const at = deps.now.toMillis()
    const fields = given({ displayName, email, phone })
    try {
      await saveAccount(db, deps, { account, post, fields, at })
    } catch (err: unknown) {
      await putSignInBack(before, isNewEmail)
      throw err
    }
    if (isMoved) {
      const claims = { ...before.customClaims, ...scopeOf(post), lastClaimIssuedAt: at }
      await adminAuth.setCustomUserClaims(uid, claims)
    }
    if (isSignedOut) await adminAuth.revokeRefreshTokens(uid)
    return { uid, isSignedOut }
  })
}

export const updateAccount = adminCallable({
  name: 'updateAccount',
  roles: ADMIN_ROLES,
  schema,
  core: updateAccountCore,
})
