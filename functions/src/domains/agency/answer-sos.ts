import type { Firestore } from 'firebase-admin/firestore'
import { z } from 'zod'
import { BantayogError, BantayogErrorCode } from '@bantayog/shared-validators'
import { ADMIN_ROLES, managesDispatch } from '../dispatches/dispatch-scope.js'
import { writeTeamEvent } from '../dispatches/team-event.js'
import { adminCallable, onceForAdmin, type AdminDeps } from '../shared/admin-callable.js'

const schema = z
  .object({
    dispatchId: z.string().min(1).max(128),
    outcome: z.enum(['safe', 'help_there']),
    idempotencyKey: z.uuid(),
  })
  .strict()

/**
 * The only way an SOS leaves the admin screens. Finishing, replacing or
 * stopping the team does not answer it: someone has to say the person is safe.
 */
export function answerSosCore(db: Firestore, deps: AdminDeps<z.infer<typeof schema>>) {
  return onceForAdmin(db, 'answerSos', deps, () =>
    db.runTransaction(async (tx) => {
      const ref = db.collection('dispatches').doc(deps.dispatchId)
      const dispatch = (await tx.get(ref)).data()
      if (!dispatch) throw new BantayogError(BantayogErrorCode.NOT_FOUND, 'Dispatch not found')
      if (!managesDispatch(deps.actor.claims, dispatch)) {
        throw new BantayogError(BantayogErrorCode.FORBIDDEN, 'Not one of your teams')
      }
      if (dispatch.sosOpen !== true) {
        throw new BantayogError(
          BantayogErrorCode.FAILED_PRECONDITION,
          'This SOS was already answered',
        )
      }
      const at = deps.now.toMillis()
      tx.update(ref, { sosOpen: false, sosAnsweredAt: at, sosAnsweredBy: deps.actor.uid })
      writeTeamEvent(tx, db, {
        type: 'sos_answered',
        dispatchId: deps.dispatchId,
        dispatch,
        actorUid: deps.actor.uid,
        at,
        reason: deps.outcome,
      })
      return { dispatchId: deps.dispatchId }
    }),
  )
}

export const answerSos = adminCallable({
  name: 'answerSos',
  roles: ADMIN_ROLES,
  schema,
  core: answerSosCore,
})
