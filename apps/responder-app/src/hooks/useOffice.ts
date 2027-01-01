import { useEffect, useState } from 'react'
import { doc, onSnapshot } from 'firebase/firestore'
import { db } from '../app/firebase'
import { recall, remember } from '../lib/remember'

export interface Office {
  name: string
  /** For a tel: link. */
  phone: string
}

export const NATIONAL: Office = { name: '911', phone: '911' }
const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '')

const read = (name: string): Office => {
  const office = recall(name) as Partial<Office> | null
  return office?.name && office.phone ? { name: office.name, phone: office.phone } : NATIONAL
}

/**
 * Whom to call. A town without a number gets 911, so that the button always
 * reaches somebody. The number is kept on the phone: without signal for data
 * there can still be signal for a call.
 */
export function useOffice(townId: string | undefined): Office {
  const [found, setFound] = useState<{ townId: string; office: Office } | null>(null)

  useEffect(() => {
    if (!townId) return
    return onSnapshot(
      doc(db, 'municipalities', townId),
      (snapshot) => {
        // Without a line "not there" only means "not known".
        if (snapshot.metadata.fromCache && !snapshot.exists()) return
        const data = snapshot.data()
        const phone = text(data?.mdrrmoHotline).replace(/[^+\d]/g, '')
        const office = phone ? { name: text(data?.mdrrmoLabel) || 'the office', phone } : NATIONAL
        remember(`office:${townId}`, office)
        remember('office', office)
        setFound({ townId, office })
      },
      (err) => {
        console.error('[office] cannot read the number of the office', err)
      },
    )
  }, [townId])

  // Nobody told us which town: the office they had last is a better guess than none.
  if (!townId) return read('office')
  return found?.townId === townId ? found.office : read(`office:${townId}`)
}
