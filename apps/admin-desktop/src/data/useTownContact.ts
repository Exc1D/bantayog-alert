import { doc, getDoc } from 'firebase/firestore'
import { db } from '../app/firebase'
import { useRead, type Read } from './useRead'

export interface TownContact {
  office: string
  /** Empty when none is saved. */
  hotline: string
}

const text = (value: unknown) => (typeof value === 'string' ? value : '')

/** The town's own hotline. Read once, and again when `round` changes. */
export function useTownContact(townId: string, round = 0): Read<TownContact> {
  return useRead(`municipalities/${townId} ${String(round)}`, async () => {
    const data = (await getDoc(doc(db, 'municipalities', townId))).data()
    return { office: text(data?.mdrrmoLabel), hotline: text(data?.mdrrmoHotline) }
  })
}
