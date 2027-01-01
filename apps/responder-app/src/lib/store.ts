import { useSyncExternalStore } from 'react'

/** One value that lives outside the screens: set by anybody, and every screen that reads it follows. */
export function makeStore<T>(first: T) {
  let now = first
  const listeners = new Set<() => void>()
  const subscribe = (listener: () => void) => {
    listeners.add(listener)
    return () => {
      listeners.delete(listener)
    }
  }
  return {
    get: () => now,
    set: (next: T) => {
      now = next
      listeners.forEach((listener) => {
        listener()
      })
    },
    use: <P>(pick: (value: T) => P): P => useSyncExternalStore(subscribe, () => pick(now)),
  }
}
