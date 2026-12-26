import { useCallback, useEffect, useRef, useState } from 'react'
import { readFromPhone, saveToPhone } from '../lib/phone-store.js'
import { hasFirebaseConfig } from '../services/firebase.js'
import {
  parseSituationUpdate,
  subscribeSituationUpdates,
  type SituationUpdate,
} from '../services/situation-updates.js'

const SAVED_KEY = 'bantayog_feed_posts'

/** What this phone last loaded, so the feed is not blank without signal. */
function savedPosts(): SituationUpdate[] {
  const saved = readFromPhone(SAVED_KEY)
  if (!Array.isArray(saved)) return []
  return saved.flatMap((post: { id?: unknown } | null) => {
    const update = parseSituationUpdate(post?.id, post)
    return update ? [update] : []
  })
}

/** The latest posts of the whole province. Pick a town on the phone: another query costs reads. */
export function useSituationUpdates(): {
  updates: SituationUpdate[]
  loading: boolean
  error: unknown
  lastUpdatedAt: number | null
  retry: () => void
} {
  const firebaseConfigured = hasFirebaseConfig()
  const [updates, setUpdates] = useState(() => (navigator.onLine ? [] : savedPosts()))
  const [loading, setLoading] = useState(firebaseConfigured)
  const [error, setError] = useState<unknown>(null)
  const [lastUpdatedAt, setLastUpdatedAt] = useState<number | null>(null)
  const [retryToken, setRetryToken] = useState(0)
  const versionRef = useRef(0)

  const retry = useCallback(() => {
    setRetryToken((token) => token + 1)
  }, [])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setError(null)

    if (!firebaseConfigured) {
      setUpdates([])
      setLoading(false)
      setLastUpdatedAt(null)
      return undefined
    }

    setLoading(true)
    const currentVersion = ++versionRef.current
    const unsubscribe = subscribeSituationUpdates(
      (allUpdates) => {
        if (versionRef.current !== currentVersion) return
        setUpdates(allUpdates)
        saveToPhone(SAVED_KEY, allUpdates)
        setError(null)
        setLastUpdatedAt(Date.now())
        setLoading(false)
      },
      (err) => {
        if (versionRef.current !== currentVersion) return
        setError(err)
        setUpdates((shown) => (shown.length > 0 ? shown : savedPosts()))
        setLoading(false)
      },
    )
    return () => {
      unsubscribe()
    }
  }, [firebaseConfigured, retryToken])

  return { updates, loading, error, lastUpdatedAt, retry }
}
