import {
  FieldValue,
  type DocumentReference,
  type Firestore,
  type Query,
} from 'firebase-admin/firestore'
import { z } from 'zod'
import {
  BantayogError,
  BantayogErrorCode,
  isCallingForHelp,
  MAX_ROLL_CALL_WORDS,
  ROLL_CALL_KINDS,
  ROLL_CALL_WHO,
  ROLL_CALLS,
  rollCallField,
  rollCallsOf,
  type RollCall,
  type RollCallWho,
} from '@bantayog/shared-validators'
import {
  ACTIVE_TEAM_STATUSES,
  ADMIN_ROLES,
  managesResponder,
  type AdminClaims,
} from '../dispatches/dispatch-scope.js'
import { sendFcmToResponder } from '../ops/fcm-send.js'
import { adminCallable, onceForAdmin, type AdminDeps } from '../shared/admin-callable.js'
import { officeName } from '../shared/office-name.js'

const { NOT_FOUND, FORBIDDEN, FAILED_PRECONDITION } = BantayogErrorCode

const schema = z
  .object({
    kind: z.enum(ROLL_CALL_KINDS),
    who: z.enum(ROLL_CALL_WHO),
    /** One town only. An admin of one town needs no other. */
    townId: z.string().min(1).max(128).optional(),
    words: z.string().trim().max(MAX_ROLL_CALL_WORDS).default(''),
    idempotencyKey: z.uuid(),
  })
  .strict()
  .refine(({ kind, words }) => kind !== 'tell' || words !== '', 'say something')

type Deps = AdminDeps<z.infer<typeof schema>>

interface Person {
  accountStatus?: unknown
  agencyId?: unknown
  municipalityId?: unknown
  availabilityStatus?: unknown
}
interface Found {
  ref: DocumentReference
  person: Person
}

interface Rung {
  asked: number
  /** Whose phone did not ring. Somebody has to call them. */
  silent: number
}

/** Firestore takes this many writes at once. */
const BATCH = 400
/** Phones that are rung side by side. */
const AT_ONCE = 25

function ownPeople(db: Firestore, { role, agencyId, ...claims }: AdminClaims): Query {
  const all = db.collection('responders')
  if (role === 'provincial_superadmin') return all
  if (role === 'agency_admin') return all.where('agencyId', '==', agencyId ?? '')
  const towns = [claims.municipalityId ?? '', ...(claims.permittedMunicipalityIds ?? [])]
  return all.where('municipalityId', 'in', towns.slice(0, 30))
}

async function findOwn(db: Firestore, claims: AdminClaims): Promise<Found[]> {
  const { docs } = await ownPeople(db, claims).get()
  return docs
    .map((doc) => ({ ref: doc.ref, person: doc.data() }))
    .filter(({ person }) => person.accountStatus === 'active' && managesResponder(claims, person))
}

/** Whoever is out there has the radio, and must not look at a phone for this. */
async function onAnIncident(db: Firestore): Promise<Set<unknown>> {
  const { docs } = await db
    .collection('dispatches')
    .where('status', 'in', [...ACTIVE_TEAM_STATUSES])
    .get()
  return new Set(
    docs.map((doc) => (doc.data() as { assignedTo?: { uid?: unknown } }).assignedTo?.uid),
  )
}

/** Somebody who said "busy" or "on a break" is at work, and not off duty. */
const isMeant = (who: RollCallWho, { availabilityStatus }: Person) =>
  who === 'everyone' || (availabilityStatus === 'off_duty') === (who === 'off_duty')

/** A new question must not take away a call for help that nobody has answered. */
const isInTrouble = (person: Person): boolean => rollCallsOf(person).some(isCallingForHelp)

async function whoToAsk(db: Firestore, { actor, who, townId }: Deps): Promise<Found[]> {
  const [own, busy] = await Promise.all([findOwn(db, actor.claims), onAnIncident(db)])
  return own.filter(
    ({ ref, person }) =>
      !busy.has(ref.id) &&
      (!townId || person.municipalityId === townId) &&
      isMeant(who, person) &&
      !isInTrouble(person),
  )
}

/** Who asks, by the name that people know, and the number of an agency that has one. */
async function whoAsks(
  db: Firestore,
  claims: AdminClaims,
): Promise<Pick<RollCall, 'office' | 'phone'>> {
  if (claims.role !== 'agency_admin' || !claims.agencyId) return { office: officeName(claims) }
  const agency = (await db.collection('agencies').doc(claims.agencyId).get()).data()
  const phone: unknown = agency?.contactPhone
  return {
    office: String(agency?.displayName ?? claims.agencyId.toUpperCase()),
    ...(typeof phone === 'string' && phone && { phone }),
  }
}

async function writeAll(db: Firestore, people: Found[], change: Record<string, unknown>) {
  for (let from = 0; from < people.length; from += BATCH) {
    const batch = db.batch()
    people.slice(from, from + BATCH).forEach(({ ref }) => batch.update(ref, change))
    await batch.commit()
  }
}

const join = (...parts: string[]) => parts.filter(Boolean).join(' ')

async function ring(uid: string, { id, kind, words, office }: RollCall): Promise<boolean> {
  const { en, fil } = ROLL_CALLS[kind]
  const isTell = kind === 'tell'
  const { warnings } = await sendFcmToResponder({
    ...{ uid, title: office, body: isTell ? words : join(en, words) },
    fil: { title: office, body: isTell ? words : join(fil, words) },
    data: { kind: 'roll_call', dispatchId: '', callId: id },
  })
  return warnings.length === 0
}

/** A newer question may stand there by now, and that one did ring. */
function noteSilence(db: Firestore, { ref }: Found, { id, kind }: RollCall): Promise<void> {
  return db.runTransaction(async (tx) => {
    const standing = rollCallsOf((await tx.get(ref)).data())
    if (standing.some((one) => one.id === id)) {
      tx.update(ref, { [`${rollCallField(kind)}.noRing`]: true })
    }
  })
}

async function ringAll(db: Firestore, people: Found[], call: RollCall): Promise<Rung> {
  let silent = 0
  for (let from = 0; from < people.length; from += AT_ONCE) {
    await Promise.all(
      people.slice(from, from + AT_ONCE).map(async (one) => {
        if (await ring(one.ref.id, call)) return
        silent += 1
        await noteSilence(db, one, call)
      }),
    )
  }
  return { asked: people.length, silent }
}

/**
 * A typhoon is coming, or the ground shook: the office asks all of its own people at once,
 * and sees who can come, who is safe, and who has not answered. It stands on each of them.
 * A newer one of the same kind takes its place.
 */
export function rollCallCore(db: Firestore, deps: Deps): Promise<Rung & { callId: string }> {
  return onceForAdmin(db, 'rollCall', deps, async () => {
    const people = await whoToAsk(db, deps)
    if (people.length === 0) throw new BantayogError(FAILED_PRECONDITION, 'Nobody to ask')
    const rollCall: RollCall = {
      ...{ id: crypto.randomUUID(), kind: deps.kind, words: deps.words, at: deps.now.toMillis() },
      ...(await whoAsks(db, deps.actor.claims)),
      asked: people.length,
    }
    await writeAll(db, people, { [rollCallField(deps.kind)]: rollCall })
    return { callId: rollCall.id, ...(await ringAll(db, people, rollCall)) }
  })
}

const againSchema = z.object({ callId: z.uuid(), idempotencyKey: z.uuid() }).strict()

/** Only the phones of those who have not answered. */
export function ringAgainCore(
  db: Firestore,
  deps: AdminDeps<z.infer<typeof againSchema>>,
): Promise<Rung> {
  return onceForAdmin(db, 'ringAgain', deps, async () => {
    const [own, busy] = await Promise.all([findOwn(db, deps.actor.claims), onAnIncident(db)])
    const unanswered = ({ person }: Found) =>
      rollCallsOf(person).find(({ id, answer }) => id === deps.callId && !answer)
    const people = own.filter((one) => !busy.has(one.ref.id) && unanswered(one))
    const call = people[0] && unanswered(people[0])
    if (!call) throw new BantayogError(FAILED_PRECONDITION, 'Nobody to ask')
    const field = rollCallField(call.kind)
    await writeAll(db, people, {
      ...{ [`${field}.rangAt`]: deps.now.toMillis(), [`${field}.noRing`]: FieldValue.delete() },
    })
    return ringAll(db, people, call)
  })
}

const settleSchema = z
  .object({ responderUid: z.string().min(1).max(128), idempotencyKey: z.uuid() })
  .strict()

/** They said that they need help, and somebody at the office has reached them. */
export function settleRollCallCore(
  db: Firestore,
  deps: AdminDeps<z.infer<typeof settleSchema>>,
): Promise<{ status: 'settled' }> {
  const ref = db.collection('responders').doc(deps.responderUid)
  return onceForAdmin(db, 'settleRollCall', deps, () =>
    db.runTransaction(async (tx) => {
      const person = (await tx.get(ref)).data() as Person | undefined
      if (!person) throw new BantayogError(NOT_FOUND, 'Responder not found')
      if (!managesResponder(deps.actor.claims, person)) {
        throw new BantayogError(FORBIDDEN, 'Not one of yours')
      }
      const call = rollCallsOf(person).find(isCallingForHelp)
      if (call) {
        const field = rollCallField(call.kind)
        const { office } = await whoAsks(db, deps.actor.claims)
        tx.update(ref, {
          ...{ [`${field}.settledAt`]: deps.now.toMillis(), [`${field}.settledBy`]: office },
        })
      }
      return { status: 'settled' as const }
    }),
  )
}

const roles = ADMIN_ROLES
export const rollCall = adminCallable({ name: 'rollCall', roles, schema, core: rollCallCore })
export const ringAgain = adminCallable({
  ...{ name: 'ringAgain', roles, schema: againSchema, core: ringAgainCore },
})
export const settleRollCall = adminCallable({
  ...{ name: 'settleRollCall', roles, schema: settleSchema, core: settleRollCallCore },
})
