import type { DocumentData, Firestore } from 'firebase-admin/firestore'
import { z } from 'zod'
import { BantayogError, BantayogErrorCode } from '@bantayog/shared-validators'
import { ADMIN_ROLES, isActiveTeamStatus, managesDispatch } from '../dispatches/dispatch-scope.js'
import { writeTeamEvent } from '../dispatches/team-event.js'
import { adminCallable, type AdminDeps } from '../shared/admin-callable.js'
import { iceServers } from './ice-servers.js'
import type { Camera } from './set-camera.js'

const schema = z
  .object({
    dispatchId: z.string().min(1).max(128),
    /** One try to see the picture. The next try has another one. */
    watchId: z.uuid(),
    /** What the page of the office can show, and how to reach it. Not there on the first call. */
    offer: z.string().min(1).max(20_000).optional(),
  })
  .strict()

/** By then the two have found each other, or the office has tried again. */
const OLD_MS = 2 * 60_000

const isNew = (now: number) => (entry: [string, unknown]) =>
  now - ((entry[1] as { at?: number }).at ?? 0) < OLD_MS

function assertCanWatch(actor: AdminDeps<unknown>['actor'], dispatch: DocumentData | undefined) {
  if (!dispatch) throw new BantayogError(BantayogErrorCode.NOT_FOUND, 'Dispatch not found')
  if (!managesDispatch(actor.claims, dispatch)) {
    throw new BantayogError(BantayogErrorCode.FORBIDDEN, 'Not your team')
  }
  const camera = (dispatch.camera ?? {}) as Camera
  if (!camera.on || !isActiveTeamStatus(String(dispatch.status))) {
    throw new BantayogError(BantayogErrorCode.FAILED_PRECONDITION, 'Their camera is off')
  }
  return camera
}

/**
 * The office wants to look. First it asks how the two can reach each other, then it
 * puts its offer on the dispatch, where the phone finds it and answers (showCamera).
 * The picture itself never passes through here.
 */
export async function watchCameraCore(
  db: Firestore,
  deps: AdminDeps<z.infer<typeof schema>>,
): Promise<{ iceServers: Awaited<ReturnType<typeof iceServers>> }> {
  const { dispatchId, watchId, offer, actor } = deps
  const at = deps.now.toMillis()
  const ref = db.collection('dispatches').doc(dispatchId)
  if (!offer) {
    assertCanWatch(actor, (await ref.get()).data())
    return { iceServers: await iceServers() }
  }
  const servers = await iceServers()
  await db.runTransaction(async (tx) => {
    const dispatch = (await tx.get(ref)).data()
    const camera = assertCanWatch(actor, dispatch)
    const { watchedBy = [] } = camera
    const others = Object.entries((dispatch?.watch ?? {}) as object).filter(isNew(at))
    tx.update(ref, {
      watch: Object.fromEntries([...others, [watchId, { offer, iceServers: servers, at }]]),
    })
    if (watchedBy.includes(actor.uid) || !dispatch) return
    // Whoever is filmed has a right to know who looked. Once, not with every new try.
    tx.update(ref, { camera: { ...camera, watchedBy: [...watchedBy, actor.uid] } })
    writeTeamEvent(tx, db, {
      ...{ type: 'camera_watched', dispatchId, dispatch, actorUid: actor.uid, at },
    })
  })
  return { iceServers: servers }
}

export const watchCamera = adminCallable({
  name: 'watchCamera',
  roles: ADMIN_ROLES,
  schema,
  core: watchCameraCore,
})
