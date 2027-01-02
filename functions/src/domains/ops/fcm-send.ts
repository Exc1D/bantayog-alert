/**
 * fcm-send.ts
 *
 * FCM send helpers for sending push notifications to responder and citizen
 * devices. Uses Firebase Admin Messaging SDK with multicast send and retry.
 */

import { getMessaging, type BatchResponse, type MulticastMessage } from 'firebase-admin/messaging'
import { FieldValue } from 'firebase-admin/firestore'
import { logDimension } from '@bantayog/shared-validators'
import { adminDb } from '../../admin-init.js'
import { phonesOf, removePhones } from '../alerts/phones.js'
import type { Language } from '../alerts/topics.js'

const log = logDimension('fcmSend')

export interface FcmSendPayload {
  uid: string
  title: string
  body: string
  /** The same in Filipino. The phone shows it when its owner chose Filipino. */
  fil?: { title: string; body: string }
  data?: Record<string, string>
  collapseKey?: string
  /** Not with the sound of a call. */
  isCalm?: boolean
}

export interface FcmSendResult {
  warnings: string[]
}

/** After this the news is old, and the app shows what is true when it opens. */
const KEEP_TRYING_S = 4 * 60 * 60

/**
 * A responder is called out of sleep. Without this a phone that lies still may
 * hold a message back until someone picks it up, and then shows it silently.
 */
const WAKE_THE_PHONE = {
  // The app makes the loud channel "calls" on the phone.
  android: {
    priority: 'high',
    ttl: KEEP_TRYING_S * 1000,
    notification: { channelId: 'calls' },
  },
  webpush: { headers: { Urgency: 'high', TTL: String(KEEP_TRYING_S) } },
  apns: {
    headers: { 'apns-priority': '10' },
    payload: { aps: { sound: 'default', 'interruption-level': 'time-sensitive' } },
  },
  // eslint-disable-next-line @typescript-eslint/no-deprecated -- we store FCM registration tokens, not FIDs
} satisfies Partial<MulticastMessage>

const CALM = {
  android: { ttl: KEEP_TRYING_S * 1000 },
  webpush: { headers: { TTL: String(KEEP_TRYING_S) } },
  apns: { payload: { aps: { sound: 'default' } } },
  // eslint-disable-next-line @typescript-eslint/no-deprecated -- we store FCM registration tokens, not FIDs
} satisfies Partial<MulticastMessage>

const DEAD = ['messaging/invalid-registration-token', 'messaging/registration-token-not-registered']

/**
 * One phone can fail while the call itself succeeds: Firebase does not throw then.
 * Whatever failed, except an address that is dead for good, is tried once more.
 */
async function ringAll(
  tokens: string[],
  send: (to: string[]) => Promise<BatchResponse>,
): Promise<{ reached: number; invalidTokens: string[] }> {
  const invalidTokens: string[] = []
  let reached = 0
  const ringThem = async (to: string[]) => {
    const { responses } = await send(to).catch(() => send(to))
    const failed = to.filter((_, i) => responses[i]?.success !== true)
    reached += to.length - failed.length
    const dead = to.filter((_, i) => DEAD.includes(responses[i]?.error?.code ?? ''))
    invalidTokens.push(...dead)
    return failed.filter((token) => !dead.includes(token))
  }
  const again = await ringThem(tokens)
  if (again.length > 0) await ringThem(again)
  return { reached, invalidTokens }
}

/**
 * Send a push notification to all FCM tokens registered for a responder.
 *
 * - Returns `{ warnings: ['fcm_no_token'] }` if the responder has no tokens.
 * - Cleans up invalid tokens via arrayRemove after sending.
 * - Retries once on transport-level failures.
 * - Never throws; always returns a result object.
 */
export async function sendFcmToResponder(payload: FcmSendPayload): Promise<FcmSendResult> {
  const { uid, title, body, fil, data, isCalm = false } = payload
  const warnings: string[] = []

  // Step 1: Read the responder's FCM tokens.
  let tokens: string[] | undefined
  try {
    const responderSnap = await adminDb.collection('responders').doc(uid).get()
    if (!responderSnap.exists) {
      return { warnings: ['fcm_no_token'] }
    }
    tokens = responderSnap.data()?.fcmTokens as string[] | undefined
  } catch (err: unknown) {
    console.error('FCM responder token lookup failed:', err)
    return { warnings: ['fcm_network_error'] }
  }
  if (!tokens || tokens.length === 0) {
    return { warnings: ['fcm_no_token'] }
  }

  // Step 2: Send with one retry on transport failure.
  // eslint-disable-next-line @typescript-eslint/no-deprecated
  const msg: MulticastMessage = {
    // eslint-disable-next-line @typescript-eslint/no-deprecated -- we store FCM registration tokens, not FIDs
    tokens,
    notification: { title, body },
    ...(isCalm ? CALM : WAKE_THE_PHONE),
    ...((data ?? fil) && { data: { ...data, ...(fil && { fil: JSON.stringify(fil) }) } }),
  }
  // eslint-disable-next-line @typescript-eslint/no-deprecated
  const send = (to: string[]) => getMessaging().sendEachForMulticast({ ...msg, tokens: to })
  let reached: number
  let invalidTokens: string[]
  try {
    ;({ reached, invalidTokens } = await ringAll(tokens, send))
  } catch (err: unknown) {
    // Log full error server-side for debugging; keep warnings as stable codes
    console.error('FCM send failed after retry:', err)
    warnings.push('fcm_network_error')
    return { warnings }
  }

  // Step 4: Remove invalid tokens from the responder's document.
  if (invalidTokens.length > 0) {
    const ref = adminDb.collection('responders').doc(uid)
    try {
      await adminDb.runTransaction(async (tx) => {
        const snap = await tx.get(ref)
        if (!snap.exists) return
        const rawData = snap.data()
        const rawTokens: unknown[] = Array.isArray(rawData?.fcmTokens) ? rawData.fcmTokens : []
        const currentTokens = rawTokens.filter((t): t is string => typeof t === 'string')
        const invalidSet = new Set(invalidTokens)
        const remainingTokens = currentTokens.filter((t) => !invalidSet.has(t))
        if (
          remainingTokens.length < currentTokens.length ||
          rawTokens.length !== currentTokens.length
        ) {
          const tokensToRemove = invalidTokens.filter((t) => typeof t === 'string')
          tx.update(ref, {
            fcmTokens: FieldValue.arrayRemove(...tokensToRemove),
            hasFcmToken: remainingTokens.length > 0,
          })
        }
      })
    } catch (err) {
      log({
        severity: 'WARNING',
        code: 'fcm.cleanup.failed',
        message: err instanceof Error ? err.message : 'FCM token cleanup failed',
      })
    }
    warnings.push('fcm_one_token_invalid')
  }
  // "Sent" would be a lie: the office must know that no phone rang.
  if (reached === 0) {
    warnings.push(invalidTokens.length === tokens.length ? 'fcm_no_token' : 'fcm_network_error')
  }

  return { warnings }
}

export interface FcmCitizenSendPayload {
  reportId: string
  /** Each phone rings in the language that its owner reads the app in. */
  words: Record<Language, { title: string; body: string }>
  data?: Record<string, string>
}

/** Somebody waits for it, maybe with a phone that lies still. */
const NEWS_FOR_CITIZEN = {
  webpush: { headers: { Urgency: 'high', TTL: String(KEEP_TRYING_S) } },
  // eslint-disable-next-line @typescript-eslint/no-deprecated -- we store FCM registration tokens, not FIDs
} satisfies Partial<MulticastMessage>

async function phonesOfReporter(reportId: string): ReturnType<typeof phonesOf> {
  const known = await adminDb.collection('report_private').doc(reportId).get()
  const uid: unknown = known.data()?.reporterUid
  return typeof uid === 'string' && uid !== '' ? phonesOf(adminDb, uid) : []
}

/**
 * Rings every phone of the person who reported, with or without an account.
 *
 * - No warning when at least one of them was reached.
 * - Forgets phones that are gone for good.
 * - Never throws; a push failure must never fail the calling command.
 */
export async function sendFcmToCitizen(payload: FcmCitizenSendPayload): Promise<FcmSendResult> {
  const { reportId, words, data } = payload
  try {
    const phones = await phonesOfReporter(reportId)
    const languageOf = new Map(phones.map(({ token, language }) => [token, language]))
    const tokens = [...languageOf.keys()]
    if (tokens.length === 0) return { warnings: ['fcm_no_token'] }
    const { reached, invalidTokens } = await ringAll(tokens, (to) =>
      getMessaging().sendEach(
        to.map((token) => ({
          ...NEWS_FOR_CITIZEN,
          token,
          notification: words[languageOf.get(token) ?? 'en'],
          ...(data && { data }),
        })),
      ),
    )
    if (invalidTokens.length > 0) {
      await removePhones(adminDb, invalidTokens).catch((err: unknown) => {
        console.error('FCM citizen cleanup failed:', err)
      })
    }
    if (reached > 0) return { warnings: [] }
    return {
      warnings: [
        invalidTokens.length === tokens.length ? 'fcm_one_token_invalid' : 'fcm_send_failed',
      ],
    }
  } catch (err: unknown) {
    console.error('FCM citizen send failed:', err)
    return { warnings: ['fcm_network_error'] }
  }
}
