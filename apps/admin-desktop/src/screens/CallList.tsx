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
 * seen. While the list is open new people stand at the end, and nobody leaves it.
 */
function useSteady<T>(rows: Row<T>[]): (Row<T> & { isOver: boolean })[] {
  const [kept, setKept] = useState(rows)
  const added = rows.filter(({ key }) => !kept.some((one) => one.key === key))
  if (added.length > 0) setKept([...kept, ...added])
  return kept.map((old) => {
    const now = rows.find(({ key }) => key === old.key)
    return { ...(now ?? old), isOver: now === undefined }
  })
}

/** Many need somebody at once. They are called one by one, in this order. */
export function CallList<T>({
  title,
  rows,
  over,
  onAnswer,
  onClose,
}: {
  title: string
  rows: Row<T>[]
  /** What to say of somebody who needs nobody any more. */
  over: string
  onAnswer: (about: T) => void
  onClose: () => void
}) {
  const steady = useSteady(rows)
  return (
    <Dialog title={title} onClose={onClose} isSteady>
      <ul className="divide-y divide-line">
        {steady.map(({ key, name, line, state, about, isOver }) => (
          <li key={key} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
            <p className={`min-w-0 flex-1 basis-40 ${isOver ? 'text-quiet' : ''}`}>
              <strong className="block">{name}</strong>
              <span className="text-[14px] text-soft">{isOver && !state ? over : line}</span>
              {state && (
                <span className="block text-[14px] font-semibold">{isOver ? over : state}</span>
              )}
            </p>
            {/* Keeps its room, so the next name does not move up. */}
            <Button
              className={isOver ? 'invisible' : ''}
              onClick={() => {
                onAnswer(about)
              }}
            >
              Call and answer<span className="sr-only"> {name}</span>
            </Button>
          </li>
        ))}
      </ul>
    </Dialog>
  )
}
