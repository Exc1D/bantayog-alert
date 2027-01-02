import type { Firestore } from 'firebase-admin/firestore'

/**
 * `phones/{uid}`: the phones that ring for one person, with or without an account. Only the
 * server reads and writes it. An app can not save it in `users`: the rules do not allow that,
 * and somebody without an account has no such record.
 */
interface Phones {
  tokens: string[]
  isGuest: boolean
  updatedAt: number
}

const MOST_PHONES = 3
const phonesRef = (db: Firestore, uid: string) => db.collection('phones').doc(uid)

export async function phonesOf(db: Firestore, uid: string): Promise<string[]> {
  return ((await phonesRef(db, uid).get()).data() as Phones | undefined)?.tokens ?? []
}

export async function removePhones(db: Firestore, uid: string, gone: string[]): Promise<void> {
  await db.runTransaction(async (tx) => {
    const ref = phonesRef(db, uid)
    const phones = (await tx.get(ref)).data() as Phones | undefined
    if (!phones) return
    const tokens = phones.tokens.filter((token) => !gone.includes(token))
    if (tokens.length === 0) tx.delete(ref)
    else tx.update(ref, { tokens })
  })
}

/**
 * One phone, one person: news about a report must not ring for whoever uses it next. Only a
 * guest who then signs in is the same person, and still waits for news about what they sent.
 */
export async function addPhone(
  db: Firestore,
  { uid, isGuest, token, now }: { uid: string; isGuest: boolean; token: string; now: number },
): Promise<void> {
  const before = await db.collection('phones').where('tokens', 'array-contains', token).get()
  const others = before.docs.filter((doc) => doc.id !== uid && (isGuest || !doc.get('isGuest')))
  await Promise.all(others.map(({ id }) => removePhones(db, id, [token])))
  await db.runTransaction(async (tx) => {
    const ref = phonesRef(db, uid)
    const known = ((await tx.get(ref)).data() as Phones | undefined)?.tokens ?? []
    const tokens = [...known.filter((one) => one !== token), token].slice(-MOST_PHONES)
    tx.set(ref, { tokens, isGuest, updatedAt: now } satisfies Phones)
  })
}

export const forgetPhones = (db: Firestore, uid: string) => phonesRef(db, uid).delete()
