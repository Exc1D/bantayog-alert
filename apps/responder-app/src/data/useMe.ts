import { useCallback, useEffect, useMemo, useState } from 'react'
import { doc, onSnapshot } from 'firebase/firestore'
import { skillsOf, type Skill } from '@bantayog/shared-validators'
import { db } from '../app/firebase'
import { recall, remember } from '../lib/remember'
import { useJobs } from './Jobs'
import { NO_JOB } from './outbox'

export type Duty = 'available' | 'on_break' | 'off_duty' | 'unavailable'

export interface Me {
  name: string
  agency: string
  station: string
  skills: Skill[]
  townId: string | undefined
  duty: Duty
  reason: string
}

const text = (value: unknown) => (typeof value === 'string' ? value : '')
const DUTIES: readonly string[] = ['on_break', 'off_duty', 'unavailable']

function toMe(data: Record<string, unknown>): Me {
  const duty = text(data.availabilityStatus)
  return {
    ...{ name: text(data.displayName), agency: text(data.agencyId) },
    ...{ station: text(data.stationLabel), reason: text(data.availabilityReason) },
    townId: text(data.municipalityId) || undefined,
    skills: skillsOf(data.specializations),
    // "on_duty" is what the office used to write for the same thing.
    duty: DUTIES.includes(duty) ? (duty as Duty) : 'available',
  }
}

/** So that "I can't be sent" can also be said on a phone that opens without a line. */
const storeOf = (uid: string) => `me:${uid}`
const rememberedMe = (uid: string) => recall(storeOf(uid)) as Me | null

/** Who I am, and whether the office may send me: by my own word, also when it is still on its way. */
export function useMe(uid: string) {
  const { loose, tell } = useJobs()
  const [saved, setSaved] = useState<Me | null>(() => rememberedMe(uid))

  useEffect(
    () =>
      onSnapshot(
        doc(db, 'responders', uid),
        (snapshot) => {
          const data = snapshot.data()
          // Without a line there may be only what the tracking wrote a moment ago.
          if (!data || (snapshot.metadata.fromCache && !data.municipalityId)) return
          const next = toMe(data)
          remember(storeOf(uid), next)
          setSaved(next)
        },
        (err) => {
          console.error('[me] cannot read my own record', err)
        },
      ),
    [uid],
  )

  const said = loose.filter(({ update, isRefused }) => update.kind === 'duty' && !isRefused).at(-1)
  const me = useMemo<Me | null>(() => {
    if (!saved || said?.update.kind !== 'duty') return saved
    return { ...saved, duty: said.update.duty, reason: said.update.reason ?? '' }
  }, [saved, said])

  const setDuty = useCallback(
    (duty: Duty, reason?: string) => {
      tell(NO_JOB, [{ kind: 'duty', duty, ...(reason && { reason }) }])
    },
    [tell],
  )
  // Until the office has it, it can still send somebody who said that they cannot go.
  return { me, setDuty, isKnown: said === undefined }
}
