import { useEffect, useRef, useState } from 'react'
import { onSnapshot, type Query } from 'firebase/firestore'

const RETRY_MS = 5_000

interface Result<T> {
  key: string | null
  items: T[]
  /** The server itself has answered. */
  ready: boolean
  /** The server refused. It is asked again. */
  failed: boolean
  /** The line is gone, and this is what we knew before. */
  cached: boolean
}

/**
 * Listens to one query and tries again if the listener dies. `key` says which
 * query it is; a null key listens to nothing. The old answer stays on screen
 * while a retry runs, because an old list beats an empty one. Without a line
 * Firestore answers from an empty memory after ten seconds. That is no answer.
 */
export function useLiveQuery<T>(
  key: string | null,
  build: () => Query,
  parse: (id: string, data: Record<string, unknown>) => T,
): Omit<Result<T>, 'key'> {
  const [result, setResult] = useState<Result<T>>({
    key: null,
    items: [],
    ready: false,
    failed: false,
    cached: false,
  })
  const [attempt, setAttempt] = useState(0)
  const latest = useRef({ build, parse })
  useEffect(() => {
    latest.current = { build, parse }
  })

  useEffect(() => {
    if (key === null) return
    let retry: ReturnType<typeof setTimeout> | undefined
    let answered = false
    const stop = onSnapshot(
      latest.current.build(),
      { includeMetadataChanges: true },
      (snapshot) => {
        const cached = snapshot.metadata.fromCache
        if (cached && !answered) return
        answered = true
        const items = snapshot.docs.map((d) => latest.current.parse(d.id, d.data()))
        setResult({ key, items, ready: true, failed: false, cached })
      },
      (err) => {
        console.error(`[live] ${key}`, err)
        setResult((previous) => ({
          key,
          items: previous.key === key ? previous.items : [],
          ready: previous.key === key && previous.ready,
          failed: true,
          cached: false,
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

  if (key === null) return { items: [], ready: true, failed: false, cached: false }
  // Never show one query's answer under another query's name.
  return result.key === key ? result : { items: [], ready: false, failed: false, cached: false }
}
