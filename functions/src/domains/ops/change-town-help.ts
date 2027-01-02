import { randomUUID } from 'node:crypto'
import { FieldPath, FieldValue, type Firestore, type Transaction } from 'firebase-admin/firestore'
import { z } from 'zod'
import {
  BantayogError,
  BantayogErrorCode,
  CAMARINES_NORTE_MUNICIPALITIES,
  closedRoadSchema,
  MAX_TOWN_ENTRIES,
  shelterSchema,
  townNumberSchema,
} from '@bantayog/shared-validators'
import { coversTown } from '../dispatches/dispatch-scope.js'
import { tellTeamsOfRoad } from './tell-of-road.js'
import { adminCallable, onceForAdmin, type AdminDeps } from '../shared/admin-callable.js'

const which = {
  municipalityId: z.string().min(1).max(64),
  /** Left out for a new entry. */
  id: z
    .string()
    .regex(/^[\w-]{1,64}$/)
    .optional(),
  /** `updatedAt` of the entry as it was on the screen. */
  seenAt: z.number().optional(),
  idempotencyKey: z.uuid(),
}

/** `entry: null` takes it away. */
export const changeTownHelpSchema = z
  .discriminatedUnion('list', [
    z.object({ ...which, list: z.literal('shelters'), entry: shelterSchema.nullable() }).strict(),
    z.object({ ...which, list: z.literal('numbers'), entry: townNumberSchema.nullable() }).strict(),
    z.object({ ...which, list: z.literal('roads'), entry: closedRoadSchema.nullable() }).strict(),
  ])
  .refine(({ id, seenAt, entry }) =>
    id === undefined ? entry !== null && seenAt === undefined : seenAt !== undefined,
  )

type Deps = AdminDeps<z.infer<typeof changeTownHelpSchema>>
type Entries = Partial<Record<string, { name?: string; state?: string; updatedAt?: number }>>

/** Two people may have the same list open, and somebody in danger acts on the result. */
function refuseUnseen({ id, seenAt, entry }: Deps, entries: Entries): void {
  if (id === undefined) {
    if (Object.keys(entries).length < MAX_TOWN_ENTRIES) return
    throw new BantayogError(BantayogErrorCode.FAILED_PRECONDITION, 'The list is full')
  }
  const now = entries[id]
  if (!now && entry) {
    throw new BantayogError(BantayogErrorCode.CONFLICT, 'It is not there any more')
  }
  if (now && now.updatedAt !== seenAt) {
    throw new BantayogError(
      BantayogErrorCode.CONFLICT,
      'It was changed in the meantime. Look at it first',
    )
  }
}

function writeDown(
  tx: Transaction,
  db: Firestore,
  { municipalityId, list, entry, actor, now, id: givenId }: Deps,
  { id, nameBefore }: { id: string; nameBefore: string },
): void {
  const ref = db.collection('audit_events').doc()
  const action = givenId === undefined ? 'added' : entry ? 'changed' : 'removed'
  tx.set(ref, {
    ...{ eventId: ref.id, eventType: 'town_help', municipalityId, list, entryId: id, action },
    name: entry?.name ?? nameBefore,
    ...(entry && 'state' in entry && { state: entry.state }),
    ...{ actor: actor.uid, actorRole: actor.claims.role ?? 'unknown' },
    ...{ at: now.toMillis(), schemaVersion: 1 },
  })
}

/** Where people can go, whom they can call, and which roads are closed. Everybody can read it at once. */
export async function changeTownHelpCore(db: Firestore, deps: Deps): Promise<{ id: string }> {
  const { municipalityId, list, entry, actor } = deps
  if (!coversTown(actor.claims, municipalityId)) {
    throw new BantayogError(BantayogErrorCode.FORBIDDEN, 'Not your municipality')
  }
  const known = CAMARINES_NORTE_MUNICIPALITIES.find(({ id }) => id === municipalityId)
  if (!known) throw new BantayogError(BantayogErrorCode.MUNICIPALITY_NOT_FOUND, 'Unknown town')

  return onceForAdmin(db, 'changeTownHelp', deps, async () => {
    const { id, stateBefore } = await db.runTransaction(async (tx) => {
      const ref = db.collection('municipalities').doc(municipalityId)
      const town = (await tx.get(ref)).data()
      const entries = (town?.[list] ?? {}) as Entries
      refuseUnseen(deps, entries)
      const id = deps.id ?? randomUUID()
      const at = deps.now.toMillis()
      if (!town) tx.set(ref, { ...known, schemaVersion: 1 })
      tx.update(
        ref,
        new FieldPath(list, id),
        entry ? { ...entry, updatedAt: at } : FieldValue.delete(),
      )
      writeDown(tx, db, deps, { id, nameBefore: entries[id]?.name ?? '' })
      return { id, stateBefore: entries[id]?.state }
    })
    // New, or worse than it was. Another name or note is not worth a ring.
    if (list === 'roads' && entry && stateBefore !== entry.state && stateBefore !== 'closed') {
      await tellTeamsOfRoad(db, entry, deps.now.toMillis())
    }
    return { id }
  })
}

export const changeTownHelp = adminCallable({
  name: 'changeTownHelp',
  roles: ['municipal_admin', 'provincial_superadmin'],
  schema: changeTownHelpSchema,
  core: changeTownHelpCore,
})
