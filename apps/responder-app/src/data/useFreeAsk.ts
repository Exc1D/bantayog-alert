import { useEffect, useMemo, useState } from 'react'
import { doc, onSnapshot } from 'firebase/firestore'
import { db } from '../app/firebase'
import { useNow } from '../hooks/useNow'
import { toAsk, withAnswer, type Ask, type AskNow } from './ask'
import type { Saved } from './outbox'

/** What was true then says nothing now. */
const OLD_MS = 2 * 60 * 60_000

/**
 * An open question to somebody who is on duty and on no job: they may stand right next
 * to it. A team on a job is never asked here. That is what the radio is for.
 */
export function useFreeAsk(uid: string, isFree: boolean, mine: Saved[]): AskNow | undefined {
  const [ask, setAsk] = useState<Ask>()
  const now = useNow()
  useEffect(() => {
    if (!isFree) return
    const stop = onSnapshot(
      doc(db, 'responders', uid),
      (snapshot) => {
        const me = snapshot.data()
        setAsk(me?.availabilityStatus === 'available' ? toAsk(me.ask) : undefined)
      },
      (err) => {
        console.error('[ask] cannot read my own record', err)
      },
    )
    return () => {
      stop()
      setAsk(undefined)
    }
  }, [uid, isFree])
  return useMemo(() => {
    if (!ask || now - ask.at > OLD_MS) return undefined
    const known = withAnswer(ask, mine)
    return known.said === undefined ? known : undefined
  }, [ask, mine, now])
}
