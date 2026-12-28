import type { Firestore } from 'firebase-admin/firestore'
import { z } from 'zod'
import { BantayogError, BantayogErrorCode } from '@bantayog/shared-validators'
import { ADMIN_ROLES, managesDispatch } from '../dispatches/dispatch-scope.js'
import { writeTeamEvent } from '../dispatches/team-event.js'
import { adminCallable, onceForAdmin, type AdminDeps } from '../shared/admin-callable.js'

const schema = z
  .object({
    dispatchId: z.string().min(1).max(128),
    /** "seen": somebody has opened it. The person in danger is told, and it stays open. */
    outcome: z.enum(['seen', 'safe', 'help_there']),
    /** The SOS this is about. They can press again while the admin is answering. */
    sosAt: z.number().optional(),
    idempotencyKey: z.uuid(),
  })
  .strict()

/**
 * An answer is the only way an SOS leaves the admin screens. Finishing, replacing or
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
      if (deps.sosAt !== undefined && deps.sosAt !== dispatch.sosTriggeredAt) {
        throw new BantayogError(
          BantayogErrorCode.FAILED_PRECONDITION,
          'They pressed SOS again after this one',
        )
      }
      if (deps.outcome === 'seen' && dispatch.sosSeenAt != null) {
        return { dispatchId: deps.dispatchId }
      }
      const at = deps.now.toMillis()
      const event = { dispatchId: deps.dispatchId, dispatch, actorUid: deps.actor.uid, at }
      if (deps.outcome === 'seen') {
        tx.update(ref, { sosSeenAt: at })
        writeTeamEvent(tx, db, { ...event, type: 'sos_seen' })
      } else {
        tx.update(ref, {
          ...{ sosOpen: false, sosAnsweredAt: at, sosAnsweredBy: deps.actor.uid },
          sosOutcome: deps.outcome,
        })
        writeTeamEvent(tx, db, { ...event, type: 'sos_answered', reason: deps.outcome })
      }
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
