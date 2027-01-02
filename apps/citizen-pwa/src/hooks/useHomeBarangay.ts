import { useSyncExternalStore } from 'react'
import { barangaysOf } from '../components/SubmitReportForm/location-constants.js'
import { readFromPhone, saveToPhone } from '../lib/phone-store.js'
import { getHomeTown, subscribeToHomeTown, tellAboutHome } from './useHomeTown.js'

const STORAGE_KEY = 'bantayog_home_barangay'

interface Saved {
  townId: string
  name: string
}

// In memory too: a phone with its storage full keeps the answer for this visit.
let current: Saved | null | undefined

function read(): Saved | null {
  const { townId, name } = (readFromPhone(STORAGE_KEY) ?? {}) as Partial<Saved>
  return typeof townId === 'string' && typeof name === 'string' ? { townId, name } : null
}

/** Two towns have a "Barangay I", so it counts only together with its town. */
function getHomeBarangay(): string | undefined {
  if (current === undefined) current = read()
  if (!current || current.townId !== getHomeTown()) return undefined
  return barangaysOf(current.townId).includes(current.name) ? current.name : undefined
}

export function setHomeBarangay(name: string): void {
  const townId = getHomeTown()
  current = townId && name ? { townId, name } : null
  saveToPhone(STORAGE_KEY, current)
  tellAboutHome()
}

/** Where they said they are, so that an order can say "this is for you". Never leaves the phone. */
export function useHomeBarangay(): string | undefined {
  return useSyncExternalStore(subscribeToHomeTown, getHomeBarangay, getHomeBarangay)
}
