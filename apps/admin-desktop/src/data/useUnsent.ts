import { useState } from 'react'

interface Unsent {
  words: string
  needsAnswer: boolean
}

const EMPTY: Unsent = { words: '', needsAnswer: true }
const storeOf = (reportId: string) => `talk:${reportId}`

function read(reportId: string): Unsent {
  try {
    const saved = JSON.parse(sessionStorage.getItem(storeOf(reportId)) ?? 'null') as Unsent | null
    return saved ?? EMPTY
  } catch (err) {
    console.warn('[talk] could not read what was written', err)
    return EMPTY
  }
}

/**
 * What somebody was writing to a citizen when another incident needed them. It
 * stays in this tab, and signing out forgets it.
 */
export function useUnsent(reportId: string) {
  const [unsent, setUnsent] = useState(() => read(reportId))
  const set = (next: Unsent) => {
    setUnsent(next)
    try {
      if (next.words === '') sessionStorage.removeItem(storeOf(reportId))
      else sessionStorage.setItem(storeOf(reportId), JSON.stringify(next))
    } catch (err) {
      console.warn('[talk] could not keep what was written', err)
    }
  }
  return {
    unsent,
    set,
    forget: () => {
      set(EMPTY)
    },
  }
}
