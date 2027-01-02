import type { Firestore } from 'firebase-admin/firestore'
import { getMessaging } from 'firebase-admin/messaging'
import { tellResponders } from './tell-responders.js'
import { conditionsOf, topicsFor, type Language } from './topics.js'

const DAY_S = 24 * 60 * 60
/**
 * How long a phone without signal still gets it. An old warning that rings after it is over
 * frightens people, and one that is given up too early warns nobody.
 */
export const keepTryingFor = (until: unknown, now: number): number =>
  typeof until === 'number' && Number.isFinite(until)
    ? Math.min(Math.max(Math.round((until - now) / 1000), 60), DAY_S)
    : DAY_S / 2

interface Warning {
  townIds: string[]
  words: (language: Language) => { title: string; body: string }
  data: { alertId: string; hazardType: string }
  until?: unknown
  isOver?: boolean
}

/** What the office has to know after it sent a warning. */
export interface Rung {
  /** False: it is in the app, but not every phone rang. */
  rang: boolean
  /** How many phones ring for these towns. Missing: not known. */
  phones?: number
}

async function countPhones(db: Firestore, topics: string[]): Promise<number | undefined> {
  try {
    const phones = db.collection('phones').where('topic', 'in', topics)
    return (await phones.count().get()).data().count
  } catch (err: unknown) {
    console.error('The phones were not counted:', err)
    return undefined
  }
}

/** In the language of each phone, and only in the towns it is for. */
export async function ring(
  db: Firestore,
  { townIds, words, data, until, isOver = false }: Warning,
): Promise<Rung> {
  const groups = topicsFor(townIds)
  const phones = await countPhones(
    db,
    groups.flatMap(({ topics }) => topics),
  )
  const known = phones === undefined ? {} : { phones }
  if (process.env.FUNCTIONS_EMULATOR === 'true') return { rang: true, ...known }
  const headers = { Urgency: 'high', TTL: String(keepTryingFor(until, Date.now())) }
  const toResponders = tellResponders(db, { townIds, words, isOver, ...data })
  const sent = await Promise.allSettled(
    groups.flatMap(({ language, topics }) =>
      conditionsOf(topics).map((condition) =>
        getMessaging().send({
          ...{ condition, notification: words(language), data },
          webpush: { headers },
        }),
      ),
    ),
  )
  await toResponders
  const failed = sent.filter((one) => one.status === 'rejected')
  failed.forEach(({ reason }) => {
    console.error('FCM push failed:', reason)
  })
  return { rang: failed.length === 0, ...known }
}
