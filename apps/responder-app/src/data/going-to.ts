import { recall, remember } from '../lib/remember'
import { makeStore } from '../lib/store'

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
const store = makeStore(recall(NAME) as GoingTo | null)

export function goTo(place: Omit<GoingTo, 'at'> | null): void {
  const going = place && { ...place, at: Date.now() }
  remember(NAME, going)
  store.set(going)
}

/** After that nobody should drive to a place on the word of the office alone. */
const OLD_MS = 12 * 3_600_000

export const isOldWord = ({ updatedAt }: { updatedAt: number }, now: number): boolean =>
  now - updatedAt > OLD_MS

export function useGoingTo(time: number): GoingTo | null {
  const going = store.use((value) => value)
  return going && time - going.at < FORGET_MS ? going : null
}
