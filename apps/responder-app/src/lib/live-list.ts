import { useEffect, useState } from 'react'
import { onSnapshot, type Query } from 'firebase/firestore'
import { recall, remember } from './remember'

interface Kept<T> {
  items: T[]
  /** When the office last answered. */
  at: number
}

export interface LiveList<T> {
  items: T[]
  loading: boolean
  error: string | null
  /** From before, because there is no line now: when it was still true. */
  savedAt: number | null
  /** Never heard: "none" would be a guess. */
  isUnknown: boolean
  retry: () => void
}

/**
 * A list of the office that stays on the phone for when there is no signal. Without a line
 * an empty answer only means "not known", and must never be read as "there is none".
 * `toQuery` and `toItem` must be the same functions every time.
 */
export function useLiveList<T>(
  name: string,
  toQuery: () => Query,
  toItem: (id: string, data: Record<string, unknown>) => T,
): LiveList<T> {
  const [kept, setKept] = useState(() => recall(`list:${name}`) as Kept<T> | null)
  const [isLive, setIsLive] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [tries, setTries] = useState(0)

  useEffect(
    () =>
      onSnapshot(
        toQuery(),
        // To hear when the line is gone or back, also if the list stays the same.
        { includeMetadataChanges: true },
        ({ docs, metadata }) => {
          setLoading(false)
          setIsLive(!metadata.fromCache)
          if (metadata.fromCache) return
          const next = { items: docs.map((one) => toItem(one.id, one.data())), at: Date.now() }
          remember(`list:${name}`, next)
          setKept(next)
          setError(null)
        },
        (err) => {
          setError(err.message)
          setIsLive(false)
          setLoading(false)
        },
      ),
    [name, toQuery, toItem, tries],
  )

  return {
    ...{ items: kept?.items ?? [], loading, error },
    savedAt: !loading && !isLive && kept ? kept.at : null,
    isUnknown: !loading && !kept,
    retry: () => {
      setTries((n) => n + 1)
    },
  }
}
