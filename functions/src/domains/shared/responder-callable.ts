import { onCall, HttpsError } from 'firebase-functions/v2/https'
import { Timestamp, type Firestore } from 'firebase-admin/firestore'
import type { z } from 'zod'
import { BantayogError } from '@bantayog/shared-validators'
import { adminDb } from '../../admin-init.js'
import { withIdempotency } from '../../idempotency/guard.js'
import { shouldEnforceAppCheck } from './app-check-config.js'
import { getResponderCallableCorsOrigins } from './callable-config.js'
import { enforceRateLimit } from './enforce-rate-limit.js'
import { bantayogErrorToHttps, requireAuth } from './https-error.js'

/** What every action of a responder gets on top of what their phone sent. */
export type ResponderDeps<T> = T & { actor: { uid: string }; now: Timestamp }

/** The admin who heard it on the radio, when the responder did not tap it themselves. */
export interface HeardByRadio {
  toldBy?: { uid: string; role: string }
}

/** In whose name it goes in the history. */
export const whoSaid = ({ actor, toldBy }: HeardByRadio & { actor: { uid: string } }) =>
  toldBy ?? { uid: actor.uid, role: 'responder' }

/** The checks these actions share: role, active account, payload. */
export function responderCallable<T, R>(options: {
  schema: z.ZodType<T>
  core: (db: Firestore, deps: ResponderDeps<T>) => Promise<R>
}) {
  return onCall(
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
      const parsed = options.schema.safeParse(request.data)
      if (!parsed.success) throw new HttpsError('invalid-argument', 'malformed payload')
      try {
        return await options.core(adminDb, {
          ...parsed.data,
          ...{ actor: { uid }, now: Timestamp.now() },
        })
      } catch (err: unknown) {
        if (err instanceof BantayogError) throw bantayogErrorToHttps(err)
        throw err
      }
    },
  )
}

/** Runs it at most once for each key the phone sends: without signal it is sent often. */
export async function onceForResponder<T extends { idempotencyKey: string }, R>(
  db: Firestore,
  name: string,
  deps: ResponderDeps<T>,
  action: () => Promise<R>,
): Promise<R> {
  const { now, ...payload } = deps
  const { uid } = deps.actor
  const { result } = await withIdempotency(
    db,
    { key: `${name}:${uid}:${deps.idempotencyKey}`, payload, now: () => now.toMillis() },
    async () => {
      await enforceRateLimit(db, { key: `${name}:${uid}`, limit: 30, windowSeconds: 60, now })
      return action()
    },
  )
  return result
}
