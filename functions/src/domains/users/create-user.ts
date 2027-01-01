import type { Firestore } from 'firebase-admin/firestore'
import { z } from 'zod'
import { logDimension } from '@bantayog/shared-validators'
import { adminCallable, onceForAdmin, type AdminDeps } from '../shared/admin-callable.js'
import { openAccount, personFields, requireAgency } from './open-account.js'

const log = logDimension('createUser')

/** Office accounts only. A responder also needs a place on the roster: createResponder. */
const schema = z
  .object({
    ...personFields,
    role: z.enum(['municipal_admin', 'agency_admin', 'provincial_superadmin']),
    municipalityId: z.string().min(1).max(128).optional(),
    agencyId: z.string().min(1).max(128).optional(),
    idempotencyKey: z.uuid(),
  })
  .strict()
  .refine((one) => one.role !== 'municipal_admin' || one.municipalityId, 'missing municipalityId')
  .refine((one) => one.role !== 'agency_admin' || one.agencyId, 'missing agencyId')

export async function createUserCore(
  db: Firestore,
  deps: AdminDeps<z.infer<typeof schema>>,
): Promise<{ uid: string; role: string; accountStatus: 'active' }> {
  return onceForAdmin(db, 'createUser', deps, async () => {
    const { displayName, email, phone, role, municipalityId, actor } = deps
    const agencyId = role === 'agency_admin' ? deps.agencyId : undefined
    if (agencyId) await requireAgency(db, agencyId)
    const uid = await openAccount(db, {
      ...{ displayName, email, phone, role, agencyId, actor, at: deps.now.toMillis() },
      // The province covers every town, so a town on it would only mislead.
      municipalityId: role === 'provincial_superadmin' ? undefined : municipalityId,
    })
    log({
      severity: 'INFO',
      code: 'user.created',
      message: `User ${uid} created with role ${role}`,
      data: { uid, role, actorUid: actor.uid },
    })
    return { uid, role, accountStatus: 'active' as const }
  })
}

export const createUser = adminCallable({
  name: 'createUser',
  roles: ['provincial_superadmin'],
  schema,
  core: createUserCore,
})
