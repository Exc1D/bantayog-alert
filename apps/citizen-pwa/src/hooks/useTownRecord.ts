import { useEffect, useState } from 'react'
import { doc, onSnapshot } from 'firebase/firestore'
import { db, hasFirebaseConfig } from '../services/firebase.js'

/** What the town's office tells everybody: its hotline, more numbers, where people can go, and closed roads. */
export type TownRecord = Record<string, unknown>

const FIELDS = ['label', 'mdrrmoLabel', 'mdrrmoHotline', 'numbers', 'shelters', 'roads'] as const
const storeOf = (townId: string) => `bantayog_town:${townId}`

function recall(townId: string): TownRecord | undefined {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(storeOf(townId)) ?? 'null')
    return saved && typeof saved === 'object' ? (saved as TownRecord) : undefined
  } catch (err: unknown) {
    console.warn('[town-record] could not read what was kept:', err)
    return undefined
  }
}

function keep(townId: string, record: TownRecord | undefined): void {
  try {
    if (record) localStorage.setItem(storeOf(townId), JSON.stringify(record))
    else localStorage.removeItem(storeOf(townId))
  } catch (err: unknown) {
    console.warn('[town-record] could not keep it for later:', err)
  }
}

const pick = (data: TownRecord): TownRecord =>
  Object.fromEntries(FIELDS.flatMap((field) => (data[field] == null ? [] : [[field, data[field]]])))

/**
 * Kept on the phone, because a storm takes the internet first: then the number to
 * call and the place to go must still be there.
 */
export function useTownRecord(townId: string | undefined): TownRecord | undefined {
  const [found, setFound] = useState<{ townId: string; record: TownRecord | undefined }>()
  useEffect(() => {
    if (!hasFirebaseConfig() || !townId) return
    return onSnapshot(
      doc(db(), 'municipalities', townId),
      (snap) => {
        // Without internet "not there" only means "not known".
        if (!snap.exists() && snap.metadata.fromCache) return
        const data = snap.data()
        const record = data && pick(data)
        keep(townId, record)
        setFound({ townId, record })
      },
      (err) => {
        console.warn('[town-record] snapshot error:', err)
      },
    )
  }, [townId])
  if (!townId) return undefined
  return found?.townId === townId ? found.record : recall(townId)
}
