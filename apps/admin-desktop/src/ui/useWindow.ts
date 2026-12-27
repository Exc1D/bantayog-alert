import { useEffect, useState } from 'react'
import { useAction, useNotices } from './Notices'

/**
 * For every window that asks for a decision. It closes when its own action is
 * done, and also when someone else was first: `over` then says what happened.
 * While `isOver`, show nothing.
 */
export function useWindow(onClose: () => void, over: string | null) {
  const notices = useNotices()
  const [, run] = useAction()
  // The page hears of our own action too, often before the answer comes back.
  const [mine, setMine] = useState(false)
  const isOver = over !== null && !mine

  useEffect(() => {
    if (!isOver) return
    notices.done(over)
    onClose()
  }, [isOver, over, notices, onClose])

  const act = async (action: () => Promise<unknown>, done?: string) => {
    setMine(true)
    const ok = await run(action, done)
    if (ok) onClose()
    else setMine(false)
    return ok
  }
  return { act, busy: mine, isOver }
}
