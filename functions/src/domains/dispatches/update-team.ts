import type { Firestore } from 'firebase-admin/firestore'
import { z } from 'zod'
import { BantayogError, BantayogErrorCode } from '@bantayog/shared-validators'
import { adminCallable, onceForAdmin, type AdminDeps } from '../shared/admin-callable.js'
import { acceptDispatchCore } from './accept-dispatch.js'
import { advanceDispatchCore } from './advance-dispatch.js'
import { ADMIN_ROLES, managesDispatch } from './dispatch-scope.js'

const schema = z
  .object({
    dispatchId: z.string().min(1).max(128),
    to: z.enum(['accepted', 'en_route', 'on_scene', 'resolved']),
    /** How it ended. Only for "resolved". */
    summary: z.string().trim().min(1).max(500).optional(),
    idempotencyKey: z.uuid(),
  })
  .strict()

const AFTER_YES = ['acknowledged', 'en_route', 'on_scene', 'resolved'] as const

/**
 * The team has no signal, or a dead phone, and says on the radio where they are.
 * Goes through every step that is missing, exactly as if they had tapped it
 * themselves. The history says who wrote it down.
 */
export async function updateTeamCore(
  db: Firestore,
  deps: AdminDeps<z.infer<typeof schema>>,
): Promise<{ dispatchId: string }> {
  const { dispatchId, to, summary, actor, now, idempotencyKey } = deps
  if (to === 'resolved' && !summary) {
    throw new BantayogError(BantayogErrorCode.INVALID_ARGUMENT, 'summary required')
  }
  const dispatch = (await db.collection('dispatches').doc(dispatchId).get()).data()
  if (!dispatch) throw new BantayogError(BantayogErrorCode.NOT_FOUND, 'Dispatch not found')
  if (!managesDispatch(actor.claims, dispatch)) {
    throw new BantayogError(BantayogErrorCode.FORBIDDEN, 'Not your team')
  }
  const { uid } = dispatch.assignedTo as { uid: string }
  const toldBy = { uid: actor.uid, role: String(actor.claims.role) }
  return onceForAdmin(db, 'updateTeam', deps, async () => {
    const step = (name: string) => ({
      ...{ dispatchId, now, toldBy },
      idempotencyKey: `${idempotencyKey}:${name}`,
    })
    await acceptDispatchCore(db, { ...step('accepted'), actor: { uid } })
    const last = to === 'accepted' ? -1 : AFTER_YES.indexOf(to)
    for (const next of AFTER_YES.slice(0, last + 1)) {
      await advanceDispatchCore(db, {
        ...step(next),
        to: next,
        ...(next === 'resolved' && summary && { resolutionSummary: summary }),
        actor: { uid, claims: { role: 'responder' } },
      })
    }
    return { dispatchId }
  })
}

export const updateTeam = adminCallable({
  name: 'updateTeam',
  roles: ADMIN_ROLES,
  schema,
  core: updateTeamCore,
})
