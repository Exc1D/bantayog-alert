import { onCall, HttpsError } from 'firebase-functions/v2/https'
import {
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
  MAX_UNREAD,
  isCounted,
  READY_TALK,
  talkOf,
  unreadOf,
  type CitizenAsk,
  type TalkMessage,
} from '@bantayog/shared-validators'
import { adminDb } from '../../admin-init.js'
import { sendFcmToCitizen } from '../ops/fcm-send.js'
import { adminCallable, onceForAdmin, type AdminDeps } from '../shared/admin-callable.js'
import { shouldEnforceAppCheck } from '../shared/app-check-config.js'
import { getCitizenCallableCorsOrigins } from '../shared/callable-config.js'
import { officeName } from '../shared/office-name.js'
import { enforceRateLimit } from '../shared/enforce-rate-limit.js'
import { bantayogErrorToHttps } from '../shared/https-error.js'
import { writeReportEvent } from './report-event.js'
import { reportIdFor } from './report-secret.js'
import { reportInTown } from './town-report.js'
import { answered } from './asked-all.js'
import { withoutWaiting, withWords } from './waiting.js'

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
    /** Null when there is nothing to answer: it was read. "called": and they were called. */
    say: z
      .union([
        z.literal('called'),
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
type Say = Exclude<OfficeDeps['say'], 'called' | null>

const wordsOf = (say: Say) =>
  'ready' in say
    ? { ready: say.ready, words: CITIZEN_ASKS[say.ready].en, kind: CITIZEN_ASKS[say.ready].kind }
    : { words: say.words, kind: say.needsAnswer ? ('words' as const) : ('tell' as const) }

/** Nothing when they only read it, or called. */
function toOfficeMessage(
  { say, idempotencyKey: id, actor }: OfficeDeps,
  at: number,
): TalkMessage | null {
  if (say === null || say === 'called') return null
  return { ...{ id, from: 'office', at, office: officeName(actor.claims) }, ...wordsOf(say) }
}

/** Where the office looks: a joined report is shown with the one it was joined into. */
export const shownWith = (reportId: string, report: DocumentData) =>
  typeof report.mergedInto === 'string' ? report.mergedInto : reportId

/** Far more than anybody reads, and still small enough for one document. */
const KEPT = 400

/** Nobody else wrote at the same moment, so that each message is news once. */
export const momentFor = (now: number, known: DocumentData | undefined) =>
  Math.max(
    now,
    (talkOf(known?.talk).pop()?.at ?? 0) + 1,
    ((known?.officeSeenAt as number | undefined) ?? 0) + 1,
  )

export const withMessage = (known: DocumentData | undefined, message: object) =>
  [...((known?.talk ?? []) as object[]), message].slice(-KEPT)

/** The public name of their report, or nothing when they cannot read what we write. */
export function appRefOf(report: DocumentData, known: DocumentData | undefined) {
  const ref: unknown = known?.publicTrackingRef
  const isOwnPhone = report.reporterRole === 'citizen' && known?.takenBy === undefined
  const canRead = isOwnPhone && report.submittedBy !== 'citizen_deleted'
  return canRead && typeof ref === 'string' ? ref : undefined
}

function assertHasApp(report: DocumentData, known: DocumentData | undefined): string {
  const ref = appRefOf(report, known)
  if (ref === undefined) throw no(FAILED_PRECONDITION, 'They did not report with the app')
  if (report.status === 'cancelled') throw no(FAILED_PRECONDITION, 'They took this report back')
  return ref
}

async function stopWaiting(
  tx: Transaction,
  db: Firestore,
  reportId: string,
  report: DocumentData,
): Promise<void> {
  const shownRef = db.collection('reports').doc(shownWith(reportId, report))
  const shown = shownRef.id === reportId ? report : (await tx.get(shownRef)).data()
  if (shown?.citizen) tx.update(shownRef, { citizen: withoutWaiting(reportId, shown) })
}

const hasUnread = (talk: TalkMessage[], readUpTo: number) =>
  talk.some(({ from, at, isSolved }) => from === 'citizen' && at > readUpTo && isSolved !== true)

async function putOfficeWords(db: Firestore, deps: OfficeDeps): Promise<TalkMessage | null> {
  const { reportId, say, actor, readUpTo, idempotencyKey: id } = deps
  return db.runTransaction(async (tx) => {
    const ref = db.collection('reports').doc(reportId)
    const privateRef = db.collection('report_private').doc(reportId)
    const [snap, privateSnap] = await Promise.all([tx.get(ref), tx.get(privateRef)])
    const report = reportInTown(snap, actor.claims)
    const known = privateSnap.data()
    const lookupRef = db.collection('report_lookup').doc(assertHasApp(report, known))
    const talk = talkOf(known?.talk)
    // The first try got this far already.
    const sent = talk.find((one) => one.id === id)
    if (sent) return sent
    const at = momentFor(deps.now.toMillis(), known)
    const message = toOfficeMessage(deps, at)
    const isMore = hasUnread(talk, readUpTo)
    if (!isMore) await stopWaiting(tx, db, reportId, report)
    if (say === 'called') {
      writeReportEvent(tx, db, {
        ...{ eventType: 'citizen_called', reportId: shownWith(reportId, report) },
        ...{ actor: actor.uid, at },
      })
    }
    tx.update(privateRef, {
      officeSeenAt: isMore ? readUpTo : at,
      ...(message && { talk: withMessage(known, { ...message, byUid: actor.uid }) }),
    })
    tx.update(lookupRef, { talkAt: at, ...(message && { officeWroteAt: at }) })
    return message
  })
}

export function noteSilence(db: Firestore, reportId: string, messageId: string): Promise<void> {
  const ref = db.collection('report_private').doc(reportId)
  return db.runTransaction(async (tx) => {
    const talk = ((await tx.get(ref)).data()?.talk ?? []) as TalkMessage[]
    tx.update(ref, {
      talk: talk.map((one) => (one.id === messageId ? { ...one, noRing: true } : one)),
    })
  })
}

// DRAFT: the Filipino words have not yet been reviewed by a native speaker.
const NEWS = { en: 'News about your report', fil: 'Balita sa report mo' }
const QUESTION = { en: 'A question about your report', fil: 'May tanong kami sa report mo' }

export async function ring(
  reportId: string,
  { ready, words, kind }: TalkMessage,
): Promise<boolean> {
  const title = kind === 'tell' ? NEWS : QUESTION
  const { warnings } = await sendFcmToCitizen({
    reportId,
    words: {
      en: { title: title.en, body: words },
      fil: { title: title.fil, body: ready ? READY_TALK[ready].fil : words },
    },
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
    /** The question they were looking at. The office may have asked another one meanwhile. */
    answers: z.string().min(1).max(64).optional(),
  })
  .strict()

export type CitizenWords = z.infer<typeof citizenSchema>

/** Saying that it is not solved must still get through to an office that reads nothing. */
const MORE_FOR_SOLVED = 5
function assertMayWrite(known: DocumentData, talk: TalkMessage[], isSolved?: boolean): void {
  const allowed = MAX_UNREAD + (isSolved === undefined ? 0 : MORE_FOR_SOLVED)
  if (unreadOf(talk, known.officeSeenAt as number | undefined).length >= allowed) {
    throw no(RATE_LIMITED, 'The office has not read it yet')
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

/** What the incident shows from now on. */
function newsFor(
  shown: DocumentData,
  said: { reportId: string; talk: TalkMessage[]; message: TalkMessage },
): DocumentData {
  const { reportId, talk, message } = said
  const { at, isSolved } = message
  // Eighty people were asked at once. Their one tap is counted, and nobody has to read it.
  if (isCounted(talk, message)) return answered(shown, said)
  // Good news waits for nobody, and ends the waiting.
  const citizen = isSolved
    ? withoutWaiting(reportId, shown)
    : withWords(shown, { reportId, at, isSolved })
  return { ...answered(shown, said), citizen }
}

export async function writeToOfficeCore(
  db: Firestore,
  { publicRef, secret, id, words: said, isSolved, answers, now }: CitizenWords & { now: number },
): Promise<{ at: number }> {
  const reportId = await reportIdFor(db, { publicRef, secret })
  return db.runTransaction(async (tx) => {
    const { known, shownRef, shown } = await readTheirs(tx, db, reportId)
    const talk = talkOf(known.talk)
    const sent = talk.find((one) => one.id === id)
    if (sent) return { at: sent.at }
    assertMayWrite(known, talk, isSolved)
    if (isSolved !== undefined && !IS_OVER.includes(shown.status as string)) {
      throw no(FAILED_PRECONDITION, 'The office is still working on it')
    }
    const at = momentFor(now, known)
    const message: TalkMessage = {
      ...{ id, from: 'citizen', words: said, at, kind: 'words' },
      ...(isSolved !== undefined && { isSolved }),
      ...(answers !== undefined && { answers }),
    }
    tx.update(db.collection('report_private').doc(reportId), {
      talk: withMessage(known, message),
    })
    const news = newsFor(shown, { reportId, talk, message })
    if (Object.keys(news).length > 0) tx.update(shownRef, news)
    return { at }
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
