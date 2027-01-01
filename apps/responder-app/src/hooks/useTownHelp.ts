import { useEffect, useState } from 'react'
import { doc, onSnapshot } from 'firebase/firestore'
import {
  sheltersOf,
  townNumbersOf,
  type Shelter,
  type TownNumber,
} from '@bantayog/shared-validators'
import { db } from '../app/firebase'
import { recall, remember } from '../lib/remember'

export interface TownHelp {
  /** Where people can go, open ones first. */
  shelters: Shelter[]
  /** Police, fire, hospital. */
  numbers: TownNumber[]
  /** False while nothing was ever loaded: then "none" would be a guess. */
  isKnown: boolean
}

type Fields = Record<'shelters' | 'numbers', unknown>
const read = (fields: Partial<Fields> | null): TownHelp => ({
  shelters: sheltersOf(fields ?? undefined),
  numbers: townNumbersOf(fields ?? undefined),
  isKnown: fields !== null,
})

/** What the office tells everybody about help in its town. Kept on the phone for when there is no signal. */
export function useTownHelp(townId: string | undefined): TownHelp {
  const [found, setFound] = useState<{ townId: string; help: TownHelp } | null>(null)
  useEffect(() => {
    if (!townId) return
    return onSnapshot(
      doc(db, 'municipalities', townId),
      (snapshot) => {
        // Without a line "not there" only means "not known".
        if (snapshot.metadata.fromCache && !snapshot.exists()) return
        const data = snapshot.data()
        const fields: Fields = { shelters: data?.shelters ?? null, numbers: data?.numbers ?? null }
        remember(`help:${townId}`, fields)
        setFound({ townId, help: read(fields) })
      },
      (err) => {
        console.error('[town help] cannot read what the town tells people', err)
      },
    )
  }, [townId])
  if (found && found.townId === townId) return found.help
  return read(townId ? (recall(`help:${townId}`) as Partial<Fields> | null) : null)
}
