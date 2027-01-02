import { HttpsError } from 'firebase-functions/v2/https'
import type { Firestore, Timestamp } from 'firebase-admin/firestore'
import { getMessaging } from 'firebase-admin/messaging'
import { enforceRateLimit } from '../shared/enforce-rate-limit.js'
import { phonesOf, removePhones } from './phones.js'
import { phoneCallable } from './subscribe-to-alerts.js'

interface UnsubscribeFromAlertsDeps {
  token: string
  actor: { uid: string }
  now: Timestamp
}

export async function unsubscribeFromAlertsCore(
  db: Firestore,
  { token, actor, now }: UnsubscribeFromAlertsDeps,
): Promise<{ success: true }> {
  await enforceRateLimit(db, {
    key: `unsubscribeFromAlerts:${actor.uid}`,
    limit: 20,
    windowSeconds: 60,
    now,
  })
  if (!(await phonesOf(db, actor.uid)).includes(token)) {
    throw new HttpsError('permission-denied', 'Token does not belong to caller')
  }
  const { failureCount, errors } = await getMessaging().unsubscribeFromTopic([token], 'alerts')
  if (failureCount > 0) {
    throw new Error(`The phone still rings: ${errors[0]?.error.message ?? 'no reason given'}`)
  }
  await removePhones(db, actor.uid, [token])
  return { success: true }
}

export const unsubscribeFromAlerts = phoneCallable(unsubscribeFromAlertsCore)
