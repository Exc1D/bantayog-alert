import { createHash } from 'node:crypto'
import type { Firestore, Query } from 'firebase-admin/firestore'
import type { Language } from './topics.js'

/**
 * `phones/{id}`: one phone that rings. Only the server reads and writes it. An app can not save
 * it in `users`: the rules do not allow that, and somebody without an account has no record there.
 */
export interface Phone {
  token: string
  /** Who it rings for when there is news. Two only when a guest then signed in on it. */
  uids: string[]
  isGuest: boolean
  /** Which warnings ring. It holds the town and the language. */
  topic: string
  language: Language
  updatedAt: number
}

/** More than anybody has. It keeps one person from making us ring a thousand addresses. */
const MOST_PHONES = 5

/** An address can hold a slash, and then it is no name for a record. */
const phoneRef = (db: Firestore, token: string) =>
  db.collection('phones').doc(createHash('sha256').update(token).digest('hex'))
const ofPerson = (db: Firestore, uid: string): Query =>
  db.collection('phones').where('uids', 'array-contains', uid)

export async function phonesOf(
  db: Firestore,
  uid: string,
): Promise<Pick<Phone, 'token' | 'language'>[]> {
  const mine = (await ofPerson(db, uid).get()).docs.map((doc) => doc.data() as Phone)
  return mine
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, MOST_PHONES)
    .map(({ token, language }) => ({ token, language }))
}

export const readPhone = async (db: Firestore, token: string): Promise<Phone | undefined> =>
  (await phoneRef(db, token).get()).data() as Phone | undefined

export async function removePhones(db: Firestore, gone: string[]): Promise<void> {
  await Promise.all(gone.map((token) => phoneRef(db, token).delete()))
}

/**
 * One phone, one person: news about a report must not ring for whoever uses it next. Only a
 * guest who then signs in is the same person, and still waits for news about what they sent.
 */
export async function savePhone(
  db: Firestore,
  { uid, ...phone }: Omit<Phone, 'uids'> & { uid: string },
  before: Phone | undefined,
): Promise<void> {
  const isSamePerson = before?.uids.includes(uid) ?? false
  const isGuestNoMore = before?.isGuest === true && !phone.isGuest
  const earlier = before && (isSamePerson || isGuestNoMore) ? before.uids : []
  const uids = [...new Set([...earlier, uid])]
  await phoneRef(db, phone.token).set({ ...phone, uids } satisfies Phone)
}

export async function forgetPhones(db: Firestore, uid: string): Promise<void> {
  const mine = await ofPerson(db, uid).get()
  await Promise.all(mine.docs.map((doc) => doc.ref.delete()))
}
