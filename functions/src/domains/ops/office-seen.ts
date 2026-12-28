import type { Firestore } from 'firebase-admin/firestore'
import { z } from 'zod'
import { adminCallable, type AdminDeps } from '../shared/admin-callable.js'

const schema = z.object({}).strict()

/**
 * The admin app calls this when it opens and now and then while someone is
 * looking at it. A town's office leaves the time it was last seen; the
 * province gets every town's, so a quiet town can be told from an empty desk.
 */
export async function officeSeenCore(
  db: Firestore,
  { actor, now }: AdminDeps<unknown>,
): Promise<{ towns: Record<string, number> }> {
  const ref = db.collection('office_presence').doc('towns')
  if (actor.claims.role === 'provincial_superadmin') {
    return { towns: (await ref.get()).data() ?? {} }
  }
  if (actor.claims.municipalityId) {
    await ref.set({ [actor.claims.municipalityId]: now.toMillis() }, { merge: true })
  }
  return { towns: {} }
}

export const officeSeen = adminCallable({
  name: 'officeSeen',
  roles: ['municipal_admin', 'provincial_superadmin'],
  schema,
  core: officeSeenCore,
})
