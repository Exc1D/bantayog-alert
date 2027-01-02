import type { Firestore } from 'firebase-admin/firestore'
import { z } from 'zod'
import type { ShiftNote } from '@bantayog/shared-validators'
import { ADMIN_ROLES } from '../dispatches/dispatch-scope.js'
import { adminCallable, type AdminDeps } from '../shared/admin-callable.js'
import { shiftNotesFor } from './shift-notes.js'

const schema = z.object({}).strict()

type Seen = Record<string, number>

/**
 * The admin app calls this when it opens and now and then while someone is looking at it. An
 * office leaves the time it was last seen. The province gets every town's, so a quiet town can
 * be told from an empty desk. Towns and the province get every agency's: they ask them for
 * help, and have to know when nobody there will read it.
 * Everybody gets what the last shift of their own office left for them.
 */
export async function officeSeenCore(
  db: Firestore,
  deps: AdminDeps<unknown>,
): Promise<{ towns: Seen; agencies: Seen; notes?: ShiftNote[] }> {
  const [seen, notes] = await Promise.all([
    seenBy(db, deps),
    // Who is at their desk matters more. The app keeps the notes it has.
    shiftNotesFor(db, deps.actor.claims, deps.now.toMillis()).catch((err: unknown) => {
      console.error('[officeSeen] the notes could not be read', err)
      return undefined
    }),
  ])
  return { ...seen, ...(notes && { notes }) }
}

async function seenBy(
  db: Firestore,
  { actor, now }: AdminDeps<unknown>,
): Promise<{ towns: Seen; agencies: Seen }> {
  const { role, municipalityId, agencyId } = actor.claims
  const of = (kind: 'towns' | 'agencies') => db.collection('office_presence').doc(kind)
  const readAll = async (kind: 'towns' | 'agencies'): Promise<Seen> =>
    (await of(kind).get()).data() ?? {}
  const leave = (kind: 'towns' | 'agencies', id: string | undefined) =>
    id ? of(kind).set({ [id]: now.toMillis() }, { merge: true }) : undefined

  if (role === 'agency_admin') {
    await leave('agencies', agencyId)
    return { towns: {}, agencies: {} }
  }
  if (role === 'provincial_superadmin') {
    const [towns, agencies] = await Promise.all([readAll('towns'), readAll('agencies')])
    return { towns, agencies }
  }
  const [agencies] = await Promise.all([readAll('agencies'), leave('towns', municipalityId)])
  return { towns: {}, agencies }
}

export const officeSeen = adminCallable({
  name: 'officeSeen',
  roles: ADMIN_ROLES,
  schema,
  core: officeSeenCore,
})
