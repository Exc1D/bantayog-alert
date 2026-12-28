import { useCallback, useEffect, useRef, useState } from 'react'
import { disableNetwork, enableNetwork } from 'firebase/firestore'
import { db, FIRESTORE_URL } from '../app/firebase'
import type { Line } from '../lib/line'

const EVERY_MS = 30_000
const RETRY_MS = 5_000
const TIMEOUT_MS = 10_000
const MISSES = 2
/** A gap this long means that the computer slept, and its listeners may be dead. */
const SLEPT_MS = 2 * 60_000
const DIP_MS = 3_000

/** Any answer will do, also "not found". It reads nothing, so it costs nothing. */
async function isServerThere(): Promise<boolean> {
  const giveUp = new Promise<false>((resolve) => {
    setTimeout(() => {
      resolve(false)
    }, TIMEOUT_MS)
  })
  const answer = fetch(FIRESTORE_URL, {
    mode: 'no-cors',
    cache: 'no-store',
    credentials: 'omit',
  }).then(
    () => true,
    () => false,
  )
  return Promise.race([answer, giveUp])
}

/** Drops every listener's connection and makes a new one. Only what changed is read again. */
export async function reconnect(): Promise<void> {
  try {
    await disableNetwork(db)
  } finally {
    await enableNetwork(db)
  }
}

/**
 * Tells whether what is on screen is still true. A browser says "online" as long
 * as the router has power, so the server itself is asked. `cached` says that
 * Firestore answers from memory. Before the first loading is done (`active`)
 * nothing is asked: starting again would only make a slow line slower.
 */
export function useLine({
  cached,
  active,
}: {
  cached: boolean
  active: boolean
}): Line & { check: () => void } {
  const [state, setState] = useState(() => ({ heardAt: Date.now(), lost: false }))
  const [online, setOnline] = useState(() => navigator.onLine)
  const isCached = useRef(cached)
  const ask = useRef<() => void>(() => undefined)
  const check = useCallback(() => {
    ask.current()
  }, [])

  useEffect(() => {
    if (!active) return
    let stopped = false
    let timer: ReturnType<typeof setTimeout> | undefined
    let asking = false
    let askAgain = false
    let misses = 0
    let answeredAt = Date.now()

    const heard = async (at: number) => {
      const wasGone = misses >= MISSES || at - answeredAt > SLEPT_MS
      misses = 0
      answeredAt = at
      if (wasGone) await reconnect()
      else if (!isCached.current) setState({ heardAt: at, lost: false })
      return wasGone || isCached.current ? RETRY_MS : EVERY_MS
    }
    const missed = () => {
      misses += 1
      if (misses >= MISSES) setState((before) => ({ ...before, lost: true }))
      return RETRY_MS
    }
    const run = async () => {
      if (asking) {
        askAgain = true
        return
      }
      asking = true
      clearTimeout(timer)
      const at = Date.now()
      const next = (await isServerThere()) ? await heard(at) : missed()
      asking = false
      // `stopped` changes while the server is asked.
      if (stopped) return
      timer = setTimeout(() => void run(), askAgain ? 0 : next)
      askAgain = false
    }
    const onChange = () => {
      setOnline(navigator.onLine)
      if (!navigator.onLine) misses = MISSES
      void run()
    }
    ask.current = () => void run()
    void run()
    window.addEventListener('online', onChange)
    window.addEventListener('offline', onChange)
    return () => {
      stopped = true
      clearTimeout(timer)
      ask.current = () => undefined
      window.removeEventListener('online', onChange)
      window.removeEventListener('offline', onChange)
    }
  }, [active])

  const [dipped, setDipped] = useState(false)
  useEffect(() => {
    isCached.current = cached
    if (!cached) {
      check()
      return
    }
    const timer = setTimeout(() => {
      setDipped(true)
    }, DIP_MS)
    return () => {
      clearTimeout(timer)
      setDipped(false)
    }
  }, [cached, check])

  return { heardAt: state.heardAt, down: !online || state.lost || dipped, check }
}
