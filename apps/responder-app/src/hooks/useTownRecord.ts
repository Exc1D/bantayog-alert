import { useEffect, useMemo, useState } from 'react'
import { doc, onSnapshot } from 'firebase/firestore'
import { db } from '../app/firebase'
import { recall, remember } from '../lib/remember'

const keyOf = (name: string, townId: string) => `${name}:${townId}`

function watchTown<T>(
  name: string,
  townId: string,
  read: (data: Record<string, unknown>) => T,
  onRecord: (record: T) => void,
): () => void {
  return onSnapshot(
    doc(db, 'municipalities', townId),
    (snapshot) => {
      // Without a line "not there" only means "not known".
      if (snapshot.metadata.fromCache && !snapshot.exists()) return
      const record = read(snapshot.data() ?? {})
      remember(keyOf(name, townId), record)
      onRecord(record)
    },
    (err) => {
      console.error(`[${name}] cannot read what the town tells people`, err)
    },
  )
}

/**
 * Something that the office of a town tells everybody. Kept on the phone for when there is
 * no signal. Null while nothing was ever loaded. `read` must be the same function every time.
 */
export function useTownRecord<T>(
  name: string,
  townId: string | undefined,
  read: (data: Record<string, unknown>) => T,
): T | null {
  const [found, setFound] = useState<{ townId: string; record: T } | null>(null)
  useEffect(() => {
    if (!townId) return
    return watchTown(name, townId, read, (record) => {
      setFound({ townId, record })
    })
  }, [name, townId, read])
  if (!townId) return null
  return found?.townId === townId ? found.record : (recall(keyOf(name, townId)) as T | null)
}

/** The same from several towns: a way to a job goes through more than one. Comma between them. */
export function useTownRecords<T>(
  name: string,
  townIds: string,
  read: (data: Record<string, unknown>) => T,
): { townId: string; record: T }[] {
  const [found, setFound] = useState<Partial<Record<string, T>>>({})
  const ids = useMemo(() => townIds.split(',').filter(Boolean), [townIds])
  useEffect(() => {
    const stops = ids.map((id) =>
      watchTown(name, id, read, (record) => {
        setFound((known) => ({ ...known, [id]: record }))
      }),
    )
    return () => {
      stops.forEach((stop) => {
        stop()
      })
    }
  }, [name, ids, read])
  return useMemo(
    () =>
      ids.flatMap((townId) => {
        const record = found[townId] ?? (recall(keyOf(name, townId)) as T | null)
        return record === null ? [] : [{ townId, record }]
      }),
    [name, ids, found],
  )
}
