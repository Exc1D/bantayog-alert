import type { DocumentReference, Firestore, Transaction } from 'firebase-admin/firestore'
import { z } from 'zod'
import { MAX_SHIFT_NOTE, type ShiftNote } from '@bantayog/shared-validators'
import { ADMIN_ROLES, type AdminClaims } from '../dispatches/dispatch-scope.js'
import { adminCallable, type AdminDeps } from '../shared/admin-callable.js'

const KEEP_MS = 7 * 24 * 60 * 60_000
/** All notes of an office are one record, which is read whole. */
const KEEP = 20

const schema = z.discriminatedUnion('kind', [
  z
    .object({
      kind: z.literal('leave'),
      words: z.string().trim().min(1).max(MAX_SHIFT_NOTE),
      idempotencyKey: z.uuid(),
    })
    .strict(),
  z
    .object({
      kind: z.literal('got_it'),
      noteId: z.string().min(1).max(64),
      idempotencyKey: z.uuid(),
    })
    .strict(),
])
type Input = z.infer<typeof schema>

/** An agency's office, a town's, or the one of the province. Never somebody else's. */
function deskOf({ role, agencyId, municipalityId }: AdminClaims): string | undefined {
  if (role === 'provincial_superadmin') return 'province'
  const [kind, id] = role === 'agency_admin' ? ['agency', agencyId] : ['town', municipalityId]
  return id && `${kind}:${id}`
}

const recordOf = (db: Firestore, desk: string) => db.collection('shift_notes').doc(desk)

async function read(
  ref: DocumentReference,
  now: number,
  reader: Pick<Transaction, 'get'> | null = null,
): Promise<ShiftNote[]> {
  const snap = await (reader ? reader.get(ref) : ref.get())
  const notes = (snap.data()?.notes ?? []) as ShiftNote[]
  return notes.filter(({ at }) => at > now - KEEP_MS)
}

/** Newest first. */
export async function shiftNotesFor(
  db: Firestore,
  claims: AdminClaims,
  now: number,
): Promise<ShiftNote[]> {
  const desk = deskOf(claims)
  return desk ? read(recordOf(db, desk), now) : []
}

/** Newest first, also when two were left at the same moment. */
const withNote = (notes: ShiftNote[], note: ShiftNote): ShiftNote[] =>
  notes.some(({ id }) => id === note.id)
    ? notes
    : [note, ...notes].sort((a, b) => b.at - a.at).slice(0, KEEP)

const readBy = (notes: ShiftNote[], id: string, who: ShiftNote['readBy'][number]) =>
  notes.map((note) =>
    note.id !== id || note.readBy.some(({ uid }) => uid === who.uid)
      ? note
      : { ...note, readBy: [...note.readBy, who] },
  )

/** Leaves a note for the next shift, or says that somebody has read one. */
export async function shiftNoteCore(
  db: Firestore,
  deps: AdminDeps<Input>,
): Promise<{ notes: ShiftNote[] }> {
  const { actor, now } = deps
  const desk = deskOf(actor.claims)
  if (!desk) return { notes: [] }
  const ref = recordOf(db, desk)
  const at = now.toMillis()
  const user = await db.collection('users').doc(actor.uid).get()
  const given: unknown = user.data()?.displayName
  const name = typeof given === 'string' && given ? given : 'An admin'

  // Both ways are safe to send again: a note has the name that the phone gave it.
  const notes = await db.runTransaction(async (tx) => {
    const before = await read(ref, at, tx)
    const after =
      deps.kind === 'leave'
        ? withNote(before, {
            ...{ id: deps.idempotencyKey, at, byUid: actor.uid, by: name },
            ...{ words: deps.words, readBy: [] },
          })
        : readBy(before, deps.noteId, { uid: actor.uid, name, at })
    tx.set(ref, { notes: after })
    return after
  })
  return { notes }
}

export const shiftNote = adminCallable({
  name: 'shiftNote',
  roles: ADMIN_ROLES,
  schema,
  core: shiftNoteCore,
})
