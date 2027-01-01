import { useSyncExternalStore } from 'react'

/** Whether the office can see where this phone is. Written by the tracking, read by screens. */
interface PlaceSent {
  /** When the office last got a place. */
  at: number | null
  /** The phone does not let this app know where it is. */
  isRefused: boolean
  /** Goes up when the person allowed it and wants another try. */
  tries: number
}

let now: PlaceSent = { at: null, isRefused: false, tries: 0 }
const listeners = new Set<() => void>()

export function setPlaceSent(change: Partial<PlaceSent>): void {
  now = { ...now, ...change }
  listeners.forEach((listener) => {
    listener()
  })
}

export const tryPlaceAgain = () => {
  setPlaceSent({ isRefused: false, tries: now.tries + 1 })
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
/** For the tracking itself, which must not start again with every place it sends. */
export const usePlaceTries = (): number => useSyncExternalStore(subscribe, () => now.tries)
export const usePlaceSent = (): PlaceSent => useSyncExternalStore(subscribe, () => now)
