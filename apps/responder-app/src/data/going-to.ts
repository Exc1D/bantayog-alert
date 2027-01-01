import { useSyncExternalStore } from 'react'
import { recall, remember } from '../lib/remember'

/** The evacuation center they let the map lead them to. It can fill up while they drive. */
interface GoingTo {
  townId: string
  id: string
  name: string
  at: number
}

const NAME = 'going-to'
/** By then nobody is still on the way. */
const FORGET_MS = 3 * 3_600_000
let now = recall(NAME) as GoingTo | null
const listeners = new Set<() => void>()

export function goTo(place: Omit<GoingTo, 'at'> | null): void {
  now = place && { ...place, at: Date.now() }
  remember(NAME, now)
  listeners.forEach((listener) => {
    listener()
  })
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function useGoingTo(time: number): GoingTo | null {
  const going = useSyncExternalStore(subscribe, () => now)
  return going && time - going.at < FORGET_MS ? going : null
}
