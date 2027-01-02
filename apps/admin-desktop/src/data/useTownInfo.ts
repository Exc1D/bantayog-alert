import { useEffect, useState } from 'react'
import { doc, onSnapshot } from 'firebase/firestore'
import {
  closedRoadsOf,
  sheltersOf,
  townNumbersOf,
  type ClosedRoad,
  type Shelter,
  type TownNumber,
} from '@bantayog/shared-validators'
import { db } from '../app/firebase'

const RETRY_MS = 5_000

export interface TownContact {
  office: string
  /** Empty when none is saved. */
  hotline: string
}

/** Everything a town's office tells people on its own record. */
export interface TownInfo extends TownContact {
  /** Where people can go. */
  shelters: Shelter[]
  /** Whom else they can call. */
  numbers: TownNumber[]
  /** Where nobody should drive. */
  roads: ClosedRoad[]
}

const text = (value: unknown) => (typeof value === 'string' ? value : '')

/**
 * What the town tells people, as they see it now. Undefined until the server has
 * answered, which is not the same as "none saved".
 */
export function useTownInfo(townId: string): TownInfo | undefined {
  const [known, setKnown] = useState<{ townId: string; info: TownInfo }>()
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
        setKnown({
          townId,
          info: {
            ...{ office: text(data?.mdrrmoLabel), hotline: text(data?.mdrrmoHotline) },
            ...{ shelters: sheltersOf(data), numbers: townNumbersOf(data) },
            roads: closedRoadsOf(data),
          },
        })
      },
      (err) => {
        console.error('[live] what people see of', townId, err)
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
  return known?.townId === townId ? known.info : undefined
}
