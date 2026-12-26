import { useEffect, useState } from 'react'
import { callables } from '../services/callables'
import type { Scope } from '../lib/scope'

const EVERY_MS = 10 * 60_000

/** A town whose office reported in this recently has someone at the desk. */
export const AT_DESK_MS = EVERY_MS + 2 * 60_000

/**
 * Tells the server that someone is at this desk, and tells the province when
 * each town was last seen. Undefined until the answer is known.
 */
export function useOfficeSeen(level: Scope['level']): Record<string, number> | undefined {
  const [towns, setTowns] = useState<Record<string, number>>()
  useEffect(() => {
    if (level === 'agency') return
    let last = 0
    const report = () => {
      if (document.hidden || Date.now() - last < EVERY_MS) return
      last = Date.now()
      callables.officeSeen({}).then(
        (answer) => {
          setTowns(answer.towns)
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
      clearTimeout(first)
      clearInterval(timer)
      document.removeEventListener('visibilitychange', report)
    }
  }, [level])
  return towns
}
