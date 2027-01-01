import { makeStore } from '../lib/store'

/** Whether the office can see where this phone is. Written by the tracking, read by screens. */
interface PlaceSent {
  /** When the office last got a place. */
  at: number | null
  /** The phone does not let this app know where it is. */
  isRefused: boolean
  /** Goes up when the person allowed it and wants another try. */
  tries: number
}

const store = makeStore<PlaceSent>({ at: null, isRefused: false, tries: 0 })

export function setPlaceSent(change: Partial<PlaceSent>): void {
  store.set({ ...store.get(), ...change })
}

export const tryPlaceAgain = () => {
  setPlaceSent({ isRefused: false, tries: store.get().tries + 1 })
}

/** For the tracking itself, which must not start again with every place it sends. */
export const usePlaceTries = (): number => store.use(({ tries }) => tries)
export const usePlaceSent = (): PlaceSent => store.use((value) => value)
