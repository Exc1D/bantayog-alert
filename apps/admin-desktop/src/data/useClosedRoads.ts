import { useEffect, useMemo, useState } from 'react'
import { doc, onSnapshot } from 'firebase/firestore'
import { closedRoadsOf, type ClosedRoad } from '@bantayog/shared-validators'
import { db } from '../app/firebase'

const RETRY_MS = 5_000

/**
 * The closed roads of these towns, as everybody sees them now. Without a line the last
 * answer stays: a road that was closed is safer on the map than off it.
 */
export function useClosedRoads(townIds: string[]): ClosedRoad[] {
  const [byTown, setByTown] = useState<Record<string, ClosedRoad[]>>({})
  const [attempt, setAttempt] = useState(0)
  const key = [...new Set(townIds)].sort().join()
  useEffect(() => {
    let retry: ReturnType<typeof setTimeout> | undefined
    const stops = key
      .split(',')
      .filter(Boolean)
      .map((townId) =>
        onSnapshot(
          doc(db, 'municipalities', townId),
          (snapshot) => {
            setByTown((all) => ({ ...all, [townId]: closedRoadsOf(snapshot.data()) }))
          },
          (err) => {
            console.error('[live] closed roads of', townId, err)
            clearTimeout(retry)
            retry = setTimeout(() => {
              setAttempt((n) => n + 1)
            }, RETRY_MS)
          },
        ),
      )
    return () => {
      stops.forEach((stop) => {
        stop()
      })
      clearTimeout(retry)
    }
  }, [key, attempt])
  return useMemo(() => key.split(',').flatMap((townId) => byTown[townId] ?? []), [key, byTown])
}
