import { useEffect, useState } from 'react'
import { safeToSuggest, type Choice } from '../../lib/incidents'

const SETTLE_MS = 1_500
/** Long enough to see that the button names someone else now. */
const PAUSE_MS = 1_000

interface Picked {
  picked: string[]
  pick: (uids: string[]) => void
  /** Who is ticked has just changed by itself. Nobody may be sent in this moment. */
  paused: boolean
}

/**
 * What is ticked, starting from the first choice when it is safe, and never
 * holding someone who left. `located` tells whether the distances are in: until
 * then the first choice may be the farthest person. `unsent` are the people an
 * earlier try did not reach.
 */
export function usePicked(choices: Choice[], located: boolean, unsent?: string[]): Picked {
  const [touched, setTouched] = useState(unsent)
  const [settled, setSettled] = useState<string>()
  const here = (uid: string) => choices.some(({ responder }) => responder.uid === uid)
  const kept = choices.find(({ responder, before }) => responder.uid === settled && !before)
  const start = kept ? settled : safeToSuggest(choices)

  // From here on the tick stays on the same person, whoever is nearer later.
  useEffect(() => {
    if (!located) return
    const timer = setTimeout(() => {
      setSettled(start)
    }, SETTLE_MS)
    return () => {
      clearTimeout(timer)
    }
  }, [start, located])

  const picked = (touched ?? (start ? [start] : [])).filter(here)
  const now = picked.join()
  const [seen, setSeen] = useState(now)
  useEffect(() => {
    if (now === seen) return
    const timer = setTimeout(() => {
      setSeen(now)
    }, PAUSE_MS)
    return () => {
      clearTimeout(timer)
    }
  }, [now, seen])

  return {
    picked,
    pick: (uids) => {
      setTouched(uids)
      setSeen(uids.join())
    },
    paused: now !== seen,
  }
}
