import { useEffect, useState } from 'react'

/** Long enough to see that the button means something else now. */
const PAUSE_MS = 1_000

/**
 * True for a moment after `meaning` changed by itself, so that nobody presses a
 * button that just became another one. `accept` is for changes made by hand.
 */
export function usePaused(
  meaning: string,
  ms = PAUSE_MS,
): [paused: boolean, accept: (meaning: string) => void] {
  const [seen, setSeen] = useState(meaning)
  useEffect(() => {
    if (meaning === seen) return
    const timer = setTimeout(() => {
      setSeen(meaning)
    }, ms)
    return () => {
      clearTimeout(timer)
    }
  }, [meaning, seen, ms])
  return [meaning !== seen, setSeen]
}
