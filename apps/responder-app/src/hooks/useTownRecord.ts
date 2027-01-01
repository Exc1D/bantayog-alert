import { useEffect, useState } from 'react'
import { doc, onSnapshot } from 'firebase/firestore'
import { db } from '../app/firebase'
import { recall, remember } from '../lib/remember'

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
    return onSnapshot(
      doc(db, 'municipalities', townId),
      (snapshot) => {
        // Without a line "not there" only means "not known".
        if (snapshot.metadata.fromCache && !snapshot.exists()) return
        const record = read(snapshot.data() ?? {})
        remember(`${name}:${townId}`, record)
        setFound({ townId, record })
      },
      (err) => {
        console.error(`[${name}] cannot read what the town tells people`, err)
      },
    )
  }, [name, townId, read])
  if (!townId) return null
  return found?.townId === townId ? found.record : (recall(`${name}:${townId}`) as T | null)
}
