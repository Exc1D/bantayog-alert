import { onCall, type CallableRequest, HttpsError } from 'firebase-functions/v2/https'
import { type Firestore, Timestamp } from 'firebase-admin/firestore'
import { getMessaging } from 'firebase-admin/messaging'
import { z } from 'zod'
import { adminDb } from '../../admin-init.js'
import { shouldEnforceAppCheck } from '../shared/app-check-config.js'
import { enforceRateLimit } from '../shared/enforce-rate-limit.js'
import { addPhone } from './phones.js'

const tokenSchema = z.object({
  token: z.string().min(1).max(4096),
})

interface SubscribeToAlertsCoreDeps {
  token: string
  actor: { uid: string; isGuest: boolean }
  now: Timestamp
}

/** From now on this phone rings for warnings, and for news about what this person reported. */
export async function subscribeToAlertsCore(
  db: Firestore,
  { token, actor, now }: SubscribeToAlertsCoreDeps,
): Promise<{ success: true }> {
  await enforceRateLimit(db, {
    key: `subscribeToAlerts:${actor.uid}`,
    limit: 20,
    windowSeconds: 60,
    now,
  })
  // First this: the app says "This phone will ring" only when it really will.
  const { failureCount, errors } = await getMessaging().subscribeToTopic([token], 'alerts')
  if (failureCount > 0) {
    throw new Error(`The phone was not added: ${errors[0]?.error.message ?? 'no reason given'}`)
  }
  await addPhone(db, { ...actor, token, now: now.toMillis() })
  return { success: true }
}

type Core = (db: Firestore, deps: SubscribeToAlertsCoreDeps) => Promise<{ success: true }>

/** Both work on the phone that asks, for whoever is signed in on it. */
export const phoneCallable = (core: Core) =>
  onCall(
    { region: 'asia-southeast1', enforceAppCheck: shouldEnforceAppCheck(), maxInstances: 10 },
    async (request: CallableRequest<unknown>) => {
      if (!request.auth) throw new HttpsError('unauthenticated', 'Must be signed in')
      const parsed = tokenSchema.safeParse(request.data)
      if (!parsed.success) throw new HttpsError('invalid-argument', 'malformed payload')
      const { uid, token: claims } = request.auth
      try {
        return await core(adminDb, {
          token: parsed.data.token,
          actor: { uid, isGuest: claims.firebase.sign_in_provider === 'anonymous' },
          now: Timestamp.now(),
        })
      } catch (error: unknown) {
        if (error instanceof HttpsError) throw error
        console.error('[phones] could not change whether this phone rings', error)
        throw new HttpsError('internal', 'Could not change whether this phone rings')
      }
    },
  )

export const subscribeToAlerts = phoneCallable(subscribeToAlertsCore)
