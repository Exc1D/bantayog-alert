import { useEffect, useState } from 'react'
import { callables } from '../services/callables'
import type { Scope } from '../lib/scope'

// Shorter than AT_DESK_MS, so an open app never looks like an empty desk.
const EVERY_MS = 10 * 60_000

/**
 * Tells the server that someone is at this desk, and tells the province when
 * each town was last seen. Undefined until the answer is known, and while the
 * line is down: an old answer makes every office look empty.
 */
export function useOfficeSeen(
  level: Scope['level'],
  down: boolean,
): Record<string, number> | undefined {
  const [towns, setTowns] = useState<Record<string, number>>()
  useEffect(() => {
    if (level === 'agency' || down) return
    let last = 0
    let current = true
    const report = () => {
      if (document.hidden || Date.now() - last < EVERY_MS) return
      last = Date.now()
      callables.officeSeen({}).then(
        (answer) => {
          if (current) setTowns(answer.towns)
        },
        (err: unknown) => {
          // Nothing depends on it. The next try is a minute away.
          last = 0
          console.warn('[office seen]', err)
        },
      )
    }
    // After the incidents: they matter more than this in the first second.
    const first = setTimeout(report, 1_000)
    const timer = setInterval(report, 60_000)
    document.addEventListener('visibilitychange', report)
    return () => {
      current = false
      setTowns(undefined)
      clearTimeout(first)
      clearInterval(timer)
      document.removeEventListener('visibilitychange', report)
    }
  }, [level, down])
  return towns
}
