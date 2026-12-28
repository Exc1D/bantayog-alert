import { useEffect, useRef, type ReactNode } from 'react'
import { useLocation } from 'react-router-dom'

/** A place on a page that a link can lead to, also when the page is open already. */
export function Spot({ id, children }: { id: string; children: ReactNode }) {
  const { hash, key } = useLocation()
  const box = useRef<HTMLDivElement>(null)
  const isMeant = hash === `#${id}`
  useEffect(() => {
    if (isMeant) box.current?.scrollIntoView({ block: 'center' })
  }, [isMeant, key])
  return <div ref={box}>{children}</div>
}
