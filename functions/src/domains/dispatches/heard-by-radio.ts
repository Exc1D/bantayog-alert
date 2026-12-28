import type { Firestore, Transaction } from 'firebase-admin/firestore'
import { z } from 'zod'
import {
  BantayogError,
  BantayogErrorCode,
  isTerminalReportStatus,
  type DispatchDoc,
  type ReportStatus,
} from '@bantayog/shared-validators'
import { adminCallable, onceForAdmin, type AdminDeps } from '../shared/admin-callable.js'
import { ADMIN_ROLES, isActiveTeamStatus, managesDispatch } from './dispatch-scope.js'
import { isAlreadyThere, moveOn, tellCitizenResolved } from './move-on.js'
import { writeTeamEvent } from './team-event.js'

const words = z.string().trim().min(1).max(500)
const schema = z
  .object({
    dispatchId: z.string().min(1).max(128),
    heard: z.union([
      z.object({ step: z.enum(['accepted', 'en_route', 'on_scene']) }).strict(),
      z.object({ step: z.literal('resolved'), summary: words }).strict(),
      z.object({ text: words }).strict(),
      // More help for them.
      z.object({ needs: words }).strict(),
    ]),
    idempotencyKey: z.uuid(),
  })
  .strict()

type Deps = AdminDeps<z.infer<typeof schema>>

const no = (code: BantayogErrorCode, why: string) => new BantayogError(code, why)
const { NOT_FOUND, FORBIDDEN, FAILED_PRECONDITION } = BantayogErrorCode

type Heard = Deps['heard']
type Step = Extract<Heard, { step: string }>
/** Which job, and by whom and when it was written down. */
type Job = Pick<Deps, 'dispatchId' | 'actor'> & {
  dispatch: DispatchDoc
  at: number
  correlationId: string
}

async function readTheirs(tx: Transaction, db: Firestore, { dispatchId, actor, heard }: Deps) {
  const ref = db.collection('dispatches').doc(dispatchId)
  const dispatch = (await tx.get(ref)).data() as DispatchDoc | undefined
  if (!dispatch) throw no(NOT_FOUND, 'Dispatch not found')
  if (!managesDispatch(actor.claims, dispatch)) throw no(FORBIDDEN, 'Not your team')
  const isKnown = 'step' in heard && isAlreadyThere(dispatch.status, heard.step)
  if (!isKnown && !isActiveTeamStatus(dispatch.status)) {
    throw no(FAILED_PRECONDITION, 'They are no longer on this job')
  }
  return { dispatch, isKnown }
}

/** The same as from their phone: they read there what the office has from them. */
function writeWords(tx: Transaction, db: Firestore, heard: Exclude<Heard, Step>, job: Job) {
  const { dispatchId, dispatch, at, actor } = job
  const isNeed = 'needs' in heard
  if (isNeed && ['pending', 'escalated'].includes(dispatch.status)) {
    throw no(FAILED_PRECONDITION, 'They have not said yes yet')
  }
  tx.update(
    db.collection('dispatches').doc(dispatchId),
    isNeed
      ? { backupRequestedAt: at, backupReason: heard.needs, helpOpen: true }
      : { says: { text: heard.text, at, gotAt: at, byRadio: true } },
  )
  writeTeamEvent(tx, db, {
    ...{ type: isNeed ? 'backup_requested' : 'team_says', byRadio: true },
    ...{ dispatchId, dispatch, at, actorUid: actor.uid },
    reason: isNeed ? heard.needs : heard.text,
  })
}

async function writeStep(tx: Transaction, db: Firestore, heard: Step, { actor, ...job }: Job) {
  const report = await tx.get(db.collection('reports').doc(job.dispatch.reportId))
  const status = report.data()?.status as ReportStatus | undefined
  if (status && isTerminalReportStatus(status)) {
    throw no(FAILED_PRECONDITION, 'This incident is closed')
  }
  await moveOn(tx, db, {
    ...{ ...job, to: heard.step, byRadio: true },
    summary: heard.step === 'resolved' ? heard.summary : undefined,
    actor: { uid: actor.uid, role: actor.claims.role ?? 'admin' },
  })
}

/**
 * Hands that hold a rope or a stretcher cannot tap. What a team says by radio counts as
 * much as a tap on its phone, so the office can write it down for them: "we are here",
 * "the road is blocked". The history says that it came by radio, and who wrote it.
 */
export async function heardByRadioCore(db: Firestore, deps: Deps): Promise<{ status: string }> {
  const { dispatchId, heard, actor } = deps
  const at = deps.now.toMillis()
  const correlationId = deps.idempotencyKey
  return onceForAdmin(db, 'heardByRadio', deps, async () => {
    const { dispatch, isKnown } = await db.runTransaction(async (tx) => {
      const found = await readTheirs(tx, db, deps)
      const job: Job = { dispatchId, actor, dispatch: found.dispatch, at, correlationId }
      if (!found.isKnown) {
        if ('step' in heard) await writeStep(tx, db, heard, job)
        else writeWords(tx, db, heard, job)
      }
      return found
    })
    if (isKnown || !('step' in heard)) return { status: dispatch.status }
    if (heard.step === 'resolved') {
      const about = { dispatchId, reportId: dispatch.reportId, at, correlationId }
      await tellCitizenResolved(db, about, heard.summary)
    }
    return { status: heard.step }
  })
}

export const heardByRadio = adminCallable({
  name: 'heardByRadio',
  roles: ADMIN_ROLES,
  schema,
  core: heardByRadioCore,
})
