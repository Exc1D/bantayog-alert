import type { Firestore } from 'firebase-admin/firestore'
import { z } from 'zod'
import { BantayogError, BantayogErrorCode, logDimension } from '@bantayog/shared-validators'
import { adminAuth } from '../../admin-init.js'
import { ADMIN_ROLES } from '../dispatches/dispatch-scope.js'
import { adminCallable, onceForAdmin, type AdminDeps } from '../shared/admin-callable.js'
import {
  applyStatus,
  mayControl,
  notYours,
  readAccount,
  type AccountStatus,
} from './manage-account.js'
import { writeAccountAudit } from './open-account.js'

const log = logDimension('userManagement')

const schema = z.object({ uid: z.string().min(1).max(128), idempotencyKey: z.uuid() }).strict()
type Deps = AdminDeps<z.infer<typeof schema>>

function refuseSelf({ uid, actor }: Deps): void {
  if (uid === actor.uid) {
    throw new BantayogError(
      BantayogErrorCode.FORBIDDEN,
      'You cannot do this to your own account. Ask another provincial admin',
    )
  }
}

/** Closes or opens an office account. Responders have their own, which also takes them off duty. */
export async function setUserStatusCore<S extends AccountStatus>(
  db: Firestore,
  status: S,
  deps: Deps,
): Promise<{ uid: string; status: S }> {
  refuseSelf(deps)
  const { uid, actor } = deps
  return onceForAdmin(db, `${status}User`, deps, async () => {
    const account = await readAccount(db, uid)
    if (account.role === 'responder') {
      throw new BantayogError(BantayogErrorCode.INVALID_ARGUMENT, 'this is a responder')
    }
    if (!mayControl(actor.claims, account)) throw notYours()

    const at = deps.now.toMillis()
    await db.runTransaction(async (tx) => {
      const ref = db.collection('users').doc(uid)
      const before = (await tx.get(ref)).data()?.status as AccountStatus | undefined
      // A pause can be undone. Removing someone is final.
      if (before === 'revoked' && status !== 'revoked') {
        throw new BantayogError(
          BantayogErrorCode.FAILED_PRECONDITION,
          'Only a paused account can be turned back on',
        )
      }
      // Also when it already says so: the last try may have stopped halfway.
      tx.set(ref, { uid, role: account.role, status, updatedAt: at }, { merge: true })
      writeAccountAudit(tx, db, {
        ...{ actor, targetUid: uid, targetRole: account.role, action: status, at },
      })
    })
    await applyStatus(db, uid, status, at)
    log({
      severity: 'INFO',
      code: 'user.status_changed',
      message: `User ${uid} is ${status}`,
      data: { uid, status, actorUid: actor.uid },
    })
    return { uid, status }
  })
}

const statusCallable = (name: string, status: AccountStatus) =>
  adminCallable({
    name,
    roles: ['provincial_superadmin', 'municipal_admin'],
    schema,
    core: (db, deps: Deps) => setUserStatusCore(db, status, deps),
  })

export const suspendUser = statusCallable('suspendUser', 'suspended')
export const reinstateUser = statusCallable('reinstateUser', 'active')
export const revokeUser = statusCallable('revokeUser', 'revoked')

/** For a lost phone. They are asked to set the second step up again when they sign in. */
export async function resetUserTotpCore(
  db: Firestore,
  deps: Deps,
): Promise<{ uid: string; wasOn: boolean }> {
  refuseSelf(deps)
  const { uid, actor } = deps
  return onceForAdmin(db, 'resetUserTotp', deps, async () => {
    const account = await readAccount(db, uid)
    if (!mayControl(actor.claims, account)) throw notYours()
    const { multiFactor } = await adminAuth.getUser(uid)
    const wasOn = (multiFactor?.enrolledFactors ?? []).length > 0
    if (!wasOn) return { uid, wasOn }

    await adminAuth.updateUser(uid, { multiFactor: { enrolledFactors: null } })
    // Whoever has the lost phone must not stay signed in on it.
    await adminAuth.revokeRefreshTokens(uid)
    // eslint-disable-next-line @typescript-eslint/require-await
    await db.runTransaction(async (tx) => {
      writeAccountAudit(tx, db, {
        ...{ actor, targetUid: uid, targetRole: account.role },
        ...{ action: 'second_step_reset', at: deps.now.toMillis() },
      })
    })
    return { uid, wasOn }
  })
}

export const resetUserTotp = adminCallable({
  name: 'resetUserTotp',
  roles: ADMIN_ROLES,
  schema,
  core: resetUserTotpCore,
})
