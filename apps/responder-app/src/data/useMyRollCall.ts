import { useEffect, useMemo, useState } from 'react'
import { doc, onSnapshot } from 'firebase/firestore'
import { ROLL_CALL_FIELDS } from '@bantayog/shared-validators'
import { db } from '../app/firebase'
import { useNow } from '../hooks/useNow'
import { recall, remember } from '../lib/remember'
import type { Saved } from './outbox'
import { ROLL_CALL, toRollCall, type RollCallNow } from './roll-call'

/** So that a call for help does not vanish when the app opens again without a line. */
const storeOf = (uid: string) => `${ROLL_CALL}:${uid}`

/**
 * The newest question to everybody. Not while they are on a job: that is what the radio is
 * for. Only a call for help stays in sight then.
 */
export function useMyRollCall(
  uid: string,
  isFree: boolean,
  mine: Saved[],
): RollCallNow | undefined {
  const [asked, setAsked] = useState<unknown>(() => recall(storeOf(uid)))
  const now = useNow()
  useEffect(
    () =>
      onSnapshot(
        doc(db, 'responders', uid),
        (snapshot) => {
          const data = snapshot.data()
          // Without a line there may be only what the tracking wrote a moment ago.
          if (!data || (snapshot.metadata.fromCache && !data.municipalityId)) return
          const record = data as Record<string, unknown>
          const kept = ['municipalityId', ...ROLL_CALL_FIELDS]
          const next = Object.fromEntries(kept.map((field) => [field, record[field]]))
          remember(storeOf(uid), next)
          setAsked(next)
        },
        (err) => {
          console.error('[roll call] cannot read my own record', err)
        },
      ),
    [uid],
  )
  return useMemo(() => {
    const call = toRollCall(asked, mine, now)
    return isFree || call?.state === 'help' || call?.state === 'reached' ? call : undefined
  }, [asked, isFree, mine, now])
}
