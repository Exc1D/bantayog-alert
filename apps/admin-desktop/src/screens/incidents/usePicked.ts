import { useEffect, useState } from 'react'
import { safeToSuggest, type Choice } from '../../lib/incidents'
import { usePaused } from '../../ui/usePaused'

const SETTLE_MS = 1_500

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
  const kept = choices.find(
    ({ responder, before, offNeed }) => responder.uid === settled && !before && !offNeed,
  )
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
  const [paused, accept] = usePaused(picked.join())

  return {
    picked,
    pick: (uids) => {
      setTouched(uids)
      accept(uids.join())
    },
    paused,
  }
}
