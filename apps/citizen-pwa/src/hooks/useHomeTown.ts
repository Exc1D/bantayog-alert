import { useSyncExternalStore } from 'react'
import { MUNICIPALITY_LABELS } from '../components/SubmitReportForm/location-constants.js'

const STORAGE_KEY = 'bantayog_home_town'

// Held in memory as well as localStorage: a phone with storage full or
// blocked still keeps the choice for this visit.
let current: string | undefined
let hasLoaded = false
const listeners = new Set<() => void>()

function getHomeTown(): string | undefined {
  if (!hasLoaded) {
    hasLoaded = true
    try {
      const saved = localStorage.getItem(STORAGE_KEY)
      current = saved && saved in MUNICIPALITY_LABELS ? saved : undefined
    } catch {
      current = undefined
    }
  }
  return current
}

export function setHomeTown(townId: string | undefined): void {
  current = townId
  hasLoaded = true
  try {
    if (townId) localStorage.setItem(STORAGE_KEY, townId)
    else localStorage.removeItem(STORAGE_KEY)
  } catch (err: unknown) {
    console.error('[home-town] could not save the town:', err)
  }
  for (const notify of listeners) notify()
}

function subscribe(onChange: () => void): () => void {
  listeners.add(onChange)
  return () => {
    listeners.delete(onChange)
  }
}

/** The town this phone watches. Never leaves the phone. */
export function useHomeTown(): string | undefined {
  return useSyncExternalStore(subscribe, getHomeTown, getHomeTown)
}
