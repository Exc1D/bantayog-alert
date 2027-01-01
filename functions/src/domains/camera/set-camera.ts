import { FieldValue, type Firestore } from 'firebase-admin/firestore'
import { z } from 'zod'
import { readRecentOwnDispatch } from '../dispatches/assigned-dispatch.js'
import { isActiveTeamStatus } from '../dispatches/dispatch-scope.js'
import { writeTeamEvent } from '../dispatches/team-event.js'
import {
  onceForResponder,
  responderCallable,
  type ResponderDeps,
} from '../shared/responder-callable.js'

const schema = z
  .object({
    dispatchId: z.string().min(1).max(128),
    on: z.boolean(),
    idempotencyKey: z.uuid(),
  })
  .strict()

/** What the dispatch says about it. `at`: since when it is on, or off. */
export interface Camera {
  on?: boolean
  at?: number
  watchedBy?: string[]
}

/**
 * "You can look through my phone now." Only the responder can say that, and take it
 * back. The camera itself does not run until somebody at the office looks.
 */
export function setCameraCore(
  db: Firestore,
  deps: ResponderDeps<z.infer<typeof schema>>,
): Promise<Required<Pick<Camera, 'on' | 'at'>>> {
  const { dispatchId, actor } = deps
  const now = deps.now.toMillis()
  return onceForResponder(db, 'setCamera', deps, () =>
    db.runTransaction(async (tx) => {
      const own = { dispatchId, uid: actor.uid, now }
      const dispatch = await readRecentOwnDispatch(tx, db, own)
      // Without signal "on" can get here after the job is over.
      const on = deps.on && isActiveTeamStatus(dispatch.status)
      const { on: wasOn = false, at = 0 } = (dispatch.camera ?? {}) as Camera
      if (on === wasOn) return { on, at }
      tx.update(db.collection('dispatches').doc(dispatchId), {
        ...{ camera: { on, at: now }, watch: FieldValue.delete() },
      })
      writeTeamEvent(tx, db, {
        ...{ type: on ? 'camera_on' : 'camera_off', dispatchId, dispatch, at: now },
        actorUid: actor.uid,
      })
      return { on, at: now }
    }),
  )
}

export const setCamera = responderCallable({ schema, core: setCameraCore })
