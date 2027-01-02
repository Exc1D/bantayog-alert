import type { Firestore } from 'firebase-admin/firestore'
import { isEmergencyWarning } from '@bantayog/shared-validators'
import { sendFcmToResponder } from '../ops/fcm-send.js'
import type { Language } from './topics.js'

interface Warning {
  townIds: string[]
  hazardType: string
  alertId: string
  /** Good news: everybody who was woken hears it, but nobody is woken for it. */
  isOver: boolean
  words: (language: Language) => { title: string; body: string }
}

/** Phones that are rung side by side. */
const AT_ONCE = 25

/**
 * An emergency is for everyone, also at night and on a job: the water rises for them too.
 * "No classes" is only for whoever is ready. At a scene every alert takes their eyes away.
 */
const isMeant = (responder: Record<string, unknown>, isEmergency: boolean) =>
  responder.accountStatus === 'active' &&
  (isEmergency || responder.availabilityStatus === 'available')

/** They may not have the citizen app. Best effort: it is in their own app already. */
export async function tellResponders(
  db: Firestore,
  { townIds, hazardType, alertId, isOver, words }: Warning,
): Promise<void> {
  try {
    const isEmergency = isEmergencyWarning(hazardType)
    const isLoud = isEmergency && !isOver
    const all = db.collection('responders')
    const { docs } = await (
      townIds.length > 0 ? all.where('municipalityId', 'in', townIds) : all
    ).get()
    const uids = docs.filter((doc) => isMeant(doc.data(), isEmergency)).map(({ id }) => id)
    const alert = {
      ...{ ...words('en'), fil: words('fil'), isCalm: !isLoud },
      data: { kind: isLoud ? 'warning' : 'notice', alertId },
    }
    for (let from = 0; from < uids.length; from += AT_ONCE) {
      const some = uids.slice(from, from + AT_ONCE)
      await Promise.all(some.map((uid) => sendFcmToResponder({ uid, ...alert })))
    }
  } catch (err: unknown) {
    console.error('[warnings] could not tell the responders', err)
  }
}
