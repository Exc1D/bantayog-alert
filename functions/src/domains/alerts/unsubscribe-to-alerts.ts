import { HttpsError } from 'firebase-functions/v2/https'
import type { Firestore, Timestamp } from 'firebase-admin/firestore'
import { getMessaging } from 'firebase-admin/messaging'
import { enforceRateLimit } from '../shared/enforce-rate-limit.js'
import { readPhone, removePhones } from './phones.js'
import { phoneCallable, refuseIfNotDone } from './subscribe-to-alerts.js'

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
  const phone = await readPhone(db, token)
  if (!phone?.uids.includes(actor.uid)) {
    throw new HttpsError('permission-denied', 'Token does not belong to caller')
  }
  refuseIfNotDone(
    await getMessaging().unsubscribeFromTopic([token], phone.topic),
    'The phone still rings',
  )
  await removePhones(db, [token])
  return { success: true }
}

export const unsubscribeFromAlerts = phoneCallable(unsubscribeFromAlertsCore)
