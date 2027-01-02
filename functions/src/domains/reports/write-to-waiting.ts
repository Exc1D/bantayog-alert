import type { DocumentData, DocumentSnapshot, Firestore } from 'firebase-admin/firestore'
import { z } from 'zod'
import {
  BantayogError,
  BantayogErrorCode,
  MAX_TALK_WORDS,
  WORDS_TO_ALL,
  isRightFor,
  talkOf,
  type TalkMessage,
  type WordsToAll,
} from '@bantayog/shared-validators'
import { ACTIVE_TEAM_STATUSES, coversTown } from '../dispatches/dispatch-scope.js'
import { adminCallable, type AdminDeps } from '../shared/admin-callable.js'
import { officeName } from '../shared/office-name.js'
import { nowAsked } from './asked-all.js'
import { appRefOf, momentFor, noteSilence, ring, shownWith, withMessage } from './citizen-talk.js'

/**
 * One message to everybody whose report is open and has no team yet. Eighty people
 * who hear nothing call again, or walk into the water. It is not an answer: what
 * they wrote stays unread, and no incident counts as handled.
 */

const schema = z
  .object({
    townId: z.string().min(1).max(64),
    /** Leave it out for the whole town. */
    barangay: z.string().min(1).max(128).optional(),
    /** Null only counts who would get it. */
    say: z
      .union([
        z
          .object({ ready: z.enum(Object.keys(WORDS_TO_ALL) as [WordsToAll, ...WordsToAll[]]) })
          .strict(),
        z.object({ words: z.string().trim().min(1).max(MAX_TALK_WORDS) }).strict(),
      ])
      .nullable(),
    /** The name of the message in every report, so that trying again writes it nowhere twice. */
    idempotencyKey: z.uuid(),
  })
  .strict()

type Deps = AdminDeps<z.infer<typeof schema>>

const NOT_FINISHED = [
  'new',
  'awaiting_verify',
  'verified',
  'reopened',
  'assigned',
  'acknowledged',
  'en_route',
  'on_scene',
]
/** Far more than one town has, and a limit on what one press can cost. */
const AT_MOST = 500
/** Firestore takes 30 values in one "in". */
const IN_ONE = 30
/** People who are written to at the same moment. */
const AT_ONCE = 10

const groupsOf = <T>(items: T[], size: number): T[][] =>
  Array.from({ length: Math.ceil(items.length / size) }, (_, i) =>
    items.slice(i * size, (i + 1) * size),
  )

async function idsWithTeam(db: Firestore, reportIds: string[]): Promise<Set<string>> {
  const snaps = await Promise.all(
    groupsOf(reportIds, IN_ONE).map((ids) =>
      db.collection('dispatches').where('reportId', 'in', ids).select('reportId', 'status').get(),
    ),
  )
  const isActive = (status: unknown) =>
    (ACTIVE_TEAM_STATUSES as readonly unknown[]).includes(status)
  return new Set(
    snaps
      .flatMap(({ docs }) => docs.map((one) => one.data()))
      .filter(({ status }) => isActive(status))
      .map(({ reportId }) => reportId as string),
  )
}

/** Open, and nobody is on the way. With the reports that were joined into them. */
async function readWaiting(db: Firestore, { townId, barangay }: Deps): Promise<DocumentSnapshot[]> {
  const reports = db.collection('reports')
  const open = await reports
    .where('municipalityId', '==', townId)
    .where('status', 'in', NOT_FINISHED)
    .limit(AT_MOST)
    .get()
  const here = open.docs.filter((one) => !barangay || one.get('barangayId') === barangay)
  const withTeam = await idsWithTeam(
    db,
    here.map(({ id }) => id),
  )
  const waiting = here.filter(({ id }) => !withTeam.has(id))
  const joined = await Promise.all(
    groupsOf(
      waiting.map(({ id }) => id),
      IN_ONE,
    ).map((ids) => reports.where('mergedInto', 'in', ids).get()),
  )
  return [...waiting, ...joined.flatMap(({ docs }) => docs)]
}

interface Person {
  reports: { id: string; ref: string; type: string }[]
}

const typesOf = ({ reports }: Person) => [...new Set(reports.map(({ type }) => type))].sort()

/** A report that came by phone call, and the incident it is shown with. */
interface Called {
  id: string
  shownId: string
}

/** Everybody once, however often they reported. */
async function peopleOf(
  db: Firestore,
  reports: DocumentSnapshot[],
): Promise<{ people: Person[]; called: Called[] }> {
  if (reports.length === 0) return { people: [], called: [] }
  const known = await db.getAll(...reports.map(({ id }) => db.collection('report_private').doc(id)))
  const people = new Map<string, Person>()
  const called: Called[] = []
  reports.forEach((report, i) => {
    const its = known[i]?.data()
    const ref = appRefOf(report.data() ?? {}, its)
    if (ref === undefined) {
      // A responder who reported it knows already. A caller does not.
      if (report.get('reporterRole') === 'citizen') {
        called.push({ id: report.id, shownId: shownWith(report.id, report.data() ?? {}) })
      }
      return
    }
    const who = typeof its?.reporterUid === 'string' ? its.reporterUid : report.id
    const person = people.get(who) ?? { reports: [] }
    const type: unknown = report.get('reportType')
    person.reports.push({ id: report.id, ref, type: typeof type === 'string' ? type : 'other' })
    people.set(who, person)
  })
  return { people: [...people.values()], called }
}

/** Everybody answers it with one tap, and the incident shows who did. */
const isCountedQuestion = ({ ready }: TalkMessage) => ready === 'needed'

/** They cannot read the question, so the incident says that somebody has to call them. */
async function noteCalled(db: Firestore, called: Called[], { id, at }: TalkMessage): Promise<void> {
  const byIncident = new Map<string, DocumentData>()
  for (const one of called) {
    const asked = nowAsked(one.id, { question: id, at }, 'called')
    byIncident.set(one.shownId, { ...byIncident.get(one.shownId), ...asked })
  }
  const batch = db.batch()
  for (const [shownId, asked] of byIncident) {
    batch.update(db.collection('reports').doc(shownId), asked)
  }
  await batch.commit()
}

/** False when it stands there already, from a try whose answer was lost. */
function putWords(
  db: Firestore,
  { id, ref }: Person['reports'][number],
  { message, byUid }: { message: TalkMessage; byUid: string },
): Promise<boolean> {
  const privateRef = db.collection('report_private').doc(id)
  const ownRef = db.collection('reports').doc(id)
  return db.runTransaction(async (tx) => {
    const [knownSnap, ownSnap] = await Promise.all([tx.get(privateRef), tx.get(ownRef)])
    const known: DocumentData | undefined = knownSnap.data()
    if (talkOf(known?.talk).some((one) => one.id === message.id)) return false
    const at = momentFor(message.at, known)
    // Not `officeSeenAt`: nobody has read what they wrote.
    tx.update(privateRef, { talk: withMessage(known, { ...message, at, byUid }) })
    tx.update(db.collection('report_lookup').doc(ref), { talkAt: at, officeWroteAt: at })
    if (isCountedQuestion(message)) {
      const shownRef = db.collection('reports').doc(shownWith(id, ownSnap.data() ?? {}))
      tx.update(shownRef, nowAsked(id, { question: message.id, at }))
    }
    return true
  })
}

/** True when their phone rang, or had done so for an earlier try. */
async function tell(
  db: Firestore,
  { reports }: Person,
  words: Parameters<typeof putWords>[2],
): Promise<boolean> {
  const isNew = await Promise.all(reports.map((report) => putWords(db, report, words)))
  const written = reports.filter((_, i) => isNew[i])
  const [first] = written
  if (!first) return true
  const hasRung = await ring(first.id, words.message)
  if (!hasRung) {
    await Promise.all(written.map(({ id }) => noteSilence(db, id, words.message.id)))
  }
  return hasRung
}

function toMessage(say: NonNullable<Deps['say']>, { idempotencyKey: id, actor, now }: Deps) {
  return {
    ...{ id, from: 'office' as const, at: now.toMillis(), office: officeName(actor.claims) },
    toAll: true as const,
    ...('ready' in say
      ? { ready: say.ready, words: WORDS_TO_ALL[say.ready].en, kind: WORDS_TO_ALL[say.ready].kind }
      : { words: say.words, kind: 'tell' as const }),
  }
}

export interface WrittenToAll {
  people: number
  /** What they reported. The office has to see that a fire is among them. */
  groups: { types: string[]; people: number }[]
  /** Incidents of people who reported by phone call, and cannot read it. */
  called: string[]
  /** Written, but no alert went out. */
  silent: number
  /** Not written. Trying again reaches only these. */
  missed: number
}

function groupsByType(people: Person[]): WrittenToAll['groups'] {
  const groups = new Map<string, { types: string[]; people: number }>()
  for (const person of people) {
    const types = typesOf(person)
    const group = groups.get(types.join()) ?? { types, people: 0 }
    group.people += 1
    groups.set(types.join(), group)
  }
  return [...groups.values()]
}

export async function writeToWaitingCore(db: Firestore, deps: Deps): Promise<WrittenToAll> {
  const { townId, say, actor } = deps
  if (!coversTown(actor.claims, townId)) {
    throw new BantayogError(BantayogErrorCode.FORBIDDEN, 'Not your municipality')
  }
  const { people: all, called } = await peopleOf(db, await readWaiting(db, deps))
  const people =
    say && 'ready' in say ? all.filter((one) => isRightFor(say.ready, typesOf(one))) : all
  const counted = {
    ...{ people: people.length, groups: groupsByType(all) },
    called: [...new Set(called.map(({ shownId }) => shownId))],
    ...{ silent: 0, missed: 0 },
  }
  if (say === null) return counted
  const words = { message: toMessage(say, deps), byUid: actor.uid }
  if (isCountedQuestion(words.message)) await noteCalled(db, called, words.message)
  for (const some of groupsOf(people, AT_ONCE)) {
    const told = await Promise.allSettled(some.map((person) => tell(db, person, words)))
    for (const one of told) {
      if (one.status === 'rejected') {
        console.error('[writeToWaiting] one person was not reached', one.reason)
        counted.missed += 1
      } else if (!one.value) counted.silent += 1
    }
  }
  return counted
}

export const writeToWaiting = adminCallable({
  name: 'writeToWaiting',
  roles: ['municipal_admin', 'provincial_superadmin'],
  schema,
  core: writeToWaitingCore,
})
