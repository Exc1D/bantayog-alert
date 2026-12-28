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
  managesDispatch,
  managesResponder,
} from '../dispatches/dispatch-scope.js'
import { writeTeamEvent } from '../dispatches/team-event.js'
import { sendFcmToResponder } from '../ops/fcm-send.js'
import { writeReportEvent } from '../reports/report-event.js'
import { adminCallable, onceForAdmin, type AdminDeps } from '../shared/admin-callable.js'

const docId = z.string().min(1).max(128)
const schema = z
  .object({
    to: z.union([
      z.object({ dispatchId: docId }).strict(),
      // Somebody who is free. `reportId`: what they should look at.
      z.object({ responderUid: docId, reportId: docId.optional() }).strict(),
    ]),
    question: z.union([
      z.object({ ready: z.enum(Object.keys(READY_ASKS) as [ReadyAsk, ...ReadyAsk[]]) }).strict(),
      z
        .object({ words: z.string().trim().min(1).max(200), kind: z.enum(['yes_no', 'task']) })
        .strict(),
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
  reportId: string | null
  /** What and where, for somebody who was not sent there. */
  about?: DispatchIncident
  answer?: { text: string; at: number; gotAt: number; hasPhoto?: true }
}

function toAsk({ question, actor, now }: Deps, more: Pick<Ask, 'reportId' | 'about'>): Ask {
  const asked =
    'ready' in question
      ? { ready: question.ready, kind: READY_ASKS[question.ready].kind }
      : { kind: question.kind }
  const words = 'ready' in question ? READY_ASKS[question.ready].en : question.words
  return {
    ...{ id: crypto.randomUUID(), words, at: now.toMillis(), byUid: actor.uid },
    ...{ ...asked, ...more },
  }
}

const no = (code: BantayogErrorCode, why: string) => new BantayogError(code, why)
const { NOT_FOUND, FORBIDDEN, FAILED_PRECONDITION } = BantayogErrorCode

interface Asked {
  uid: string
  dispatchId: string
  ask: Ask
}

/** Someone who is on a job. Whoever runs the incident may ask, and so may their agency. */
async function askOnJob(
  tx: Transaction,
  db: Firestore,
  deps: Deps,
  dispatchId: string,
): Promise<Asked> {
  const ref = db.collection('dispatches').doc(dispatchId)
  const dispatch = (await tx.get(ref)).data()
  if (!dispatch) throw no(NOT_FOUND, 'Dispatch not found')
  if (!managesDispatch(deps.actor.claims, dispatch)) throw no(FORBIDDEN, 'Not your team')
  if (!isActiveTeamStatus(dispatch.status)) {
    throw no(FAILED_PRECONDITION, 'They are no longer on this job')
  }
  const ask = toAsk(deps, { reportId: dispatch.reportId as string })
  tx.update(ref, { ask })
  writeTeamEvent(tx, db, {
    ...{ type: 'team_asked', dispatchId, dispatch, reason: ask.words },
    ...{ actorUid: deps.actor.uid, at: ask.at },
  })
  return { uid: (dispatch.assignedTo as { uid: string }).uid, dispatchId, ask }
}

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

function assertPhotoHasPlace(question: Deps['question'], reportId: string | undefined): void {
  if (!reportId && 'ready' in question && question.ready === 'photo') {
    throw no(FAILED_PRECONDITION, 'A photo belongs to an incident')
  }
}

/** Someone who is free, and may be standing next to it. */
async function askFree(
  tx: Transaction,
  db: Firestore,
  deps: Deps,
  { responderUid: uid, reportId }: { responderUid: string; reportId?: string | undefined },
): Promise<Asked> {
  assertPhotoHasPlace(deps.question, reportId)
  const ref = db.collection('responders').doc(uid)
  const responder = (await tx.get(ref)).data()
  if (!responder) throw no(NOT_FOUND, 'Responder not found')
  if (!managesResponder(deps.actor.claims, responder)) throw no(FORBIDDEN, 'Not one of yours')
  await assertFree(tx, db, uid, responder)
  const about = reportId ? await readAbout(tx, db, deps, reportId) : undefined
  const ask = toAsk(deps, { reportId: reportId ?? null, ...(about && { about }) })
  tx.update(ref, { ask })
  if (reportId) {
    writeReportEvent(tx, db, {
      ...{ eventType: 'near_asked', reportId, responderUid: uid, reason: ask.words },
      ...{ actor: deps.actor.uid, agencyId: responder.agencyId as string, at: ask.at },
    })
  }
  return { uid, dispatchId: '', ask }
}

/** The question itself is the alert. Often that is all they have to read. */
async function ring({ uid, dispatchId, ask }: Asked): Promise<boolean> {
  const { ready, words, about, id } = ask
  const say = (text: string, where: string) => [text, where].filter(Boolean).join(' ')
  const { warnings } = await sendFcmToResponder({
    ...{ uid, title: 'The office asks you' },
    body: say(words, about ? describeIncident(about) : ''),
    fil: {
      title: 'May tanong ang opisina',
      body: say(ready ? READY_ASKS[ready].fil : words, about ? describeInFilipino(about) : ''),
    },
    data: { kind: 'ask', dispatchId, askId: id },
  })
  return warnings.length === 0
}

/**
 * The office cannot see what its people see. This asks one of them one thing, and the
 * answer is one tap. A new question takes the place of the one before.
 */
export function askTeamCore(
  db: Firestore,
  deps: Deps,
): Promise<{ askId: string; hasRung: boolean }> {
  return onceForAdmin(db, 'askTeam', deps, async () => {
    const { to } = deps
    const asked = await db.runTransaction((tx) =>
      'dispatchId' in to ? askOnJob(tx, db, deps, to.dispatchId) : askFree(tx, db, deps, to),
    )
    return { askId: asked.ask.id, hasRung: await ring(asked) }
  })
}

export const askTeam = adminCallable({
  name: 'askTeam',
  roles: ADMIN_ROLES,
  schema,
  core: askTeamCore,
})
