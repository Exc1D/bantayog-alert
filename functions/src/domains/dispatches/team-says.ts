import { onCall, HttpsError } from 'firebase-functions/v2/https'
import { Timestamp, type Firestore } from 'firebase-admin/firestore'
import { z } from 'zod'
import { BantayogError } from '@bantayog/shared-validators'
import { adminDb } from '../../admin-init.js'
import { withIdempotency } from '../../idempotency/guard.js'
import { shouldEnforceAppCheck } from '../shared/app-check-config.js'
import { getResponderCallableCorsOrigins } from '../shared/callable-config.js'
import { enforceRateLimit } from '../shared/enforce-rate-limit.js'
import { bantayogErrorToHttps, requireAuth } from '../shared/https-error.js'
import { readActiveAssignedDispatch } from './assigned-dispatch.js'
import { writeTeamEvent } from './team-event.js'

const schema = z
  .object({
    dispatchId: z.string().min(1).max(128),
    text: z.string().trim().min(1).max(500),
    /** When it was tapped. Without signal that can be long before it gets here. */
    saidAt: z.number().int().positive(),
    idempotencyKey: z.uuid(),
  })
  .strict()

type TeamSaysDeps = z.infer<typeof schema> & { actor: { uid: string }; now: Timestamp }

/**
 * A team tells the office what it sees: "The road is blocked". It goes on the
 * dispatch, the record every admin screen already watches, and in the history.
 */
export async function teamSaysCore(
  db: Firestore,
  { now, ...payload }: TeamSaysDeps,
): Promise<{ status: 'said' }> {
  const { dispatchId, text, saidAt, idempotencyKey, actor } = payload
  const at = Math.min(saidAt, now.toMillis())
  const { result } = await withIdempotency(
    db,
    { key: `teamSays:${actor.uid}:${idempotencyKey}`, payload, now: () => now.toMillis() },
    async () => {
      await enforceRateLimit(db, {
        key: `teamSays:${actor.uid}`,
        limit: 30,
        windowSeconds: 60,
        now,
      })
      return db.runTransaction(async (tx) => {
        const dispatch = await readActiveAssignedDispatch(db, tx, dispatchId, actor.uid)
        const { at: newest = 0 } = (dispatch as { says?: { at?: number } }).says ?? {}
        // Two that waited for signal can arrive in any order. The newest one counts.
        if (at >= newest) {
          tx.update(db.collection('dispatches').doc(dispatchId), { says: { text, at } })
        }
        writeTeamEvent(tx, db, {
          ...{ type: 'team_says', dispatchId, dispatch },
          ...{ actorUid: actor.uid, at, reason: text },
        })
        return { status: 'said' as const }
      })
    },
  )
  return result
}

export const teamSays = onCall(
  {
    region: 'asia-southeast1',
    enforceAppCheck: shouldEnforceAppCheck(),
    maxInstances: 10,
    timeoutSeconds: 10,
    cors: getResponderCallableCorsOrigins(),
  },
  async (request) => {
    const { uid, claims } = requireAuth(request, ['responder'])
    if (claims.accountStatus !== 'active') {
      throw new HttpsError('permission-denied', 'account is not active')
    }
    const parsed = schema.safeParse(request.data)
    if (!parsed.success) throw new HttpsError('invalid-argument', 'malformed payload')
    try {
      return await teamSaysCore(adminDb, { ...parsed.data, actor: { uid }, now: Timestamp.now() })
    } catch (err: unknown) {
      if (err instanceof BantayogError) throw bantayogErrorToHttps(err)
      throw err
    }
  },
)
