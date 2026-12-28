import { FieldValue, type DocumentData, type Firestore } from 'firebase-admin/firestore'
import { z } from 'zod'
import { BantayogError, BantayogErrorCode } from '@bantayog/shared-validators'
import { adminCallable, onceForAdmin, type AdminDeps } from '../shared/admin-callable.js'
import { writeReportEvent } from '../reports/report-event.js'
import { ADMIN_ROLES, coversTown, managesDispatch } from './dispatch-scope.js'
import { writeTeamEvent } from './team-event.js'

const docId = z.string().min(1).max(128)
const schema = z.discriminatedUnion('kind', [
  z.object({ kind: z.enum(['team', 'request']), id: docId, idempotencyKey: z.uuid() }).strict(),
  // Somebody called the team. `newsAt` says which news they were told.
  z
    .object({ kind: z.literal('told'), id: docId, newsAt: z.number(), idempotencyKey: z.uuid() })
    .strict(),
])

type Deps = AdminDeps<z.infer<typeof schema>>

function toldAbout(dispatch: DocumentData, newsAt: number) {
  if ((dispatch.tell as { at?: number } | undefined)?.at !== newsAt) {
    throw new BantayogError(
      BantayogErrorCode.CONFLICT,
      'There is more news for this team. Look at it first',
    )
  }
  return { tell: FieldValue.delete() }
}

function decision(deps: Deps, doc: DocumentData, at: number) {
  const { uid, claims } = deps.actor
  if (deps.kind === 'told') {
    return { type: 'team_told', changes: toldAbout(doc, deps.newsAt) } as const
  }
  return claims.role === 'agency_admin'
    ? ({ type: 'agency_has_nobody', changes: { movedOnAt: at } } as const)
    : ({
        type: 'problem_handled',
        changes: { handledAt: at, handledBy: uid, helpOpen: false },
      } as const)
}

/**
 * "Nobody else is needed." A team that could not go, or an agency that said no,
 * stays at the top of the list until someone sends another team or says this.
 * It covers only what has gone wrong so far: a later problem shows up again.
 *
 * From an agency it means "we have nobody else to send". That ends it for the
 * agency only: the town still has to decide.
 *
 * "They know" is something else: the team that is going was called about what
 * changed. Whatever went wrong stays, and so does news that came in meanwhile.
 */
export function markHandledCore(db: Firestore, deps: Deps) {
  const { kind, id, actor } = deps
  const isTeam = kind !== 'request'
  return onceForAdmin(db, 'markHandled', deps, () =>
    db.runTransaction(async (tx) => {
      const ref = db.collection(isTeam ? 'dispatches' : 'agency_assistance_requests').doc(id)
      const doc = (await tx.get(ref)).data()
      if (!doc) throw new BantayogError(BantayogErrorCode.NOT_FOUND, 'Not found')
      const allowed = isTeam
        ? managesDispatch(actor.claims, doc)
        : coversTown(actor.claims, doc.requestedByMunicipality)
      if (!allowed) throw new BantayogError(BantayogErrorCode.FORBIDDEN, 'Not yours to decide')
      const at = deps.now.toMillis()
      const { type, changes } = decision(deps, doc, at)
      tx.update(ref, changes)
      if (isTeam) {
        writeTeamEvent(tx, db, {
          type,
          dispatchId: id,
          dispatch: doc,
          actorUid: actor.uid,
          at,
        })
      } else {
        writeReportEvent(tx, db, {
          eventType: 'agency_answer_handled',
          reportId: doc.reportId as string,
          agencyId: doc.targetAgencyId as string,
          actor: actor.uid,
          at,
        })
      }
      return { id }
    }),
  )
}

export const markHandled = adminCallable({
  name: 'markHandled',
  roles: ADMIN_ROLES,
  schema,
  core: markHandledCore,
})
