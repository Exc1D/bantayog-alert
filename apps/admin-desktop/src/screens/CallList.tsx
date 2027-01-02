import { useState } from 'react'
import { Button, Dialog } from '../ui/ui'

interface Row<T> {
  key: string
  name: string
  /** Where they are and since when. */
  line: string
  /** Whether anybody is on it already. */
  state?: string
  about: T
}

/**
 * A name must not move under a finger: whoever gets the wrong call is told that they were
 * seen. The order stays while the list is open, and new people stand at the end.
 */
function useSteady<T>(rows: Row<T>[]): Row<T>[] {
  const [order, setOrder] = useState(() => rows.map(({ key }) => key))
  const added = rows.filter(({ key }) => !order.includes(key)).map(({ key }) => key)
  if (added.length > 0) setOrder([...order, ...added])
  return order.flatMap((key) => rows.find((row) => row.key === key) ?? [])
}

/** Many need somebody at once. They are called one by one, in this order. */
export function CallList<T>({
  title,
  rows,
  onAnswer,
  onClose,
}: {
  title: string
  rows: Row<T>[]
  onAnswer: (about: T) => void
  onClose: () => void
}) {
  const steady = useSteady(rows)
  return (
    <Dialog title={title} onClose={onClose}>
      <ul className="divide-y divide-line">
        {steady.map(({ key, name, line, state, about }) => (
          <li key={key} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
            <p className="min-w-0 flex-1 basis-40">
              <strong className="block">{name}</strong>
              <span className="text-[14px] text-soft">{line}</span>
              {state && <span className="block text-[14px] font-semibold">{state}</span>}
            </p>
            <Button
              onClick={() => {
                onAnswer(about)
              }}
            >
              Call and answer<span className="sr-only"> {name}</span>
            </Button>
          </li>
        ))}
      </ul>
      <Button look="bare" className="mt-2 w-full" onClick={onClose}>
        Close
      </Button>
    </Dialog>
  )
}
