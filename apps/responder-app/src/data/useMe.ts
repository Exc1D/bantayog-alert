import { useCallback, useEffect, useState } from 'react'
import { deleteField, doc, onSnapshot, updateDoc } from 'firebase/firestore'
import { db } from '../app/firebase'

export type Duty = 'available' | 'on_break' | 'off_duty' | 'unavailable'

export interface Me {
  name: string
  agency: string
  station: string
  skills: string[]
  townId: string | undefined
  duty: Duty
  reason: string
  /** False while the office does not have the last change yet. */
  isSaved: boolean
}

const text = (value: unknown) => (typeof value === 'string' ? value : '')
const DUTIES: readonly string[] = ['on_break', 'off_duty', 'unavailable']

function toMe(data: Record<string, unknown>, isSaved: boolean): Me {
  const duty = text(data.availabilityStatus)
  return {
    ...{ name: text(data.displayName), agency: text(data.agencyId), isSaved },
    ...{ station: text(data.stationLabel), reason: text(data.availabilityReason) },
    townId: text(data.municipalityId) || undefined,
    skills: Array.isArray(data.specializations) ? data.specializations.map(String) : [],
    // "on_duty" is what the office used to write for the same thing.
    duty: DUTIES.includes(duty) ? (duty as Duty) : 'available',
  }
}

/** Who I am, and whether the office may send me. */
export function useMe(uid: string) {
  const [me, setMe] = useState<Me | null>(null)
  const [isRefused, setIsRefused] = useState(false)

  useEffect(
    () =>
      onSnapshot(
        doc(db, 'responders', uid),
        { includeMetadataChanges: true },
        (snapshot) => {
          const data = snapshot.data()
          if (data) setMe(toMe(data, !snapshot.metadata.hasPendingWrites))
        },
        (err) => {
          console.error('[me] cannot read my own record', err)
        },
      ),
    [uid],
  )

  const setDuty = useCallback(
    (duty: Duty, reason?: string) => {
      setIsRefused(false)
      updateDoc(doc(db, 'responders', uid), {
        availabilityStatus: duty,
        availabilityReason: reason ?? deleteField(),
        updatedAt: Date.now(),
      }).catch((err: unknown) => {
        console.error('[me] the office did not take my change', err)
        setIsRefused(true)
      })
    },
    [uid],
  )
  return { me, setDuty, isRefused }
}
