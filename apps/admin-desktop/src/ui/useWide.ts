import { useEffect, useState } from 'react'

/** True while the window is at least this wide. */
export function useWide(px: number): boolean {
  const [wide, setWide] = useState(() => window.innerWidth >= px)
  useEffect(() => {
    const update = () => {
      setWide(window.innerWidth >= px)
    }
    window.addEventListener('resize', update)
    return () => {
      window.removeEventListener('resize', update)
    }
  }, [px])
  return wide
}
