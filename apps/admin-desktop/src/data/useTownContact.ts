import { useEffect, useState } from 'react'
import { doc, onSnapshot } from 'firebase/firestore'
import { db } from '../app/firebase'

const RETRY_MS = 5_000

export interface TownContact {
  office: string
  /** Empty when none is saved. */
  hotline: string
}

const text = (value: unknown) => (typeof value === 'string' ? value : '')

/**
 * The town's own hotline, as citizens see it now. Undefined until the server has
 * answered, which is not the same as "none saved".
 */
export function useTownContact(townId: string): TownContact | undefined {
  const [known, setKnown] = useState<{ townId: string; contact: TownContact }>()
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let retry: ReturnType<typeof setTimeout> | undefined
    const stop = onSnapshot(
      doc(db, 'municipalities', townId),
      { includeMetadataChanges: true },
      (snapshot) => {
        // Memory is no answer. Without a line, the last answer stays.
        if (snapshot.metadata.fromCache) return
        const data = snapshot.data()
        const contact = { office: text(data?.mdrrmoLabel), hotline: text(data?.mdrrmoHotline) }
        setKnown({ townId, contact })
      },
      (err) => {
        console.error(`[live] hotline of ${townId}`, err)
        retry = setTimeout(() => {
          setAttempt((n) => n + 1)
        }, RETRY_MS)
      },
    )
    return () => {
      stop()
      clearTimeout(retry)
    }
  }, [townId, attempt])
  return known?.townId === townId ? known.contact : undefined
}
