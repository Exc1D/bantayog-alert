import { FieldValue, type Firestore } from 'firebase-admin/firestore'
import { z } from 'zod'
import {
  BantayogError,
  BantayogErrorCode,
  agencyDocSchema,
  mdrrmoHotlineSchema,
} from '@bantayog/shared-validators'
import { adminCallable, onceForAdmin, type AdminDeps } from '../shared/admin-callable.js'

const schema = z
  .object({
    /** Left out for a new one. */
    agencyId: z.string().min(1).max(128).optional(),
    displayName: z.string().trim().min(1).max(100),
    shortCode: agencyDocSchema.shape.shortCode,
    /** Left out when it works in the whole province. */
    municipalityId: z.string().min(1).max(128).optional(),
    /** The office's own number. Empty takes it away, left out keeps what is there. */
    contactPhone: z.union([z.literal(''), mdrrmoHotlineSchema]).optional(),
    idempotencyKey: z.uuid(),
  })
  .strict()

const slug = (words: string) =>
  words
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')

/** Readable on purpose: it is in every account and dispatch of the agency. */
function newId({ displayName, shortCode, municipalityId }: z.infer<typeof schema>): string {
  const id =
    shortCode === 'OTHER'
      ? slug(displayName)
      : [slug(shortCode), municipalityId ?? 'province'].join('-')
  if (!id) throw new BantayogError(BantayogErrorCode.INVALID_ARGUMENT, 'the name has no letters')
  return id
}

export async function saveAgencyCore(
  db: Firestore,
  deps: AdminDeps<z.infer<typeof schema>>,
): Promise<{ agencyId: string }> {
  return onceForAdmin(db, 'saveAgency', deps, async () => {
    const { displayName, shortCode, municipalityId, contactPhone } = deps
    const agencyId = deps.agencyId ?? newId(deps)
    const at = deps.now.toMillis()
    const ref = db.collection('agencies').doc(agencyId)
    await db.runTransaction(async (tx) => {
      const { exists } = await tx.get(ref)
      if (deps.agencyId !== undefined) {
        if (!exists) throw new BantayogError(BantayogErrorCode.NOT_FOUND, 'Agency not found')
        tx.update(ref, {
          ...{ displayName, shortCode, updatedAt: at },
          ...(contactPhone !== undefined && { contactPhone: contactPhone || FieldValue.delete() }),
        })
        return
      }
      if (exists) {
        throw new BantayogError(BantayogErrorCode.CONFLICT, 'This agency is already there')
      }
      tx.set(ref, {
        ...{ agencyId, displayName, shortCode },
        ...(contactPhone && { contactPhone }),
        jurisdiction: municipalityId ? 'municipal' : 'provincial',
        schemaVersion: 1,
        createdAt: at,
        updatedAt: at,
      })
    })
    return { agencyId }
  })
}

export const saveAgency = adminCallable({
  name: 'saveAgency',
  roles: ['provincial_superadmin'],
  schema,
  core: saveAgencyCore,
})
