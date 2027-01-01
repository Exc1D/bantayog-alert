import { onCall, HttpsError, type CallableRequest } from 'firebase-functions/v2/https'
import { Timestamp, type Firestore } from 'firebase-admin/firestore'
import type { z } from 'zod'
import { BantayogError } from '@bantayog/shared-validators'
import { adminDb } from '../../admin-init.js'
import { withIdempotency } from '../../idempotency/guard.js'
import { toAdminClaims, type AdminClaims } from '../dispatches/dispatch-scope.js'
import { getAdminCallableCorsOrigins } from './callable-config.js'
import { enforceRateLimit } from './enforce-rate-limit.js'
import { bantayogErrorToHttps, requireAuth } from './https-error.js'
import { shouldEnforceAppCheck } from './app-check-config.js'

export interface AdminActor {
  uid: string
  claims: AdminClaims
}

/** What every admin action gets on top of what the admin sent. */
export type AdminDeps<T> = T & { actor: AdminActor; now: Timestamp }

/** The checks every admin action shares: role, active account, payload, rate limit. */
export function adminCallable<T, R>(options: {
  name: string
  roles: readonly string[]
  schema: z.ZodType<T>
  core: (db: Firestore, deps: AdminDeps<T>) => Promise<R>
}) {
  return onCall(
    {
      region: 'asia-southeast1',
      enforceAppCheck: shouldEnforceAppCheck(),
      maxInstances: 10,
      cors: getAdminCallableCorsOrigins(),
    },
    async (request: CallableRequest<unknown>) => {
      const { uid, claims } = requireAuth(request, options.roles)
      const parsed = options.schema.safeParse(request.data)
      if (!parsed.success) throw new HttpsError('invalid-argument', 'malformed payload')
      const account = await adminDb.collection('active_accounts').doc(uid).get()
      // The token of a paused admin stays good for up to an hour. This record does not.
      if (account.data()?.accountStatus !== 'active') {
        throw new HttpsError('permission-denied', 'account not active')
      }
      const now = Timestamp.now()
      try {
        await enforceRateLimit(adminDb, {
          key: `${options.name}:${uid}`,
          limit: 30,
          windowSeconds: 60,
          now,
        })
        return await options.core(adminDb, {
          ...parsed.data,
          actor: { uid, claims: toAdminClaims(claims) },
          now,
        })
      } catch (err: unknown) {
        if (err instanceof BantayogError) throw bantayogErrorToHttps(err)
        throw err
      }
    },
  )
}

/** Runs an admin action at most once for each key the admin app sends. */
export async function onceForAdmin<T extends { idempotencyKey: string }, R>(
  db: Firestore,
  name: string,
  deps: AdminDeps<T>,
  action: () => Promise<R>,
): Promise<R> {
  const { now, ...payload } = deps
  const { result } = await withIdempotency(
    db,
    {
      key: `${name}:${deps.actor.uid}:${deps.idempotencyKey}`,
      payload,
      now: () => now.toMillis(),
    },
    action,
  )
  return result
}
