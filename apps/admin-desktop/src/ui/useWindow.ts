import { useEffect, useState } from 'react'
import { isUnknown } from '../lib/words'
import { useAction, useNotices } from './Notices'

/**
 * For every window that asks for a decision. It closes when its own action is
 * done, and also when someone else was first: `over` then says what happened.
 * While `isOver`, show nothing. `already` is what `over` says when it is just what
 * was tried here: a try whose answer got lost is then not called someone else's.
 */
export function useWindow(onClose: () => void, over: string | null) {
  const notices = useNotices()
  const [, run] = useAction()
  // The page hears of our own action too, often before the answer comes back.
  const [mine, setMine] = useState(false)
  const [lost, setLost] = useState<{ done: string; already: string }>()
  const isOver = over !== null && !mine
  const why = over !== null && over === lost?.already ? lost.done : over

  useEffect(() => {
    if (!isOver || why === null) return
    notices.done(why)
    onClose()
  }, [isOver, why, notices, onClose])

  const act = async (action: () => Promise<unknown>, done?: string, already?: string) => {
    setMine(true)
    const ok = await run(async () => {
      try {
        await action()
      } catch (err) {
        setLost(done && already && isUnknown(err) ? { done, already } : undefined)
        throw err
      }
    }, done)
    if (ok) onClose()
    else setMine(false)
    return ok
  }
  return { act, busy: mine, isOver }
}
