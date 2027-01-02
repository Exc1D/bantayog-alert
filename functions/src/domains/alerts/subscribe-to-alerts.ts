import { onCall, type CallableRequest, HttpsError } from 'firebase-functions/v2/https'
import { type Firestore, Timestamp } from 'firebase-admin/firestore'
import { getMessaging, type MessagingTopicManagementResponse } from 'firebase-admin/messaging'
import { z } from 'zod'
import { adminDb } from '../../admin-init.js'
import { shouldEnforceAppCheck } from '../shared/app-check-config.js'
import { enforceRateLimit } from '../shared/enforce-rate-limit.js'
import { readPhone, savePhone } from './phones.js'
import { isTown, topicOf, type Language } from './topics.js'

const phoneSchema = z.object({
  token: z.string().min(1).max(4096),
  /** The one town to ring for. Missing: all of them. */
  townId: z.string().refine(isTown, 'unknown town').optional(),
  language: z.enum(['en', 'fil']).default('en'),
})

interface PhoneDeps {
  token: string
  townId?: string | undefined
  language: Language
  actor: { uid: string; isGuest: boolean }
  now: Timestamp
}

/** Firebase answers "fine" and lists the phones that it refused. */
export function refuseIfNotDone(
  { failureCount, errors }: MessagingTopicManagementResponse,
  what: string,
): void {
  if (failureCount > 0) throw new Error(`${what}: ${errors[0]?.error.message ?? 'no reason given'}`)
}

/**
 * From now on this phone rings for warnings in its town, and for news about what this person
 * reported. Asked again when they move or read another language.
 */
export async function subscribeToAlertsCore(
  db: Firestore,
  { token, townId, language, actor, now }: PhoneDeps,
): Promise<{ success: true }> {
  await enforceRateLimit(db, {
    key: `subscribeToAlerts:${actor.uid}`,
    limit: 20,
    windowSeconds: 60,
    now,
  })
  const topic = topicOf(townId, language)
  const before = await readPhone(db, token)
  const messaging = getMessaging()
  // First this: the app says "This phone will ring" only when it really will.
  refuseIfNotDone(await messaging.subscribeToTopic([token], topic), 'The phone was not added')
  // In both it would ring twice. When it fails, the record still names the old one, so the
  // next try leaves it.
  if (before && before.topic !== topic) {
    refuseIfNotDone(
      await messaging.unsubscribeFromTopic([token], before.topic),
      'The phone still rings for the town before',
    )
  }
  await savePhone(db, { ...actor, token, topic, language, updatedAt: now.toMillis() }, before)
  return { success: true }
}

type Core = (db: Firestore, deps: PhoneDeps) => Promise<{ success: true }>

/** Both work on the phone that asks, for whoever is signed in on it. */
export const phoneCallable = (core: Core) =>
  onCall(
    { region: 'asia-southeast1', enforceAppCheck: shouldEnforceAppCheck(), maxInstances: 10 },
    async (request: CallableRequest<unknown>) => {
      if (!request.auth) throw new HttpsError('unauthenticated', 'Must be signed in')
      const parsed = phoneSchema.safeParse(request.data)
      if (!parsed.success) throw new HttpsError('invalid-argument', 'malformed payload')
      const { uid, token: claims } = request.auth
      try {
        return await core(adminDb, {
          ...parsed.data,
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
