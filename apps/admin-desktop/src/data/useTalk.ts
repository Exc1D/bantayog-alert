import { useMemo } from 'react'
import { collection, documentId, query, where } from 'firebase/firestore'
import { talkOf, type TalkMessage } from '@bantayog/shared-validators'
import { db } from '../app/firebase'
import type { Incident } from '../lib/incidents'
import { useLiveQuery } from './useLiveQuery'

export interface Talk {
  messages: TalkMessage[]
  /** They reported with their own phone, so they can read what we write. */
  hasApp: boolean
  /** What they wrote, and nobody here has read yet. */
  isNew: boolean
  /** When the newest words on this screen were written. */
  readUpTo: number
}

function toTalk(_: string, { talk, officeSeenAt, takenBy }: Record<string, unknown>): Talk {
  const messages = talkOf(talk)
  const seenAt = typeof officeSeenAt === 'number' ? officeSeenAt : 0
  return {
    messages,
    readUpTo: messages.at(-1)?.at ?? 0,
    hasApp: takenBy === undefined,
    // "Yes, it is solved" needs nobody.
    isNew: messages.some(
      ({ from, at, isSolved }) => from === 'citizen' && at > seenAt && isSolved !== true,
    ),
  }
}

/** What we and the person who reported wrote to each other. Undefined until it is known. */
export function useTalk({ id, townId }: Pick<Incident, 'id' | 'townId'>): Talk | undefined {
  const { items } = useLiveQuery(
    `talk:${id}`,
    () =>
      query(
        collection(db, 'report_private'),
        where(documentId(), '==', id),
        where('municipalityId', '==', townId),
      ),
    toTalk,
  )
  return useMemo(() => items[0], [items])
}
