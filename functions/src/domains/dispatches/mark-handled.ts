import type { Firestore } from 'firebase-admin/firestore'
import { z } from 'zod'
import { BantayogError, BantayogErrorCode } from '@bantayog/shared-validators'
import { adminCallable, onceForAdmin, type AdminDeps } from '../shared/admin-callable.js'
import { writeReportEvent } from '../reports/report-event.js'
import { ADMIN_ROLES, coversTown, managesDispatch } from './dispatch-scope.js'
import { writeTeamEvent } from './team-event.js'

const schema = z
  .object({
    kind: z.enum(['team', 'request']),
    id: z.string().min(1).max(128),
    idempotencyKey: z.uuid(),
  })
  .strict()

/**
 * "Nobody else is needed." A team that could not go, or an agency that said no,
 * stays at the top of the list until someone sends another team or says this.
 * It covers only what has gone wrong so far: a later problem shows up again.
 *
 * From an agency it means "we have nobody else to send". That ends it for the
 * agency only: the town still has to decide.
 */
export function markHandledCore(db: Firestore, deps: AdminDeps<z.infer<typeof schema>>) {
  const { kind, id, actor } = deps
  return onceForAdmin(db, 'markHandled', deps, () =>
    db.runTransaction(async (tx) => {
      const ref = db
        .collection(kind === 'team' ? 'dispatches' : 'agency_assistance_requests')
        .doc(id)
      const doc = (await tx.get(ref)).data()
      if (!doc) throw new BantayogError(BantayogErrorCode.NOT_FOUND, 'Not found')
      const allowed =
        kind === 'team'
          ? managesDispatch(actor.claims, doc)
          : coversTown(actor.claims, doc.requestedByMunicipality)
      if (!allowed) throw new BantayogError(BantayogErrorCode.FORBIDDEN, 'Not yours to decide')
      const at = deps.now.toMillis()
      const givesUp = actor.claims.role === 'agency_admin'
      tx.update(ref, givesUp ? { movedOnAt: at } : { handledAt: at, handledBy: actor.uid })
      if (kind === 'team') {
        writeTeamEvent(tx, db, {
          type: givesUp ? 'agency_has_nobody' : 'problem_handled',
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
