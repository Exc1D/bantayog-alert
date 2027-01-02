import { useCallback, useState } from 'react'
import { changeTownHelp } from '../../data/actions'
import { useWindow } from '../../ui/useWindow'

interface Entry {
  id: string
  updatedAt: number
}

/**
 * A window about one entry of a list that others can change too. It closes when somebody
 * else changed or removed the entry, so that nobody saves over what they have not seen.
 */
export function useEntry<T extends Entry>({
  townId,
  entries,
  editing,
  onClose,
}: {
  townId: string
  entries: T[]
  /** Undefined for a new entry. */
  editing: T | undefined
  onClose: () => void
}) {
  // The entry as it was when the window opened.
  const [before] = useState(editing)
  const now = entries.find(({ id }) => id === before?.id)
  const over = !before
    ? null
    : !now
      ? 'Somebody just took it off the list.'
      : now.updatedAt !== before.updatedAt
        ? 'Somebody just changed it. Look at it first.'
        : null
  const { act, busy, isOver } = useWindow(onClose, over)
  const save = (change: Parameters<typeof changeTownHelp>[1], done: string) =>
    act(() => changeTownHelp(townId, change, before), done)
  return { save, busy, isOver }
}

/** Which entry of a list has its window open, or a new one. */
export function useEditing<T>() {
  const [editing, setEditing] = useState<T | 'new'>()
  const close = useCallback(() => {
    setEditing(undefined)
  }, [])
  return { editing, setEditing, close }
}
