import { useCallback, useState } from 'react'

const STORAGE_KEY = 'bantayog.opened-incidents'
const KEEP = 300

function load(): string[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]')
    return Array.isArray(saved) ? saved.filter((id): id is string => typeof id === 'string') : []
  } catch {
    return []
  }
}

/** Which incidents were opened on this computer. The alarm rings for the rest. */
export function useSeen() {
  const [seen, setSeen] = useState(() => new Set(load()))

  const markSeen = useCallback((id: string) => {
    setSeen((previous) => {
      if (previous.has(id)) return previous
      const next = [...previous, id].slice(-KEEP)
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
      } catch {
        // Without storage the alarm just rings again after a reload.
      }
      return new Set(next)
    })
  }, [])
  const isSeen = useCallback((id: string) => seen.has(id), [seen])

  return { isSeen, markSeen }
}
