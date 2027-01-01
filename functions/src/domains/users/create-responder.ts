import type { Firestore } from 'firebase-admin/firestore'
import { z } from 'zod'
import { BantayogError, BantayogErrorCode, logDimension } from '@bantayog/shared-validators'
import { ADMIN_ROLES, managesResponder } from '../dispatches/dispatch-scope.js'
import { adminCallable, onceForAdmin, type AdminDeps } from '../shared/admin-callable.js'
import { openAccount, personFields, requireAgency } from './open-account.js'

const log = logDimension('createResponder')

const schema = z
  .object({
    ...personFields,
    municipalityId: z.string().min(1).max(128).optional(),
    agencyId: z.string().min(1).max(128),
    specializations: z.array(z.string().min(1)).optional(),
    idempotencyKey: z.uuid(),
  })
  .strict()

export async function createResponderCore(
  db: Firestore,
  deps: AdminDeps<z.infer<typeof schema>>,
): Promise<{ uid: string; agencyId: string; availabilityStatus: 'available' }> {
  return onceForAdmin(db, 'createResponder', deps, async () => {
    const { displayName, email, phone, agencyId, actor } = deps
    const { claims } = actor
    const municipalityId = deps.municipalityId ?? claims.municipalityId
    if (!managesResponder(claims, { agencyId, municipalityId })) {
      throw new BantayogError(BantayogErrorCode.FORBIDDEN, 'agencyId does not match caller')
    }
    // An agency adds people only in the towns it covers.
    const agencyTowns = [claims.municipalityId, ...(claims.permittedMunicipalityIds ?? [])]
    if (
      claims.role === 'agency_admin' &&
      deps.municipalityId !== undefined &&
      !agencyTowns.includes(deps.municipalityId)
    ) {
      throw new BantayogError(
        BantayogErrorCode.FORBIDDEN,
        'municipalityId outside caller jurisdiction',
      )
    }
    await requireAgency(db, agencyId)

    const at = deps.now.toMillis()
    const uid = await openAccount(db, {
      ...{ displayName, email, phone, agencyId, municipalityId, actor, at },
      role: 'responder',
      writeMore: (tx, newUid) => {
        tx.set(db.collection('responders').doc(newUid), {
          uid: newUid,
          // Their own agency cannot read users/, and has to be able to reach them.
          ...{ displayName, email, phone, agencyId },
          accountStatus: 'active',
          municipalityId: municipalityId ?? null,
          specializations: deps.specializations ?? [],
          availabilityStatus: 'available',
          isActive: true,
          createdAt: at,
          updatedAt: at,
        })
      },
    })
    log({
      severity: 'INFO',
      code: 'responder.created',
      message: `Responder ${uid} created under agency ${agencyId}`,
      data: { uid, agencyId, actorUid: actor.uid },
    })
    return { uid, agencyId, availabilityStatus: 'available' as const }
  })
}

export const createResponder = adminCallable({
  name: 'createResponder',
  roles: ADMIN_ROLES,
  schema,
  core: createResponderCore,
})
