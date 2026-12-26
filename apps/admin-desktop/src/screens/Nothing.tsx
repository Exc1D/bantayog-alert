import type { ReactNode } from 'react'
import { useLive } from '../data/LiveData'
import { Empty } from '../ui/ui'

/** An empty list. Says that there is nothing only when we would know if there was. */
export function Nothing({ title, children }: { title: string; children?: ReactNode }) {
  const { stale } = useLive()
  if (!stale) return <Empty title={title}>{children}</Empty>
  return (
    <Empty title="We cannot see what is here right now.">
      There may be something new. Use radio or phone until the connection is back.
    </Empty>
  )
}
