import { onCall, HttpsError } from 'firebase-functions/v2/https'
import {
  FieldValue,
  Timestamp,
  type DocumentData,
  type Firestore,
  type Transaction,
} from 'firebase-admin/firestore'
import { z } from 'zod'
import {
  BantayogError,
  BantayogErrorCode,
  CITIZEN_ASKS,
  MAX_TALK_WORDS,
  talkOf,
  type CitizenAsk,
  type TalkMessage,
} from '@bantayog/shared-validators'
import { adminDb } from '../../admin-init.js'
import { sendFcmToCitizen } from '../ops/fcm-send.js'
import { adminCallable, onceForAdmin, type AdminDeps } from '../shared/admin-callable.js'
import { shouldEnforceAppCheck } from '../shared/app-check-config.js'
import { getCitizenCallableCorsOrigins } from '../shared/callable-config.js'
import { enforceRateLimit } from '../shared/enforce-rate-limit.js'
import { bantayogErrorToHttps } from '../shared/https-error.js'
import { reportIdFor } from './report-secret.js'
import { reportInTown } from './town-report.js'

/**
 * The words stand in `report_private`, which only the town and the province can
 * read. `reports` and `report_lookup` only say that there is something new.
 */

const { FAILED_PRECONDITION, NOT_FOUND, RATE_LIMITED } = BantayogErrorCode
const no = (code: BantayogErrorCode, why: string) => new BantayogError(code, why)

const words = z.string().trim().min(1).max(MAX_TALK_WORDS)

// ---------------------------------------------------------------- office ---

const officeSchema = z
  .object({
    reportId: z.string().min(1).max(128),
    /** Null when there is nothing to answer: it was read. */
    say: z
      .union([
        z
          .object({ ready: z.enum(Object.keys(CITIZEN_ASKS) as [CitizenAsk, ...CitizenAsk[]]) })
          .strict(),
        z.object({ words, needsAnswer: z.boolean() }).strict(),
      ])
      .nullable(),
    /** The newest words of the citizen on the screen. What came after was not read. */
    readUpTo: z.number().int().nonnegative(),
    idempotencyKey: z.uuid(),
  })
  .strict()

type OfficeDeps = AdminDeps<z.infer<typeof officeSchema>>
type Say = NonNullable<OfficeDeps['say']>

const toOfficeMessage = (say: Say, at: number): TalkMessage => ({
  ...{ id: crypto.randomUUID(), from: 'office', at },
  ...('ready' in say
    ? { ready: say.ready, words: CITIZEN_ASKS[say.ready].en, kind: CITIZEN_ASKS[say.ready].kind }
    : { words: say.words, kind: say.needsAnswer ? 'words' : 'tell' }),
})

/** Where the office looks: a joined report is shown with the one it was joined into. */
const shownWith = (reportId: string, report: DocumentData) =>
  typeof report.mergedInto === 'string' ? report.mergedInto : reportId

function assertHasApp(report: DocumentData, known: DocumentData | undefined): string {
  const ref: unknown = known?.publicTrackingRef
  const isOwnPhone = report.reporterRole === 'citizen' && known?.takenBy === undefined
  if (!isOwnPhone || typeof ref !== 'string' || report.submittedBy === 'citizen_deleted') {
    throw no(FAILED_PRECONDITION, 'They did not report with the app')
  }
  return ref
}

/**
 * What an incident shows while somebody waits for the office. Several people can
 * wait on one incident: each of them has to be read before it goes quiet.
 */
interface Waiting {
  waits: true
  since: number
  from: string[]
  isNotSolved?: boolean
}

function without(reportId: string, citizen: unknown): Waiting | FieldValue {
  const waiting = citizen as Waiting | undefined
  const from = (waiting?.from ?? []).filter((id) => id !== reportId)
  return waiting && from.length > 0 ? { ...waiting, from } : FieldValue.delete()
}

async function stopWaiting(
  tx: Transaction,
  db: Firestore,
  reportId: string,
  report: DocumentData,
): Promise<void> {
  const shownRef = db.collection('reports').doc(shownWith(reportId, report))
  const shown = shownRef.id === reportId ? report : (await tx.get(shownRef)).data()
  if (shown?.citizen) tx.update(shownRef, { citizen: without(reportId, shown.citizen) })
}

const hasUnread = (talk: TalkMessage[], readUpTo: number) =>
  talk.some(({ from, at, isSolved }) => from === 'citizen' && at > readUpTo && isSolved !== true)

async function putOfficeWords(db: Firestore, deps: OfficeDeps): Promise<TalkMessage | null> {
  const { reportId, say, actor, readUpTo } = deps
  const at = deps.now.toMillis()
  return db.runTransaction(async (tx) => {
    const ref = db.collection('reports').doc(reportId)
    const privateRef = db.collection('report_private').doc(reportId)
    const [snap, privateSnap] = await Promise.all([tx.get(ref), tx.get(privateRef)])
    const report = reportInTown(snap, actor.claims)
    const known = privateSnap.data()
    const lookupRef = db.collection('report_lookup').doc(assertHasApp(report, known))
    const message = say && toOfficeMessage(say, at)
    const isMore = hasUnread(talkOf(known?.talk), readUpTo)
    if (!isMore) await stopWaiting(tx, db, reportId, report)
    tx.update(privateRef, {
      officeSeenAt: isMore ? readUpTo : at,
      ...(message && { talk: FieldValue.arrayUnion({ ...message, byUid: actor.uid }) }),
    })
    tx.update(lookupRef, { talkAt: at, ...(message && { officeWroteAt: at }) })
    return message
  })
}

function noteSilence(db: Firestore, reportId: string, messageId: string): Promise<void> {
  const ref = db.collection('report_private').doc(reportId)
  return db.runTransaction(async (tx) => {
    const talk = ((await tx.get(ref)).data()?.talk ?? []) as TalkMessage[]
    tx.update(ref, {
      talk: talk.map((one) => (one.id === messageId ? { ...one, noRing: true } : one)),
    })
  })
}

/** We do not know the language of their phone, so a ready question is in both. */
async function ring(reportId: string, { ready, words, kind }: TalkMessage): Promise<boolean> {
  const { warnings } = await sendFcmToCitizen({
    reportId,
    title:
      kind === 'tell' ? 'News about your report' : 'A question about your report (May tanong kami)',
    body: ready ? `${words} ${CITIZEN_ASKS[ready].fil}` : words,
    data: { kind: 'talk', reportId, url: `/track/${reportId}` },
  })
  return warnings.length === 0
}

/** Asks or tells the person who reported. Only somebody with an account gets an alert. */
export function writeToCitizenCore(db: Firestore, deps: OfficeDeps): Promise<{ hasRung: boolean }> {
  return onceForAdmin(db, 'writeToCitizen', deps, async () => {
    const message = await putOfficeWords(db, deps)
    if (!message) return { hasRung: false }
    const hasRung = await ring(deps.reportId, message)
    if (!hasRung) await noteSilence(db, deps.reportId, message.id)
    return { hasRung }
  })
}

export const writeToCitizen = adminCallable({
  name: 'writeToCitizen',
  roles: ['municipal_admin', 'provincial_superadmin'],
  schema: officeSchema,
  core: writeToCitizenCore,
})

// --------------------------------------------------------------- citizen ---

const citizenSchema = z
  .object({
    publicRef: z.string().regex(/^[a-z0-9]{8}$/),
    secret: z.string().min(1).max(64),
    /** Made on the phone, so that trying again never writes it twice. */
    id: z.uuid(),
    words,
    /** Their answer to "Is the problem solved?" */
    isSolved: z.boolean().optional(),
  })
  .strict()

export type CitizenWords = z.infer<typeof citizenSchema>

/** Messages in a row without a word from the office. */
const MAX_IN_A_ROW = 10
/** The same person does not ring the office again before this time is over. */
const RING_AGAIN_MS = 5 * 60_000

const inARow = (talk: TalkMessage[]) =>
  talk.length - 1 - talk.map(({ from }) => from).lastIndexOf('office')

/** Rings the office. What they wrote a moment ago rang already. */
function waitingToo(before: unknown, reportId: string, at: number, isSolved?: boolean): Waiting {
  const old = before as Waiting | undefined
  return {
    waits: true,
    since: old && at - old.since < RING_AGAIN_MS ? old.since : at,
    from: [...new Set([...(old?.from ?? []), reportId])],
    ...((isSolved === false || old?.isNotSolved) && { isNotSolved: true }),
  }
}

const IS_OVER = ['resolved', 'closed']

async function readTheirs(tx: Transaction, db: Firestore, reportId: string) {
  const at = (collection: string, id: string) => db.collection(collection).doc(id)
  const [own, known] = (
    await Promise.all([tx.get(at('reports', reportId)), tx.get(at('report_private', reportId))])
  ).map((snap) => snap.data())
  if (!own || !known || own.submittedBy === 'citizen_deleted') {
    throw no(NOT_FOUND, 'Report not found')
  }
  if (own.status === 'cancelled') throw no(FAILED_PRECONDITION, 'They took this report back')
  const shownId = shownWith(reportId, own)
  const shown = shownId === reportId ? own : (await tx.get(at('reports', shownId))).data()
  return { known, shownRef: at('reports', shownId), shown: shown ?? own }
}

export async function writeToOfficeCore(
  db: Firestore,
  { publicRef, secret, id, words: said, isSolved, now }: CitizenWords & { now: number },
): Promise<{ at: number }> {
  const reportId = await reportIdFor(db, { publicRef, secret })
  return db.runTransaction(async (tx) => {
    const { known, shownRef, shown } = await readTheirs(tx, db, reportId)
    const talk = talkOf(known.talk)
    const sent = talk.find((one) => one.id === id)
    if (sent) return { at: sent.at }
    if (inARow(talk) >= MAX_IN_A_ROW) throw no(RATE_LIMITED, 'The office has not answered yet')
    if (isSolved !== undefined && !IS_OVER.includes(shown.status as string)) {
      throw no(FAILED_PRECONDITION, 'The office is still working on it')
    }
    const message: TalkMessage = {
      ...{ id, from: 'citizen', words: said, at: now, kind: 'words' },
      ...(isSolved !== undefined && { isSolved }),
    }
    tx.update(db.collection('report_private').doc(reportId), {
      talk: FieldValue.arrayUnion(message),
    })
    // Good news waits for nobody.
    if (isSolved !== true) {
      tx.update(shownRef, {
        citizen: waitingToo(shown.citizen, reportId, now, isSolved),
      })
    }
    return { at: now }
  })
}

export const writeToOffice = onCall(
  {
    region: 'asia-southeast1',
    cors: getCitizenCallableCorsOrigins(),
    enforceAppCheck: shouldEnforceAppCheck(),
    maxInstances: 10,
  },
  async (request) => {
    const parsed = citizenSchema.safeParse(request.data)
    if (!parsed.success) throw new HttpsError('invalid-argument', 'malformed payload')
    const now = Timestamp.now()
    try {
      await enforceRateLimit(adminDb, {
        key: `writeToOffice:${request.auth?.uid ?? `anon:${request.rawRequest.ip ?? 'unknown'}`}`,
        limit: 20,
        windowSeconds: 60,
        now,
      })
      return await writeToOfficeCore(adminDb, { ...parsed.data, now: now.toMillis() })
    } catch (err: unknown) {
      if (err instanceof BantayogError) throw bantayogErrorToHttps(err)
      throw err
    }
  },
)
