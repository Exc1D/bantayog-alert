import { useEffect, useState } from 'react'
import { doc, onSnapshot } from 'firebase/firestore'
import { db, hasFirebaseConfig } from '../services/firebase.js'

export interface MunicipalityContact {
  label: string
  hotline: string
}

// Project-wide fallback shown when:
// - Firebase isn't configured
// - municipalityId is unknown
// - the municipality doc lacks the new contact fields (pre-migration window)
export const DEFAULT_CONTACT: MunicipalityContact = {
  label: 'Daet MDRRMO',
  hotline: '(054) 721-1216',
}

/** The fallback is Daet's own number. Under any other town it reads as a mistake. */
export function hasOwnHotline(contact: MunicipalityContact, townId: string | undefined): boolean {
  return contact !== DEFAULT_CONTACT || townId === 'daet'
}

interface MunicipalityDocLike {
  mdrrmoLabel?: unknown
  mdrrmoHotline?: unknown
  label?: unknown
}

function pickString(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : undefined
}

function toContact(data: MunicipalityDocLike | undefined): MunicipalityContact {
  if (!data) return DEFAULT_CONTACT
  const hotline = pickString(data.mdrrmoHotline)
  // The fallback number is Daet's: never show it under another town's name.
  if (!hotline) return DEFAULT_CONTACT
  const label = pickString(data.mdrrmoLabel) ?? `${pickString(data.label) ?? 'MDRRMO'} MDRRMO`
  return { label, hotline }
}

/**
 * Live-subscribes to `municipalities/{id}` and returns the contact info,
 * falling back to DEFAULT_CONTACT while loading or for unknown jurisdictions.
 */
export function useMunicipalityContact(municipalityId: string | undefined): MunicipalityContact {
  const [contact, setContact] = useState<MunicipalityContact>(DEFAULT_CONTACT)

  useEffect(() => {
    if (!hasFirebaseConfig() || !municipalityId) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setContact(DEFAULT_CONTACT)
      return
    }
    const ref = doc(db(), 'municipalities', municipalityId)
    const unsubscribe = onSnapshot(
      ref,
      (snap) => {
        const data = snap.exists() ? (snap.data() as MunicipalityDocLike) : undefined
        setContact(toContact(data))
      },
      (err) => {
        console.warn('[useMunicipalityContact] snapshot error:', err)
        setContact(DEFAULT_CONTACT)
      },
    )
    return unsubscribe
  }, [municipalityId])

  return contact
}
