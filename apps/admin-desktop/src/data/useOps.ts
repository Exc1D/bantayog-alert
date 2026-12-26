import { useCallback, useEffect, useRef, useState } from 'react'
import { doc, getDoc } from 'firebase/firestore'
import { db } from '../app/firebase'

type Fields = Record<string, unknown>

const RETRY_MS = 5_000

/**
 * The office's record of each report: who is at risk, and whether the pin is
 * right. Listening to it would cost a read for every change of status, so it is
 * read once, and once more whenever someone sets the place or joins reports.
 */
export function useOps(
  reports: { id: string; data: Fields }[],
): (id: string) => Fields | undefined {
  const [ops, setOps] = useState<Map<string, Fields>>(() => new Map())
  const [retries, setRetries] = useState(0)
  const asked = useRef(new Set<string>())
  const wanted = reports
    .map(({ id, data }) => `${id} ${String(Number(data.opsChangedAt ?? 0))}`)
    .join(',')
  useEffect(() => {
    for (const one of wanted.split(',')) {
      const [id] = one.split(' ')
      if (!id || asked.current.has(one)) continue
      asked.current.add(one)
      getDoc(doc(db, 'report_ops', id))
        .then((snapshot) => {
          setOps((previous) => new Map(previous).set(id, snapshot.data() ?? {}))
        })
        .catch((err: unknown) => {
          asked.current.delete(one)
          console.error('[live] report_ops', err)
          // Without it nobody sees that people are trapped, so it is never given up.
          setTimeout(() => {
            setRetries((count) => count + 1)
          }, RETRY_MS)
        })
    }
  }, [wanted, retries])
  return useCallback((id: string) => ops.get(id), [ops])
}
