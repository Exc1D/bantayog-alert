import { useEffect, useState } from 'react'

/** The time, refreshed every minute, so "5 minutes ago" stays true on an open tab. */
export function useNow(): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = setInterval(() => {
      setNow(Date.now())
    }, 60_000)
    return () => {
      clearInterval(timer)
    }
  }, [])
  return now
}
