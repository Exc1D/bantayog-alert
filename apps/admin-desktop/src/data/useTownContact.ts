import { useEffect, useState } from 'react'
import { doc, getDoc } from 'firebase/firestore'
import { db } from '../app/firebase'

export interface TownContact {
  office: string
  /** Empty when none is saved. */
  hotline: string
}

const text = (value: unknown) => (typeof value === 'string' ? value : '')

/** The town's own hotline. Read once, and again when `round` changes. */
export function useTownContact(townId: string, round = 0): TownContact | undefined {
  const [contact, setContact] = useState<TownContact>()
  useEffect(() => {
    let current = true
    getDoc(doc(db, 'municipalities', townId)).then(
      (snapshot) => {
        const data = snapshot.data()
        if (current)
          setContact({ office: text(data?.mdrrmoLabel), hotline: text(data?.mdrrmoHotline) })
      },
      (err: unknown) => {
        console.error('[town contact]', err)
      },
    )
    return () => {
      current = false
    }
  }, [townId, round])
  return contact
}
