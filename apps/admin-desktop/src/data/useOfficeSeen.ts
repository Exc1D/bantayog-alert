import { useCallback, useEffect, useRef, useState } from 'react'
import type { ShiftNote } from '@bantayog/shared-validators'
import { callables } from '../services/callables'

// Shorter than AT_DESK_MS, so an open app never looks like an empty desk.
const EVERY_MS = 10 * 60_000

export interface OfficesSeen {
  /** Only the province gets these. */
  towns: Record<string, number>
  /** Only those who ask agencies for help get these. */
  agencies: Record<string, number>
}

/**
 * Tells the server that someone is at this desk, and hears when the others were
 * last seen. Undefined until the answer is known, and while the line is down: an
 * old answer makes every office look empty. What the last shift of this office left
 * comes with the same answer, and stays.
 */
export function useOfficeSeen(down: boolean) {
  const [seen, setSeen] = useState<OfficesSeen>()
  const [notes, keepNotes] = useState<ShiftNote[]>([])
  // An answer from before somebody left or read a note must not undo it.
  const changes = useRef(0)
  const setNotes = useCallback((next: ShiftNote[]) => {
    changes.current += 1
    keepNotes(next)
  }, [])
  useEffect(() => {
    if (down) return
    let last = 0
    let current = true
    const report = () => {
      if (document.hidden || Date.now() - last < EVERY_MS) return
      last = Date.now()
      const asked = changes.current
      callables.officeSeen({}).then(
        (answer) => {
          if (!current) return
          setSeen(answer)
          if (answer.notes && changes.current === asked) keepNotes(answer.notes)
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
      setSeen(undefined)
      clearTimeout(first)
      clearInterval(timer)
      document.removeEventListener('visibilitychange', report)
    }
  }, [down])
  return { seen, notes, setNotes }
}
