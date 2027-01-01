import type { DocumentData, Firestore, Transaction } from 'firebase-admin/firestore'
import { z } from 'zod'
import {
  BantayogError,
  BantayogErrorCode,
  placeFromOps,
  READY_ASKS,
  type AskKind,
  type DispatchIncident,
  type ReadyAsk,
} from '@bantayog/shared-validators'
import {
  dispatchIncident,
  describeIncident,
  describeInFilipino,
} from '../dispatches/dispatch-incident.js'
import {
  ADMIN_ROLES,
  coversTown,
  isActiveTeamStatus,
  managesResponder,
} from '../dispatches/dispatch-scope.js'
import { sendFcmToResponder } from '../ops/fcm-send.js'
import { writeReportEvent } from '../reports/report-event.js'
import { adminCallable, onceForAdmin, type AdminDeps } from '../shared/admin-callable.js'

const docId = z.string().min(1).max(128)
const schema = z
  .object({
    responderUid: docId,
    /** What they should look at. */
    reportId: docId,
    question: z.union([
      z.object({ ready: z.enum(Object.keys(READY_ASKS) as [ReadyAsk, ...ReadyAsk[]]) }).strict(),
      z.object({ words: z.string().trim().min(1).max(200) }).strict(),
    ]),
    idempotencyKey: z.uuid(),
  })
  .strict()

type Deps = AdminDeps<z.infer<typeof schema>>

export interface Ask {
  id: string
  kind: AskKind
  words: string
  /** Then the phone has it in Filipino too. */
  ready?: ReadyAsk
  at: number
  byUid: string
  reportId: string
  /** What and where: they were not sent there. */
  about: DispatchIncident
  /** The alert did not get through, so somebody has to call them. */
  noRing?: true
  answer?: { text: string; at: number; gotAt: number; hasPhoto?: true }
}

function toAsk({ question, actor, now, reportId }: Deps, about: DispatchIncident): Ask {
  const asked =
    'ready' in question
      ? {
          ...{ ready: question.ready, kind: READY_ASKS[question.ready].kind },
          words: READY_ASKS[question.ready].en,
        }
      : { kind: 'yes_no' as const, words: question.words }
  return {
    ...{ id: crypto.randomUUID(), at: now.toMillis(), byUid: actor.uid },
    ...{ ...asked, reportId, about },
  }
}

/** Enough to look back at. The history has them all. */
const KEPT = 5

/** What came back stays in sight when the same person is asked again. */
function answersBefore({ ask, askedBefore = [] }: { ask?: Ask; askedBefore?: Ask[] }): Ask[] {
  return ask?.answer ? [...askedBefore, ask].slice(-KEPT) : askedBefore
}

const no = (code: BantayogErrorCode, why: string) => new BantayogError(code, why)
const { NOT_FOUND, FORBIDDEN, FAILED_PRECONDITION } = BantayogErrorCode

/** What they should look at. An agency has no reports of its own. */
async function readAbout(tx: Transaction, db: Firestore, { actor }: Deps, reportId: string) {
  const [report, ops] = await Promise.all(
    ['reports', 'report_ops'].map(async (name) =>
      (await tx.get(db.collection(name).doc(reportId))).data(),
    ),
  )
  if (!report) throw no(NOT_FOUND, 'Report not found')
  if (!coversTown(actor.claims, report.municipalityId)) throw no(FORBIDDEN, 'Not your incident')
  // Never the words of the caller: this copy is not cleaned when they are forgotten.
  return dispatchIncident(report, { pin: placeFromOps(ops).pin })
}

async function assertFree(
  tx: Transaction,
  db: Firestore,
  uid: string,
  responder: DocumentData,
): Promise<void> {
  if (responder.isActive !== true || responder.availabilityStatus !== 'available') {
    throw no(FAILED_PRECONDITION, 'They are not on duty')
  }
  const { docs } = await tx.get(db.collection('dispatches').where('assignedTo.uid', '==', uid))
  if (docs.some((doc) => isActiveTeamStatus(doc.data().status)))
    throw no(FAILED_PRECONDITION, 'They are on a job now')
}

async function putQuestion(db: Firestore, deps: Deps): Promise<Ask> {
  const { responderUid: uid, reportId, actor } = deps
  return db.runTransaction(async (tx) => {
    const ref = db.collection('responders').doc(uid)
    const responder = (await tx.get(ref)).data()
    if (!responder) throw no(NOT_FOUND, 'Responder not found')
    if (!managesResponder(actor.claims, responder)) throw no(FORBIDDEN, 'Not one of yours')
    await assertFree(tx, db, uid, responder)
    const ask = toAsk(deps, await readAbout(tx, db, deps, reportId))
    tx.update(ref, { ask, askedBefore: answersBefore(responder) })
    writeReportEvent(tx, db, {
      ...{ eventType: 'near_asked', reportId, responderUid: uid, reason: ask.words },
      ...{ actor: actor.uid, agencyId: responder.agencyId as string, at: ask.at },
    })
    return ask
  })
}

/** A newer question may stand there by now, and that one did ring. */
function noteSilence(db: Firestore, uid: string, askId: string): Promise<void> {
  const ref = db.collection('responders').doc(uid)
  return db.runTransaction(async (tx) => {
    const { ask } = ((await tx.get(ref)).data() ?? {}) as { ask?: Ask }
    if (ask?.id === askId) tx.update(ref, { 'ask.noRing': true })
  })
}

/** The question itself is the alert. Often that is all they have to read. */
async function ring(uid: string, { ready, words, about, id }: Ask): Promise<boolean> {
  const { warnings } = await sendFcmToResponder({
    ...{ uid, title: 'A question. You are not being sent' },
    body: `${words} ${describeIncident(about)}`,
    fil: {
      title: 'Tanong lang. Hindi ka pinapapunta',
      body: `${ready ? READY_ASKS[ready].fil : words} ${describeInFilipino(about)}`,
    },
    data: { kind: 'ask', dispatchId: '', askId: id },
  })
  return warnings.length === 0
}

/**
 * Before anybody is sent: somebody who is free may stand right next to it. One question,
 * and the answer is one tap. A new question takes the place of the one before.
 *
 * Never for a team on a job. They have to look at what is in front of them, and a radio
 * asks them without taking their hands or their eyes.
 */
export function askNearbyCore(
  db: Firestore,
  deps: Deps,
): Promise<{ askId: string; hasRung: boolean }> {
  return onceForAdmin(db, 'askNearby', deps, async () => {
    const ask = await putQuestion(db, deps)
    const hasRung = await ring(deps.responderUid, ask)
    if (!hasRung) await noteSilence(db, deps.responderUid, ask.id)
    return { askId: ask.id, hasRung }
  })
}

export const askNearby = adminCallable({
  name: 'askNearby',
  roles: ADMIN_ROLES,
  schema,
  core: askNearbyCore,
})
