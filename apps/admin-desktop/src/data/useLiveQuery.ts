import { useEffect, useRef, useState } from 'react'
import { onSnapshot, type Query } from 'firebase/firestore'

const RETRY_MS = 5_000

interface Result<T> {
  key: string | null
  items: T[]
  ready: boolean
  failed: boolean
}

/**
 * Listens to one query and tries again if the listener dies. `key` says which
 * query it is; a null key listens to nothing. The old answer stays on screen
 * while a retry runs, because an old list beats an empty one.
 */
export function useLiveQuery<T>(
  key: string | null,
  build: () => Query,
  parse: (id: string, data: Record<string, unknown>) => T,
): { items: T[]; ready: boolean; failed: boolean } {
  const [result, setResult] = useState<Result<T>>({
    key: null,
    items: [],
    ready: false,
    failed: false,
  })
  const [attempt, setAttempt] = useState(0)
  const latest = useRef({ build, parse })
  useEffect(() => {
    latest.current = { build, parse }
  })

  useEffect(() => {
    if (key === null) return
    let retry: ReturnType<typeof setTimeout> | undefined
    const stop = onSnapshot(
      latest.current.build(),
      (snapshot) => {
        const items = snapshot.docs.map((d) => latest.current.parse(d.id, d.data()))
        setResult({ key, items, ready: true, failed: false })
      },
      (err) => {
        console.error(`[live] ${key}`, err)
        setResult((previous) => ({
          key,
          items: previous.key === key ? previous.items : [],
          ready: true,
          failed: true,
        }))
        retry = setTimeout(() => {
          setAttempt((n) => n + 1)
        }, RETRY_MS)
      },
    )
    return () => {
      stop()
      clearTimeout(retry)
    }
  }, [key, attempt])

  if (key === null) return { items: [], ready: true, failed: false }
  // Never show one query's answer under another query's name.
  return result.key === key ? result : { items: [], ready: false, failed: false }
}
