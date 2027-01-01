import type { Firestore } from 'firebase-admin/firestore'
import { z } from 'zod'
import { BantayogError, BantayogErrorCode } from '@bantayog/shared-validators'
import { requestBackupCore } from '../agency/request-backup.js'
import { adminCallable, onceForAdmin, type AdminDeps } from '../shared/admin-callable.js'
import { acceptDispatchCore } from './accept-dispatch.js'
import { advanceDispatchCore } from './advance-dispatch.js'
import { declineDispatchCore } from './decline-dispatch.js'
import { ADMIN_ROLES, managesDispatch } from './dispatch-scope.js'
import { markDispatchUnableToCompleteCore } from './mark-dispatch-unable-to-complete.js'

const schema = z
  .object({
    dispatchId: z.string().min(1).max(128),
    to: z.enum(['accepted', 'en_route', 'on_scene', 'resolved', 'needs_help', 'cannot']),
    /** How it ended. Only for "resolved". */
    summary: z.string().trim().min(1).max(500).optional(),
    /** What they need, or why they cannot go on. Only for those two. */
    reason: z.string().trim().min(1).max(200).optional(),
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
  const { dispatchId, to, summary, reason = '', actor, now, idempotencyKey } = deps
  if (to === 'resolved' && !summary) {
    throw new BantayogError(BantayogErrorCode.INVALID_ARGUMENT, 'summary required')
  }
  if ((to === 'needs_help' || to === 'cannot') && !reason) {
    throw new BantayogError(BantayogErrorCode.INVALID_ARGUMENT, 'reason required')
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
    const them = { uid, claims: { role: 'responder' } }
    if (to === 'cannot') {
      await (dispatch.status === 'pending'
        ? declineDispatchCore(db, { ...step('declined'), declineReason: reason, actor: them })
        : markDispatchUnableToCompleteCore(db, { ...step('stopped'), reason, actor: them }))
      return { dispatchId }
    }
    await acceptDispatchCore(db, { ...step('accepted'), actor: { uid } })
    if (to === 'needs_help') {
      await requestBackupCore(db, { ...step('help'), reason, actor: them })
      return { dispatchId }
    }
    const last = to === 'accepted' ? -1 : AFTER_YES.indexOf(to)
    for (const next of AFTER_YES.slice(0, last + 1)) {
      await advanceDispatchCore(db, {
        ...step(next),
        to: next,
        ...(next === 'resolved' && summary && { resolutionSummary: summary }),
        actor: them,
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
